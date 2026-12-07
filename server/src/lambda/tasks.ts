// Entry of the task Lambdas (target `tasks` of server/lambda/Dockerfile), one handler per function by
// KILOFRAME_HANDLER:
//   step       the state machine's step Lambda: run one node, or finish a task (../sfn/step.ts); nodes that need
//              ffmpeg go to the media step Lambda (KILOFRAME_MEDIA_STEP_FUNCTION, the media image)
//   notify     SQS batches of SageMaker async notifications: answer the waiting Step (../sfn/notify.ts)
//   scheduled  EventBridge Scheduler: the periodic jobs (../sfn/jobs.ts)
//   chat       the chat worker: one agent turn of a chat, invoked asynchronously by the API (../acp/chat-turn.ts). In
//              this image rather than its own: it runs the same server code (repository, settings, cost gate, AgentCore
//              client) and, like the task Lambdas, must not have the Web Adapter in front of its invocations
import { LambdaClient } from '@aws-sdk/client-lambda';
import { SFNClient } from '@aws-sdk/client-sfn';
// Merge the local model config (YAML) first so modules that read the model catalog see it
import '../models-config.ts';
import { repo } from '../repo/index.ts';
import { loadSettings } from '../settings.ts';
import { cloudSetting, optionalCloudSetting } from '../mode.ts';
import { handleStep } from '../sfn/step.ts';
import { handleInferenceNotifications, type SqsRecord } from '../sfn/notify.ts';
import { createSfnTaskRunner } from '../sfn/runner.ts';
import { registerCloudJobs, runScheduledJobs } from '../sfn/jobs.ts';
import type { StepEvent } from '../sfn/definition.ts';
import { runChatTurn } from '../acp/chat-turn.ts';
import { serveLambda, type Handler } from './runtime.ts';

const which = process.env.KILOFRAME_HANDLER;
const sfn = new SFNClient({});
const runner = () => createSfnTaskRunner({ stateMachineArn: cloudSetting('STATE_MACHINE'), client: sfn });
const mediaStepFunction = optionalCloudSetting('MEDIA_STEP_FUNCTION');
const handlers: Record<string, () => Handler> = {
  step: () => {
    const r = runner();
    const mediaStep = mediaStepFunction ? { functionName: mediaStepFunction, lambda: new LambdaClient({}) } : undefined;
    return (e) => handleStep(e as StepEvent, { sfn, pump: r.pump, mediaStep });
  },
  notify: () => (e) => handleInferenceNotifications((e as { Records?: SqsRecord[] }).Records ?? [], sfn),
  scheduled: () => {
    registerCloudJobs({ sfn, runner: runner() });
    return (e) => runScheduledJobs(e as { job?: string });
  },
  chat: () => (e, ctx) => runChatTurn(e as { chatId: string; turnId: string }, { deadlineMs: ctx.deadlineMs }),
};
const make = which ? handlers[which] : undefined;
if (!make) throw new Error(`KILOFRAME_HANDLER must be one of ${Object.keys(handlers).join(', ')} (got ${which ?? 'nothing'})`);

await repo.init();
await loadSettings();
await serveLambda(make());
