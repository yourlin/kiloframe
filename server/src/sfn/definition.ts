// The Step Functions state machine of the cloud task runner, as Amazon States Language. One generic machine runs every
// task: the execution input lists the task's nodes in topological layers (./compile.ts); the layers run one after
// another, the nodes of a layer in parallel, each node in the step Lambda (./step.ts).
//
//   Layers (Map, one layer at a time)
//     Nodes (Map, the layer's nodes in parallel)
//       Step      lambda:invoke.waitForTaskToken {action: node}. The Lambda answers the token itself, or leaves it for
//                 the notify Lambda when it submitted a SageMaker async job (answered {status: notified})
//       Answered  Choice on the answer's status:
//         notified  Step again: the node collects its result
//         wait      Pause (Wait answer.seconds), then Step again: a polled job (an external service, another task)
//         review    Review: the node waits for a person (lambda:invoke.waitForTaskToken {action: park}, the token kept
//                   in the repository until someone decides; at most answer.seconds), then Step again
//         render    Render: answer.renders in parallel on the render Lambda (or Fargate), then Step again
//         reroll    Reroll: the quality check reset its upstream nodes; answer.layers run again layer by layer (the
//                   same node loop, without a reroll of its own), then Step again: the check runs on the new result.
//                   A check inside the loop that re-rolls (or a node whose dependency it reset) answers `deferred`
//                   and stays pending; back in Step, the outer check answers reroll again with whatever of its
//                   upstream is pending, so nested re-rolls run iteratively in this one loop
//         else      the node is done (deferred included)
//   TaskSucceeded / TaskFailed   lambda:invoke {action: finish}: final status, skipped nodes, the user's notification
//
// Every visit of Step gets the answer before it as `previous` (a review's decision or time-out, the render results).
// No imports: deploy/cdk builds the state machine from this same function, and the server tests run it in a small
// interpreter (server/test/fake-sfn.ts).

/** Error names of a node that did not succeed (Step state errors, from SendTaskFailure) */
export const NODE_FAILED = 'NodeFailed';
export const NODE_CANCELLED = 'NodeCancelled';

/** Execution input */
export interface ExecutionInput {
  taskId: string;
  /** Node ids by topological layer, without the nodes that already succeeded (a retry) */
  layers: string[][];
}

/** Events of the step Lambda */
export type StepEvent =
  | {
      action: 'node';
      taskId: string;
      nodeId: string;
      token: string;
      /** The answer of the node's previous visit (absent or {status: start} on the first) */
      previous?: PreviousAnswer;
      /** Inside a quality check's re-roll: a check there re-rolls by deferring to the outer check (no nested loop) */
      nested?: boolean;
    }
  | { action: 'park'; taskId: string; nodeId: string; token: string }
  | { action: 'finish'; taskId: string; outcome: 'succeeded' | 'failed'; error?: { Error?: string; Cause?: string } };

/** One render the Render state runs: a render Lambda event, or the same event for a Fargate task */
export interface RenderRequest {
  target: 'lambda' | 'fargate';
  /** The render event (server/src/motion/lambda.ts RenderEvent) */
  event: Record<string, unknown>;
  /** The same event as JSON, for the Fargate container's RENDER_EVENT */
  eventJson: string;
}

/** Output a Step token is answered with */
export interface StepAnswer {
  status: 'succeeded' | 'notified' | 'wait' | 'review' | 'render' | 'reroll' | 'deferred';
  invocationStatus?: string;
  /** wait: seconds until the next visit; review: the longest wait for a decision */
  seconds?: number;
  /** render */
  renders?: RenderRequest[];
  /** reroll: the node ids to run again, by topological layer */
  layers?: string[][];
}

/** What the next visit of Step gets as `previous` */
export type PreviousAnswer = Partial<StepAnswer> & {
  status?: string;
  /** Review: the wait timed out (States.Timeout caught) */
  Error?: string;
  /** Render: one entry per request (with its event), its result (`out.result`, `out.fargate`) or error (`out.Error`, `out.Cause`) */
  results?: {
    target?: string;
    event?: { output?: unknown };
    out?: { result?: unknown; fargate?: unknown; Error?: string; Cause?: string };
  }[];
};

/**
 * Longest wait of one Step: a SageMaker async request may queue for 6 hours (RequestTTLSeconds) and run for 1
 * (InvocationTimeoutSeconds), and a node that times out keeps 30 minutes to salvage its result.
 */
export const STEP_TIMEOUT_SECONDS = 8 * 3600;
/**
 * Longest wait for a human review in the cloud: the node's own time-out (hours) up to this; "no time-out" is this.
 * The execution's own limit (EXECUTION_TIMEOUT_SECONDS) leaves a day on top for the rest of the task.
 */
export const REVIEW_MAX_SECONDS = 7 * 24 * 3600;
export const EXECUTION_TIMEOUT_SECONDS = REVIEW_MAX_SECONDS + 24 * 3600;
/** Longest run of one render Lambda (Lambda's limit) */
export const RENDER_TIMEOUT_SECONDS = 15 * 60;

/** Errors of the Lambda service itself (not of the function): retried, the step is idempotent */
const LAMBDA_RETRY = [
  {
    ErrorEquals: ['Lambda.ServiceException', 'Lambda.AWSLambdaException', 'Lambda.SdkClientException', 'Lambda.TooManyRequestsException'],
    IntervalSeconds: 2,
    MaxAttempts: 6,
    BackoffRate: 2,
  },
];

export interface DefinitionOptions {
  stepFunctionArn: string;
  /** The render Lambda (server/src/motion/lambda.ts); without it a render answer fails the task */
  renderFunctionArn?: string;
  /** Fargate for renders longer than one Lambda run (the render image as an ECS task) */
  renderFargate?: { cluster: string; taskDefinition: string; subnets: string[]; securityGroups: string[]; container: string };
}

export function workflowDefinition(o: DefinitionOptions) {
  const invoke = (payload: Record<string, unknown>) => ({ FunctionName: o.stepFunctionArn, Payload: payload });
  const nodeIn = (nested: boolean) => ({
    'taskId.$': '$.taskId',
    'nodeId.$': '$$.Map.Item.Value',
    // Present from the start, so the Step's `previous.$` path always resolves
    answer: { status: 'start' },
    ...(nested ? { nested: true } : {}),
  });

  /**
   * One render: the render Lambda (synchronous, up to 15 minutes) or a Fargate task (.sync); errors become the result.
   * `p` prefixes its state names: Step Functions wants every state name unique in the whole machine, nested Maps included.
   */
  const renderItem = (p: string) => ({
    ProcessorConfig: { Mode: 'INLINE' },
    StartAt: o.renderFargate ? `${p}RenderTarget` : `${p}RenderLambda`,
    States: {
      ...(o.renderFargate
        ? {
            [`${p}RenderTarget`]: {
              Type: 'Choice',
              Choices: [{ Variable: '$.target', StringEquals: 'fargate', Next: `${p}RenderFargate` }],
              Default: `${p}RenderLambda`,
            },
          }
        : {}),
      [`${p}RenderLambda`]: {
        Type: 'Task',
        Resource: 'arn:aws:states:::lambda:invoke',
        Parameters: { FunctionName: o.renderFunctionArn ?? 'render-function-not-configured', 'Payload.$': '$.event' },
        ResultSelector: { 'result.$': '$.Payload' },
        ResultPath: '$.out',
        TimeoutSeconds: RENDER_TIMEOUT_SECONDS + 60,
        Retry: LAMBDA_RETRY,
        Catch: [{ ErrorEquals: ['States.ALL'], ResultPath: '$.out', Next: `${p}Rendered` }],
        Next: `${p}Rendered`,
      },
      ...(o.renderFargate
        ? {
            [`${p}RenderFargate`]: {
              Type: 'Task',
              Resource: 'arn:aws:states:::ecs:runTask.sync',
              Parameters: {
                Cluster: o.renderFargate.cluster,
                TaskDefinition: o.renderFargate.taskDefinition,
                LaunchType: 'FARGATE',
                NetworkConfiguration: {
                  AwsvpcConfiguration: {
                    Subnets: o.renderFargate.subnets,
                    SecurityGroups: o.renderFargate.securityGroups,
                    AssignPublicIp: 'DISABLED',
                  },
                },
                Overrides: {
                  ContainerOverrides: [
                    { Name: o.renderFargate.container, Environment: [{ Name: 'RENDER_EVENT', 'Value.$': '$.eventJson' }] },
                  ],
                },
              },
              // The task writes its result to S3 (event.result); the node reads it there
              ResultSelector: { fargate: 'stopped' },
              ResultPath: '$.out',
              TimeoutSeconds: 4 * 3600,
              Catch: [{ ErrorEquals: ['States.ALL'], ResultPath: '$.out', Next: `${p}Rendered` }],
              Next: `${p}Rendered`,
            },
          }
        : {}),
      [`${p}Rendered`]: { Type: 'Succeed' },
    },
  });

  /** The loop of one node; `nested` inside a re-roll (no re-roll of its own; its states are prefixed "Rerolled") */
  const nodeLoop = (nested: boolean): Record<string, unknown> => {
    const p = nested ? 'Rerolled' : '';
    return {
      ProcessorConfig: { Mode: 'INLINE' },
      StartAt: `${p}Step`,
      States: {
        [`${p}Step`]: {
          Type: 'Task',
          Resource: 'arn:aws:states:::lambda:invoke.waitForTaskToken',
          Parameters: invoke({
            action: 'node',
            'taskId.$': '$.taskId',
            'nodeId.$': '$.nodeId',
            'token.$': '$$.Task.Token',
            'previous.$': '$.answer',
            ...(nested ? { nested: true } : {}),
          }),
          ResultPath: '$.answer',
          TimeoutSeconds: STEP_TIMEOUT_SECONDS,
          Retry: LAMBDA_RETRY,
          Next: `${p}Answered`,
        },
        [`${p}Answered`]: {
          Type: 'Choice',
          Choices: [
            { Variable: '$.answer.status', StringEquals: 'notified', Next: `${p}Step` },
            { Variable: '$.answer.status', StringEquals: 'wait', Next: `${p}Pause` },
            { Variable: '$.answer.status', StringEquals: 'review', Next: `${p}Review` },
            { Variable: '$.answer.status', StringEquals: 'render', Next: `${p}Render` },
            ...(nested ? [] : [{ Variable: '$.answer.status', StringEquals: 'reroll', Next: 'Reroll' }]),
          ],
          Default: `${p}NodeDone`,
        },
        [`${p}Pause`]: { Type: 'Wait', SecondsPath: '$.answer.seconds', Next: `${p}Step` },
        [`${p}Review`]: {
          Type: 'Task',
          Resource: 'arn:aws:states:::lambda:invoke.waitForTaskToken',
          Parameters: invoke({ action: 'park', 'taskId.$': '$.taskId', 'nodeId.$': '$.nodeId', 'token.$': '$$.Task.Token' }),
          TimeoutSecondsPath: '$.answer.seconds',
          ResultPath: '$.answer',
          Retry: LAMBDA_RETRY,
          // No decision in time: the node's next visit records the time-out (as the local runner does)
          Catch: [{ ErrorEquals: ['States.Timeout'], ResultPath: '$.answer', Next: `${p}Step` }],
          Next: `${p}Step`,
        },
        [`${p}Render`]: {
          Type: 'Map',
          ItemsPath: '$.answer.renders',
          ItemProcessor: renderItem(p),
          ResultPath: '$.answer.results',
          Next: `${p}Step`,
        },
        ...(nested
          ? {}
          : {
              Reroll: {
                Type: 'Map',
                ItemsPath: '$.answer.layers',
                MaxConcurrency: 1,
                ItemSelector: { 'taskId.$': '$.taskId', 'nodeIds.$': '$$.Map.Item.Value' },
                ItemProcessor: {
                  ProcessorConfig: { Mode: 'INLINE' },
                  StartAt: 'RerollNodes',
                  States: {
                    RerollNodes: {
                      Type: 'Map',
                      ItemsPath: '$.nodeIds',
                      ItemSelector: nodeIn(true),
                      ItemProcessor: nodeLoop(true),
                      ResultPath: null,
                      End: true,
                    },
                  },
                },
                ResultPath: null,
                Next: 'Step',
              },
            }),
        [`${p}NodeDone`]: { Type: 'Succeed' },
      },
    };
  };

  return {
    Comment: 'Kiloframe task: workflow nodes layer by layer (server/src/sfn/definition.ts)',
    StartAt: 'Layers',
    TimeoutSeconds: EXECUTION_TIMEOUT_SECONDS,
    States: {
      Layers: {
        Type: 'Map',
        ItemsPath: '$.layers',
        MaxConcurrency: 1,
        ItemSelector: { 'taskId.$': '$.taskId', 'nodeIds.$': '$$.Map.Item.Value' },
        ItemProcessor: {
          ProcessorConfig: { Mode: 'INLINE' },
          StartAt: 'Nodes',
          States: {
            Nodes: {
              Type: 'Map',
              ItemsPath: '$.nodeIds',
              ItemSelector: nodeIn(false),
              ItemProcessor: nodeLoop(false),
              ResultPath: null,
              End: true,
            },
          },
        },
        ResultPath: null,
        Catch: [{ ErrorEquals: ['States.ALL'], ResultPath: '$.error', Next: 'TaskFailed' }],
        Next: 'TaskSucceeded',
      },
      TaskSucceeded: {
        Type: 'Task',
        Resource: 'arn:aws:states:::lambda:invoke',
        Parameters: invoke({ action: 'finish', 'taskId.$': '$.taskId', outcome: 'succeeded' }),
        ResultPath: null,
        Retry: LAMBDA_RETRY,
        End: true,
      },
      TaskFailed: {
        Type: 'Task',
        Resource: 'arn:aws:states:::lambda:invoke',
        Parameters: invoke({ action: 'finish', 'taskId.$': '$.taskId', outcome: 'failed', 'error.$': '$.error' }),
        ResultPath: null,
        Retry: LAMBDA_RETRY,
        Next: 'Failed',
      },
      Failed: { Type: 'Fail', ErrorPath: '$.error.Error', CausePath: '$.error.Cause' },
    },
  };
}
