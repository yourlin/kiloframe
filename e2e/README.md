# Browser e2e (local mode)

Playwright tests of the local studio: the built `web/dist` and the server from source, started twice with temporary
data directories on ports 18787 (events over SSE) and 18788 (`KILOFRAME_EVENT_TRANSPORT=poll`). Every generation module
stays on the offline mock provider, the chat uses the scripted agent in `server/test/fixtures/fake-acp-agent.mjs`, and
the studios get no AWS credentials. Nothing calls SageMaker, AWS, a SaaS or a model.

```sh
pnpm test:e2e                          # builds web/dist, then runs everything
pnpm build && pnpm --filter @kiloframe/e2e test -g library   # one file
pnpm --filter @kiloframe/e2e exec playwright show-report e2e/playwright-report
```

Needs `ffmpeg` on the PATH and Playwright's Chromium (`pnpm --filter @kiloframe/e2e exec playwright install chromium`).

| Variable                     | Effect                                                                                                                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `KILOFRAME_E2E_PORT`         | First port (default 18787; the polling studio uses the next one)                                                                                                                                   |
| `KILOFRAME_E2E_KEEP=1`       | Keep the temporary data directories after the run                                                                                                                                                  |
| `KILOFRAME_E2E_CACHE`        | Where the studio's code-animation fonts are cached between runs (default `~/.cache/kiloframe-e2e`)                                                                                                 |
| `KILOFRAME_E2E_REAL_AGENT=1` | Also run `tests/agent-smoke.spec.ts` against the real default agent (two short turns, one free tool). Uses model tokens on the agent's account and keeps this machine's credentials; not run in CI |

Tests tagged `@events` run on both studios; the rest run on the SSE one. `first-login.setup.ts` signs in each fresh
studio once (changes the default password, picks the language) and saves the session for the other tests.
