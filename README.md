# Kiloframe — GenAI Creative Studio on Amazon SageMaker

[中文说明](README.zh-CN.md)

Kiloframe is a local web studio that turns open-weight image, video, speech, music and digital-human models into one
creative workspace. You describe an idea, an AI agent builds a node-based canvas for it, and every generation step
runs on **Amazon SageMaker Asynchronous Inference** endpoints that the studio deploys for you and **scales to zero**
when idle, so you only pay while something is being generated.

> **Sample code, not for production use.** This project is provided as an example of how to orchestrate
> open-weight generative models on Amazon SageMaker. Review, test and harden it (authentication, monitoring,
> cost controls, content safety) before using any part of it in production. Deploying it creates AWS resources
> that are billed to your account.

## What you can do

- **One entry point** – type an idea; a new canvas opens and an agent (Claude Code, Codex, Gemini CLI or
  Kiro CLI over the [Agent Client Protocol](https://agentclientprotocol.com)) lays out the workflow for you.
  In these studio chats, anything that costs money (image, video or song generation, running a workflow) always
  asks for your approval first, with a cost estimate — the studio server enforces this itself, even if the agent
  CLI runs in an auto-approve mode. (External-agent tokens are the one exception, see [Agents](#agents).)
- **Node canvas** – text, image, video, audio and script nodes; drag to connect, `@` to reference upstream
  results, auto-layout, undo/redo, groups, storyboard view, autosave.
- **Templates** – 16 ready-made scenarios (product shots, auto-subtitles, dubbing + lip-sync, stem separation,
  long takes, talking-head videos, …; one of them needs a score-planning runtime that is not bundled, and the UI
  marks it as needing a runtime). Workflows the agent builds are saved to _My templates_ automatically.
- **Capabilities on SageMaker** – text-to-image, upscaling, background removal, text/image to video, video
  extension, lip-sync, text-to-speech and voice cloning, speech recognition with timed subtitles, vocal /
  instrumental separation, digital humans (talking portrait from an image + audio), song generation from lyrics.
- **Operations** – multi-endpoint routing by capability, scale-to-zero with proactive scale-down, cold-start and
  cost estimates, per-project budgets, resumable tasks (survives restarts and network outages).

## Built-in models

Only models whose weights are under permissive licences are built in (plus LatentSync for lip-sync, see below).
Weights are **not** shipped with this repository: they are downloaded from their original publishers (mostly
Hugging Face) into **your** AWS account when you deploy — staged to your S3 bucket, fetched by the endpoint at a
pinned commit, or baked into the runtime image you build.

| Capability                       | Model                                                | Weights licence                                                                 |
| -------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| Text-to-image                    | Z-Image Turbo, FLUX.2 klein 4B                       | Apache-2.0                                                                      |
| Text/image-to-video              | Wan2.2 A14B (GGUF)                                   | Apache-2.0                                                                      |
| Digital human                    | InfiniteTalk + Wan2.1 I2V 14B, chinese-wav2vec2      | Apache-2.0, MIT                                                                 |
| Speech / voice cloning / ASR     | Qwen3-TTS, Fun-CosyVoice3, Qwen3-ASR + ForcedAligner | Apache-2.0                                                                      |
| Song generation                  | ACE-Step 1.5                                         | MIT                                                                             |
| Upscaling, background removal    | Real-ESRGAN, SwinIR, SeedVR2, BiRefNet               | BSD-3-Clause, Apache-2.0, MIT                                                   |
| Vocals / instrumental separation | Mel-Band RoFormer, Demucs v4                         | MIT                                                                             |
| Lip-sync                         | LatentSync 1.6                                       | CreativeML OpenRAIL++-M (use-based restrictions — accept them before deploying) |

Repositories, licences, benchmarks and instance sizing for every model are in [docs/models.md](docs/models.md).
**You are responsible for complying with the licence of every model you deploy.**

### Bring your own models

The model catalogue is pluggable. Copy [`config/models.example.yaml`](config/models.example.yaml) to
`config/models.local.yaml` (ignored by git) and add:

- `profiles` – capability combinations, shown as endpoint cards (e.g. _video · generate + upscale + lip-sync_);
- `variants` – deployable model versions, including the Hugging Face repositories and revisions to stage (`weights`);
- `imageModels` – options for the image node's model dropdown;
- `guides` – prompt-writing guidance the agent uses for a model family.

Restart the studio and the new entries appear in the deployment wizard. A variant must use an architecture the
runtime image already supports (for example another GGUF quantisation of Wan2.2); a brand-new architecture
needs inference code. Nodes can pin a specific model version when several are deployed.

## Quick start

| Mode       | Command                                                                                                                               | Open                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Local      | `scripts/quickstart.sh`                                                                                                               | http://localhost:8787                      |
| Container  | `docker compose up --build` (or `scripts/container-run.sh`)                                                                           | http://localhost:8787                      |
| Amazon EC2 | deploy [`deploy/ec2/kiloframe-ec2.yaml`](deploy/ec2/kiloframe-ec2.yaml), then use the SSM port-forward command from the stack outputs | http://localhost:8787 (through the tunnel) |

Details: [docs/run-modes.md](docs/run-modes.md). Node.js dependencies always install from the committed
`pnpm-lock.yaml` (`pnpm install --frozen-lockfile`); the version ranges in the `package.json` files only matter when
the lock file is regenerated.

Requirements for local mode: Node.js 24+ (26 recommended), pnpm 10 (`corepack enable`), Python 3.10+, and AWS
credentials for deployment; ffmpeg is optional. First login is `admin` / `password`: you must change the password,
then choose the interface language (English or Chinese) for the UI, the sample project and the templates.

Without AWS credentials the studio runs in **demo mode** (placeholder outputs) so you can try the whole flow.
With credentials, open _Settings → AWS & resources_ to set up the S3 bucket, the least-privilege SageMaker
execution role and the completion notifications (SNS → SQS) in one click, then deploy models from
_Settings → Model deployments_. The bucket is the SageMaker default bucket `sagemaker-<region>-<account>`; if it
already exists it is reused **and modified**: all four Block Public Access settings are turned on, default
encryption (SSE-S3) is added if the bucket has none, a TLS-only `Deny` statement is appended to its bucket policy,
and S3 Intelligent-Tiering lifecycle rules are added for the studio prefixes (existing rules are kept).

## Agents

| Agent       | Command                                                |
| ----------- | ------------------------------------------------------ |
| Claude Code | `npx -y @agentclientprotocol/claude-agent-acp@0.100.0` |
| Codex       | `npx -y @agentclientprotocol/codex-acp@2.5.0`          |
| Gemini CLI  | `npx -y @google/gemini-cli@0.67.0 --experimental-acp`  |
| Kiro CLI    | `kiro-cli acp` (run `kiro-cli login` first)            |

The npx adapters are pinned to exact versions (`AGENT_PACKAGES` in `server/src/settings.ts`), so a new npm release is
never run automatically. They run with your local user's permissions: review an adapter's release notes before
raising its pin.

Sign in to the CLI you want to use on your machine first. Each chat session gets its own MCP tool bridge with a
short-lived token scoped to the current user and project (generate media, build and run workflows, use
templates). In these chats, every costly tool call (image, video or song generation, running a workflow) is held
by the studio server until you approve it in a dialog that shows the cost estimate and the project budget; this does
not depend on the agent's own permission settings. Agents running elsewhere on the same machine can connect with
revocable tokens from _Settings → External agents_; those tokens act for you in one project, so only create them
for agents you trust. Such a token is refused paid generations by default; if you create it with _Allow paid
generations without asking_, it runs them **without** an approval dialog (there is no studio chat to show one in).

## Architecture

```
Browser ──► Studio (Node.js, 127.0.0.1:8787 by default, SQLite)
              ├─ ACP ──► local coding agent ──MCP (stdio)──► studio tool API
              └─ workflow engine (DAG, resumable)
              ▼
   S3 input → InvokeEndpointAsync → SageMaker async endpoints (image | video + speech | avatar | music)
                                     └─ S3 output + progress ─► SNS → SQS ◄── studio long-poll (outbound only)
```

Runtime images are built in your account with AWS CodeBuild (no local Docker needed) and stored in Amazon ECR;
the large model weights (image generation, Wan2.2, InfiniteTalk, ACE-Step) are staged to S3 once and mounted
read-only by the endpoints. The speech, lip-sync, background-removal and vocal-split models are downloaded from
Hugging Face at a pinned commit on first use.

## Security

- The studio **binds 127.0.0.1 by default** (`KILOFRAME_HOST`; the container image binds `0.0.0.0` inside the
  container but publishes the port on the host's 127.0.0.1 only). Do not set `KILOFRAME_HOST` to a non-loopback
  address. It validates `Host` / `Origin` headers (extra accepted `Host` values come from
  `KILOFRAME_ALLOWED_HOSTS`), uses `HttpOnly` + `SameSite=Strict` session cookies and rate-limits sign-in. To use
  it from another machine, use an SSH tunnel (`ssh -L 8787:127.0.0.1:8787 <host>`) or the SSM port forward of the
  EC2 template.
- The built-in username / password accounts are meant for a single person or a small team on one machine. Put an
  identity provider of your organisation in front of it before offering it as a shared service.
- No inbound ports: completion notifications are received by long-polling SQS.
- The EC2 template has no inbound security-group rules, enforces IMDSv2, encrypts the root volume, scopes the
  instance role to the studio's own resources and makes every IAM role the studio creates carry a permissions
  boundary.
- The S3 bucket gets all four Block Public Access settings, default encryption (if it had none) and a TLS-only
  bucket-policy statement. Generated media is
  downloaded to the studio and served only to signed-in users; nothing is published publicly.

## Responsible use

Voice cloning, lip-sync and digital humans can be misused to impersonate people. Only use voices and faces you
have the right to use and the consent of the people involved, follow the licence and use restrictions of each
model (for example, the LatentSync licence forbids impersonation, disinformation and using someone's likeness
without consent), and label AI-generated media where required. You are responsible for the content you generate
and for complying with the laws that apply to you.

## Development

```bash
scripts/quickstart.sh --dev   # web on http://localhost:5173 (hot reload) + API on http://127.0.0.1:8787
pnpm check                    # typecheck + lint + format check
pnpm test                     # server tests + SageMaker-side Python tests (no GPU or AWS needed)
```

```
server/     Fastify + node:sqlite, ACP client, MCP bridge, workflow engine, SageMaker / SQS integration
web/        React 19 + Vite + Ant Design 6 / X + React Flow
shared/     shared types, node registry, model catalogue
sagemaker/  inference code, runtime images, deployment / staging / cleanup scripts, tests
config/     model catalogue extension (models.example.yaml)
deploy/     Amazon EC2 CloudFormation template
scripts/    quick start and container helpers
docs/       run modes, built-in models
```

## Cost

You pay for what the studio creates in your account: SageMaker endpoint instances while they are running (they
scale to zero when idle; the first request after idle has a cold start of several minutes), S3 storage for
weights and outputs, Amazon ECR storage for the runtime images, CodeBuild minutes for image builds and weight
staging, and small amounts of CloudWatch, SNS and SQS usage. GPU instances are expensive — check the estimate shown
before each deployment and generation (costly actions from studio agent chats always wait for your approval;
external-agent tokens created with _Allow paid generations without asking_ do not), use the per-project
budgets, and delete endpoints you no longer need from _Settings → Model deployments_. The _Work hours_ and _Always on_ idle
policies keep an instance running and are billed for that time.

## Security issue notifications

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file. Third-party components and
model weights are subject to their own licences; see [THIRD-PARTY-LICENSES](THIRD-PARTY-LICENSES).

### Personal use and the Remotion licence

This repository is maintained for **personal use**. The code-generated animation module (`server/src/motion/`,
`server/motion-runtime/`, `scripts/motion-p0/`) renders with [Remotion](https://www.remotion.dev) 4.0.539, which
is source-available under the [Remotion License](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md),
not an open-source licence. Under that licence the free tier covers individuals, for-profit organisations with up to
3 employees, non-profit organisations, and evaluation; any other organisation needs a
[Remotion Company License](https://www.remotion.dev/docs/license/pricing) to use it. The MIT-0 licence of this
repository does not cover Remotion and grants no rights to it.

If you are not eligible for the free tier and do not hold a Company License, remove `server/src/motion/` before
running the studio: the module is optional and the rest of the studio works without it.
