// The Step Functions state machine of the cloud task runner, as Amazon States Language. One generic machine runs every
// task: the execution input lists the task's nodes in topological layers (./compile.ts); the layers run one after
// another, the nodes of a layer in parallel, each node in the step Lambda (./step.ts).
//
//   Layers (Map, one layer at a time)
//     Nodes (Map, the layer's nodes in parallel)
//       Step      lambda:invoke.waitForTaskToken {action: node}. The Lambda answers the token itself when the node
//                 finished, or leaves it for the notify Lambda when it submitted a SageMaker async job: the completion
//                 notification answers {status: notified} and the node runs again to collect the result.
//       Answered  Choice: notified -> Step again, else the node is done
//   TaskSucceeded / TaskFailed   lambda:invoke {action: finish}: final status, skipped nodes, the user's notification
//
// No imports: deploy/cdk builds the state machine from this same function, and the server tests run it in a small
// interpreter (server/test/sfn.test.ts).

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
  | { action: 'node'; taskId: string; nodeId: string; token: string }
  | { action: 'finish'; taskId: string; outcome: 'succeeded' | 'failed'; error?: { Error?: string; Cause?: string } };

/** Output a Step token is answered with */
export interface StepAnswer {
  status: 'succeeded' | 'notified';
  invocationStatus?: string;
}

/**
 * Longest wait of one Step: a SageMaker async request may queue for 6 hours (RequestTTLSeconds) and run for 1
 * (InvocationTimeoutSeconds), and a node that times out keeps 30 minutes to salvage its result.
 */
export const STEP_TIMEOUT_SECONDS = 8 * 3600;

/** Errors of the Lambda service itself (not of the function): retried, the step is idempotent */
const LAMBDA_RETRY = [
  {
    ErrorEquals: ['Lambda.ServiceException', 'Lambda.AWSLambdaException', 'Lambda.SdkClientException', 'Lambda.TooManyRequestsException'],
    IntervalSeconds: 2,
    MaxAttempts: 6,
    BackoffRate: 2,
  },
];

export function workflowDefinition(o: { stepFunctionArn: string }) {
  const invoke = (payload: Record<string, unknown>) => ({ FunctionName: o.stepFunctionArn, Payload: payload });
  return {
    Comment: 'Kiloframe task: workflow nodes layer by layer (server/src/sfn/definition.ts)',
    StartAt: 'Layers',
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
              ItemSelector: { 'taskId.$': '$.taskId', 'nodeId.$': '$$.Map.Item.Value' },
              ItemProcessor: {
                ProcessorConfig: { Mode: 'INLINE' },
                StartAt: 'Step',
                States: {
                  Step: {
                    Type: 'Task',
                    Resource: 'arn:aws:states:::lambda:invoke.waitForTaskToken',
                    Parameters: invoke({ action: 'node', 'taskId.$': '$.taskId', 'nodeId.$': '$.nodeId', 'token.$': '$$.Task.Token' }),
                    ResultPath: '$.answer',
                    TimeoutSeconds: STEP_TIMEOUT_SECONDS,
                    Retry: LAMBDA_RETRY,
                    Next: 'Answered',
                  },
                  Answered: {
                    Type: 'Choice',
                    Choices: [{ Variable: '$.answer.status', StringEquals: 'notified', Next: 'Step' }],
                    Default: 'NodeDone',
                  },
                  NodeDone: { Type: 'Succeed' },
                },
              },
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
