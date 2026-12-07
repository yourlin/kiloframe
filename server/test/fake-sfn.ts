/**
 * A fake AWS Step Functions for tests: the SFN client calls the task runner makes (StartExecution, StopExecution,
 * SendTaskSuccess, SendTaskFailure) and a small interpreter of the Amazon States Language the task state machine uses
 * (server/src/sfn/definition.ts): Map (ItemsPath, ItemSelector, MaxConcurrency, inline ItemProcessor), Task (Lambda
 * invoke, with or without .waitForTaskToken, and other resources such as ecs:runTask.sync through `resource`), Wait
 * (Seconds / SecondsPath, each second `secondMs` real milliseconds), Choice (StringEquals), Succeed, Fail (ErrorPath /
 * CausePath), Catch, ResultSelector, ResultPath, JSONPath `$.a.b` and context paths `$$.Map.Item.Value` /
 * `$$.Task.Token`. A token wait with TimeoutSecondsPath times out (States.Timeout) after that many `secondMs`; a fixed
 * TimeoutSeconds and Retry are not simulated. Lambda invocations go to `invoke`.
 */
import { randomUUID } from 'node:crypto';

type Json = any;
class StatesError extends Error {
  constructor(
    readonly error: string,
    readonly cause: string,
  ) {
    super(`${error}: ${cause}`);
  }
}
const named = (name: string, message = name) => Object.assign(new Error(message), { name });

function getPath(data: Json, ctx: Json, p: string): Json {
  const [root, rest] = p.startsWith('$$') ? [ctx, p.slice(2)] : [data, p.slice(1)];
  return rest
    .split('.')
    .filter(Boolean)
    .reduce((o, k) => (o == null ? undefined : o[k]), root);
}
function select(tpl: Json, data: Json, ctx: Json): Json {
  if (!tpl || typeof tpl !== 'object' || Array.isArray(tpl)) return tpl;
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(tpl)) {
    if (k.endsWith('.$')) out[k.slice(0, -2)] = getPath(data, ctx, v as string);
    else out[k] = select(v, data, ctx);
  }
  return out;
}
function withResult(data: Json, result: Json, resultPath: string | null | undefined): Json {
  if (resultPath === null) return data;
  if (resultPath === undefined || resultPath === '$') return result;
  const keys = resultPath.slice(2).split('.');
  const copy = structuredClone(data ?? {});
  let o = copy;
  for (const k of keys.slice(0, -1)) o = o[k] ??= {};
  o[keys.at(-1)!] = result;
  return copy;
}
async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(items.length, limit || items.length) || 0 }, worker));
  return out;
}

export interface Execution {
  name: string;
  input: Json;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'ABORTED';
  error?: { Error: string; Cause: string };
  done: Promise<void>;
}

export class FakeSfn {
  readonly calls: { name: string; input: Json }[] = [];
  readonly executions = new Map<string, Execution>();
  /** Every Step state's visit, in order: [node id, answer status or error] */
  readonly steps: { nodeId: string; answer: string; action?: string }[] = [];
  /** Every Wait state's seconds, in order */
  readonly waits: number[] = [];
  private readonly tokens = new Map<string, { exec: string; resolve(v: Json): void; reject(e: Error): void }>();

  constructor(
    private readonly definition: Json,
    private readonly invoke: (functionArn: string, payload: Json) => Promise<Json>,
    private readonly opts: {
      /** Real milliseconds of one state machine second (Wait, TimeoutSecondsPath); default 0 */
      secondMs?: number;
      /** Tasks of other resources (ecs:runTask.sync ...): their result */
      resource?: (resource: string, params: Json) => Promise<Json>;
    } = {},
  ) {}

  async send(cmd: { constructor: { name: string }; input: Json }): Promise<Json> {
    const name = cmd.constructor.name.replace(/Command$/, '');
    const i = cmd.input;
    this.calls.push({ name, input: i });
    if (name === 'StartExecution') {
      const arn = `${i.stateMachineArn.replace(':stateMachine:', ':execution:')}:${i.name}`;
      if (this.executions.has(arn)) throw named('ExecutionAlreadyExists');
      const ex: Execution = { name: i.name, input: JSON.parse(i.input), status: 'RUNNING', done: Promise.resolve() };
      this.executions.set(arn, ex);
      ex.done = this.runStates(this.definition, ex.input, arn, {}).then(
        () => void (ex.status === 'RUNNING' && (ex.status = 'SUCCEEDED')),
        (e) => {
          if (ex.status !== 'RUNNING') return;
          ex.status = 'FAILED';
          ex.error = e instanceof StatesError ? { Error: e.error, Cause: e.cause } : { Error: 'States.Runtime', Cause: String(e) };
        },
      );
      return { executionArn: arn };
    }
    if (name === 'StopExecution') {
      const ex = this.executions.get(i.executionArn);
      if (!ex) throw named('ExecutionDoesNotExist');
      ex.status = 'ABORTED';
      for (const [t, w] of this.tokens)
        if (w.exec === i.executionArn) {
          this.tokens.delete(t);
          w.reject(named('Aborted'));
        }
      return {};
    }
    if (name === 'SendTaskSuccess' || name === 'SendTaskFailure') {
      const w = this.tokens.get(i.taskToken);
      if (!w) throw named('TaskTimedOut', 'Task Timed Out: the token is not waiting');
      this.tokens.delete(i.taskToken);
      if (name === 'SendTaskSuccess') w.resolve(JSON.parse(i.output));
      else w.reject(new StatesError(i.error, i.cause));
      return {};
    }
    throw new Error(`fake SFN: ${name} not supported`);
  }

  /** Tokens waiting for an answer */
  get waiting() {
    return this.tokens.size;
  }

  private async runStates(machine: Json, input: Json, exec: string, ctx: Json): Promise<Json> {
    let name: string = machine.StartAt;
    let data = input;
    for (;;) {
      if (this.executions.get(exec)?.status === 'ABORTED') throw named('Aborted');
      const s = machine.States[name];
      if (!s) throw new Error(`fake SFN: no state ${name}`);
      try {
        if (s.Type === 'Succeed') return data;
        if (s.Type === 'Fail')
          throw new StatesError(getPath(data, ctx, s.ErrorPath) ?? s.Error, getPath(data, ctx, s.CausePath) ?? s.Cause);
        if (s.Type === 'Wait') {
          const seconds = Number(s.SecondsPath ? getPath(data, ctx, s.SecondsPath) : s.Seconds);
          if (!Number.isInteger(seconds) || seconds < 0) throw new StatesError('States.Runtime', `Wait seconds ${seconds}`);
          this.waits.push(seconds);
          await new Promise((r) => setTimeout(r, seconds * (this.opts.secondMs ?? 0)));
          name = s.Next;
          continue;
        }
        if (s.Type === 'Choice') {
          const hit = s.Choices.find((c: Json) => getPath(data, ctx, c.Variable) === c.StringEquals);
          name = hit ? hit.Next : s.Default;
          continue;
        }
        if (s.Type === 'Map') {
          const items: Json[] = getPath(data, ctx, s.ItemsPath);
          const results = await mapLimit(items, s.MaxConcurrency ?? 0, (item, index) =>
            this.runStates(
              s.ItemProcessor,
              // Without an ItemSelector each iteration gets its item
              s.ItemSelector ? select(s.ItemSelector, data, { ...ctx, Map: { Item: { Value: item, Index: index } } }) : item,
              exec,
              ctx,
            ),
          );
          data = withResult(data, results, s.ResultPath);
        } else if (s.Type === 'Task') {
          let result: Json;
          if (s.Resource.endsWith('.waitForTaskToken')) {
            const token = randomUUID();
            const answered = new Promise<Json>((resolve, reject) => this.tokens.set(token, { exec, resolve, reject }));
            const params = select(s.Parameters, data, { ...ctx, Task: { Token: token } });
            let timer: NodeJS.Timeout | undefined;
            if (s.TimeoutSecondsPath) {
              const seconds = Number(getPath(data, ctx, s.TimeoutSecondsPath));
              if (!Number.isInteger(seconds) || seconds < 1) throw new StatesError('States.Runtime', `TimeoutSecondsPath ${seconds}`);
              timer = setTimeout(
                () => {
                  const w = this.tokens.get(token);
                  this.tokens.delete(token);
                  w?.reject(new StatesError('States.Timeout', 'timed out'));
                },
                seconds * (this.opts.secondMs ?? 0),
              );
            }
            await this.invoke(params.FunctionName, params.Payload).catch((e) => {
              const w = this.tokens.get(token);
              this.tokens.delete(token);
              w?.reject(new StatesError(e.name || 'Error', e.message));
            });
            const nodeId = params.Payload?.nodeId;
            const action = params.Payload?.action;
            result = await answered.then(
              (v) => (clearTimeout(timer), this.steps.push({ nodeId, answer: v?.status, action }), v),
              (e) => {
                clearTimeout(timer);
                this.steps.push({ nodeId, answer: e instanceof StatesError ? e.error : e.name, action });
                throw e;
              },
            );
          } else if (s.Resource === 'arn:aws:states:::lambda:invoke') {
            const params = select(s.Parameters, data, ctx);
            result = {
              Payload: await this.invoke(params.FunctionName, params.Payload).catch((e) => {
                throw new StatesError(e.name || 'Error', e.message);
              }),
            };
          } else {
            if (!this.opts.resource) throw new Error(`fake SFN: resource ${s.Resource} not supported`);
            const params = select(s.Parameters, data, ctx);
            result = await this.opts.resource(s.Resource, params).catch((e) => {
              throw new StatesError(e.name || 'Error', e.message);
            });
          }
          if (s.ResultSelector) result = select(s.ResultSelector, result, ctx);
          data = withResult(data, result, s.ResultPath);
        } else throw new Error(`fake SFN: state type ${s.Type} not supported`);
      } catch (e) {
        const err = e instanceof StatesError ? e : new StatesError((e as Error).name || 'Error', (e as Error).message);
        if ((e as Error).name === 'Aborted') throw e;
        const c = (s.Catch ?? []).find((x: Json) => x.ErrorEquals.includes('States.ALL') || x.ErrorEquals.includes(err.error));
        if (!c) throw err;
        data = withResult(data, { Error: err.error, Cause: err.cause }, c.ResultPath);
        name = c.Next;
        continue;
      }
      if (s.End) return data;
      name = s.Next;
    }
  }
}
