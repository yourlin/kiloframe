// Entry of the task Lambdas (target `tasks` of server/lambda/Dockerfile), one handler per function by
// KILOFRAME_HANDLER:
//   step    the state machine's step Lambda: run one node, or finish a task (../sfn/step.ts)
//   notify  SQS batches of SageMaker async notifications: answer the waiting Step (../sfn/notify.ts)
//   chat    the chat worker: one agent turn of a chat, invoked asynchronously by the API (../acp/chat-turn.ts). In
//           this image rather than its own: it runs the same server code (repository, settings, cost gate, AgentCore
//           client) and, like the task Lambdas, must not have the Web Adapter in front of its invocations
import { SFNClient } from '@aws-sdk/client-sfn';
// Merge the local model config (YAML) first so modules that read the model catalog see it
import '../models-config.ts';
import { repo } from '../repo/index.ts';
import { loadSettings } from '../settings.ts';
import { handleStep } from '../sfn/step.ts';
import { handleInferenceNotifications, type SqsRecord } from '../sfn/notify.ts';
import type { StepEvent } from '../sfn/definition.ts';
import { runChatTurn } from '../acp/chat-turn.ts';
import { serveLambda, type Handler } from './runtime.ts';

const which = process.env.KILOFRAME_HANDLER;
const sfn = new SFNClient({});
const handlers: Record<string, Handler> = {
  step: (e) => handleStep(e as StepEvent, { sfn }),
  notify: (e) => handleInferenceNotifications((e as { Records?: SqsRecord[] }).Records ?? [], sfn),
  chat: (e, ctx) => runChatTurn(e as { chatId: string; turnId: string }, { deadlineMs: ctx.deadlineMs }),
};
const handler = which ? handlers[which] : undefined;
if (!handler) throw new Error(`KILOFRAME_HANDLER must be one of ${Object.keys(handlers).join(', ')} (got ${which ?? 'nothing'})`);

await repo.init();
await loadSettings();
await serveLambda(handler);
