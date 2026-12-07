// A minimal AWS Lambda custom runtime client (the Runtime API over HTTP) for the task Lambdas' container image. The
// image runs the same server code as the API but without the Lambda Web Adapter, which would take the invocations
// itself; this loop hands each event to one handler instead. A thrown error is reported with its name as the error
// type (what Step Functions matches in Retry / Catch).

/** What the Runtime API says about an invocation besides its event */
export interface InvocationContext {
  requestId: string;
  /** When Lambda cuts the invocation (epoch ms, Lambda-Runtime-Deadline-Ms) */
  deadlineMs: number;
}
export type Handler = (event: unknown, ctx: InvocationContext) => Promise<unknown>;

/** Serve invocations until the process ends (`max` stops after that many: tests) */
export async function serveLambda(handler: Handler, opts: { api?: string; max?: number } = {}) {
  const api = `http://${opts.api ?? process.env.AWS_LAMBDA_RUNTIME_API}/2018-06-01/runtime`;
  for (let n = 0; opts.max === undefined || n < opts.max; n++) {
    const next = await fetch(`${api}/invocation/next`);
    const id = next.headers.get('lambda-runtime-aws-request-id');
    if (!id) throw new Error(`Lambda Runtime API: no request id (HTTP ${next.status})`);
    let result: { ok: true; body: unknown } | { ok: false; type: string; message: string };
    try {
      const deadlineMs = Number(next.headers.get('lambda-runtime-deadline-ms')) || Date.now() + 15 * 60_000;
      result = { ok: true, body: await handler(await next.json(), { requestId: id, deadlineMs }) };
    } catch (e) {
      const err = e as Error;
      result = { ok: false, type: err?.name || 'Error', message: err?.message || String(e) };
      console.error(`[lambda] ${result.type}: ${result.message}`);
    }
    if (result.ok) await fetch(`${api}/invocation/${id}/response`, { method: 'POST', body: JSON.stringify(result.body ?? null) });
    else
      await fetch(`${api}/invocation/${id}/error`, {
        method: 'POST',
        headers: { 'Lambda-Runtime-Function-Error-Type': result.type },
        body: JSON.stringify({ errorType: result.type, errorMessage: result.message }),
      });
  }
}
