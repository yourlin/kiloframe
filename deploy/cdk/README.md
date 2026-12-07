# Kiloframe on AWS (CDK)

[中文](README.zh-CN.md)

AWS CDK v2 (TypeScript) app that describes the serverless cloud deployment of Kiloframe. Local mode does not use any of
it. The stacks are synthesized and unit-tested in CI; **deploying is up to you** (steps below). Nothing in this
directory names an account, Region, domain or certificate: every value is a parameter.

## What it creates

| Part    | Resources                                                                                                                                                                                                                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network | VPC with public (NAT only), private (API, agent, task Lambdas, internal ALB) and isolated (render Lambdas, no NAT route) subnets. Gateway endpoints for S3 and DynamoDB; interface endpoints for `sagemaker.api`, `sagemaker.runtime`, `bedrock-runtime`, `bedrock-agentcore`, `secretsmanager`, `sqs`, `sts`, `logs`, `monitoring`, `states` |
| Data    | DynamoDB single table (`PK`/`SK`, indexes `GSI1`–`GSI3` on `GSI<n>PK`/`GSI<n>SK`, TTL `expiresAt`, on demand, PITR); its resource policy denies data access that does not come through the VPC's DynamoDB gateway endpoint. Main bucket (project media), frontend bucket, outbound bucket for SaaS reference images                           |
| Entry   | CloudFront: `/*` frontend bucket (OAC), `/api/*` VPC origin to the internal ALB (no caching, every viewer header incl. Cookie and Authorization), `/media/*` main bucket (OAC, signed cookies, `nosniff` + `CSP: sandbox`). WAF WebACL (AWS managed rules + per-IP rate limit). Cognito user pool and app client                              |
| Compute | API Lambda (container image, arm64, Lambda Web Adapter), upload-ingest Lambda (S3 → EventBridge), notify Lambda (SNS → SQS, for SageMaker async results), scheduled Lambda (EventBridge Scheduler), render Lambda (isolated subnet, egress to the S3 prefix list only), task state machine (Step Functions) with its step Lambda              |
| Agent   | AgentCore Runtime (`AWS::BedrockAgentCore::Runtime`, the L1 `CfnRuntime` in aws-cdk-lib) in VPC network mode, when `agentImageUri` is set                                                                                                                                                                                                     |

Stacks: `Kiloframe` (everything) and `KiloframeWaf` (the WebACL). A CloudFront-scope WebACL can only be created in the
Region AWS designates for CloudFront global resources (see the AWS WAF developer guide); CDK checks this. When `region`
equals `wafRegion` the WebACL goes into `Kiloframe` and there is no `KiloframeWaf`; when `webAclArn` is given, no WAF is
created. The cross-Region value is passed with `Fn::GetStackOutput`, no custom resource.

## Parameters

Pass each as CDK context (`-c key=value`) or as the environment variable `KILOFRAME_CDK_<KEY>` in upper snake case
(`mediaPublicKeyPem` → `KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM`). Missing or malformed values fail synth with one message
that lists them all.

| Key                                        | Required           | Meaning                                                                                                                          |
| ------------------------------------------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `account`                                  | yes                | 12-digit account ID (falls back to `CDK_DEFAULT_ACCOUNT`)                                                                        |
| `region`                                   | yes                | Deployment Region (falls back to `CDK_DEFAULT_REGION`)                                                                           |
| `wafRegion`                                | unless `webAclArn` | Region of the CloudFront-scope WebACL (see above)                                                                                |
| `webAclArn`                                | no                 | Existing CloudFront-scope WebACL to attach instead of creating one                                                               |
| `apiImageUri`                              | yes                | ECR image of the API, `<account>.dkr.ecr.<region>.amazonaws.com/<repo>:<tag>` or `@sha256:...`, arm64                            |
| `tasksImageUri`                            | yes                | ECR image of the task Lambdas (step, notify): `server/lambda/Dockerfile` target `tasks`, arm64, same URI forms                   |
| `agentImageUri`                            | no                 | ECR image of the agent for AgentCore Runtime, arm64; no runtime is declared without it                                           |
| `mediaPublicKeyPem`                        | yes                | PEM public key of the key pair that signs the `/media/*` cookies (literal `\n` is accepted)                                      |
| `s3PrefixListId`                           | yes                | ID of the AWS-managed S3 prefix list of the deployment Region (render security group)                                            |
| `domainName` + `certificateArn`            | no, together       | Custom domain of the distribution and an ACM certificate CloudFront accepts (it must be issued in the same Region as the WebACL) |
| `cognitoDomainPrefix`                      | no                 | Cognito Hosted UI domain prefix                                                                                                  |
| `cognitoCallbackUrls`, `cognitoLogoutUrls` | no                 | Comma-separated; default `https://<domain>/api/auth/callback` and `https://<domain>/`                                            |
| `opsRoleArn`                               | no                 | Role still allowed to reach the table and the main bucket from outside the VPC                                                   |
| `interfaceEndpoints`                       | no                 | Comma-separated subset of the ten names above, or `none`; default all                                                            |
| `availabilityZones`                        | no                 | Comma-separated zones; default: CDK looks them up (read-only) with your credentials and stores them in `cdk.context.json`        |
| `maxAzs`, `natGateways`                    | no                 | Default 2 and 1                                                                                                                  |
| `wafRateLimit`                             | no                 | Requests per 5 minutes per IP, default 2000                                                                                      |
| `scheduleExpression`                       | no                 | EventBridge Scheduler expression, default `rate(5 minutes)`                                                                      |
| `egressAllowedDomains`                     | no                 | Recorded for the egress allowlist (not enforced yet, see below)                                                                  |

## Deploying (you run these)

Every command runs from the repository root with your own credentials. `<account>` and `<region>` are yours; nothing
here assumes one.

1. **ECR repository** (once): `aws ecr create-repository --repository-name kiloframe-api --image-scanning-configuration scanOnPush=true --region <region>`.
2. **API image.** [`server/lambda/Dockerfile`](../../server/lambda/Dockerfile) builds the API for linux/arm64: `server/` and
   `shared/` with production dependencies, the Lambda Web Adapter as an extension (pinned version), `KILOFRAME_MODE=cloud`.
   No web app, ffmpeg or Python. On an x86 machine buildx emulates arm64 (QEMU), which is slow but works:

   ```
   docker buildx build --platform linux/arm64 --provenance=false -f server/lambda/Dockerfile -t kiloframe-api:<tag> --load .
   ```

   `--provenance=false` keeps the push a single image manifest, which Lambda accepts. The task Lambdas (state machine
   step, SageMaker notifications) use the same Dockerfile's `tasks` target, the same code without the Web Adapter; push
   it to its own repository (`kiloframe-tasks`) and pass it as `tasksImageUri`:

   ```
   docker buildx build --platform linux/arm64 --provenance=false -f server/lambda/Dockerfile --target tasks -t kiloframe-tasks:<tag> --load .
   ```

3. **Push** it:

   ```
   aws ecr get-login-password --region <region> | docker login --username AWS --password-stdin <account>.dkr.ecr.<region>.amazonaws.com
   docker tag kiloframe-api:<tag> <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-api:<tag>
   docker push <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-api:<tag>
   ```

   Use a new tag per build (or the pushed `@sha256:` digest) as `apiImageUri`: Lambda resolves the image when the
   function is updated, so reusing a tag does not roll out a new image. Push the agent image the same way if you use one.

4. **Signing key pair.** `openssl genrsa -out media.key 2048 && openssl rsa -in media.key -pubout -out media.pub`.
   `media.pub` is `mediaPublicKeyPem`. Keep `media.key` in Secrets Manager for the API (it signs the cookies); never commit it.
5. **S3 prefix list ID.** `aws ec2 describe-managed-prefix-lists --region <region> --filters Name=prefix-list-name,Values=com.amazonaws.<region>.s3 --query 'PrefixLists[0].PrefixListId'`.
6. **Certificate (custom domain only).** Request or import it in ACM in the CloudFront Region, then validate it.
7. **Bootstrap** both Regions once: `pnpm --filter @kiloframe/cdk exec cdk bootstrap aws://<account>/<region> aws://<account>/<wafRegion>`.
8. **Review**: `pnpm --filter @kiloframe/cdk exec cdk diff -c account=... -c region=... -c apiImageUri=... ...` (or set the `KILOFRAME_CDK_*` variables).
9. **Deploy**: `pnpm --filter @kiloframe/cdk exec cdk deploy --all <same parameters>`.
10. **Frontend**: `pnpm build`, then `scripts/upload-web.sh <FrontendBucketName>` (append `--dryrun` to see what it would
    do, or `--profile <name>`). It uploads `web/dist/assets/*` with `Cache-Control: public, max-age=31536000, immutable`
    and everything else, `index.html` last, with `no-cache`, the same headers the local server sends. Old hashed assets
    stay in the bucket so open tabs keep working; other files no longer built are deleted. No invalidation is needed:
    the `/*` cache policy honours `no-cache` (it keeps `index.html` for at most its one-second minimum TTL). The
    frontend bucket has no VPC condition, so this works from your machine. (The main bucket and the table only accept
    `opsRoleArn` from outside the VPC.)
11. **DNS**: point `domainName` at the `DistributionDomainName` output.

To roll out a new API build, repeat steps 2, 3 and 9 with a new tag; for a new web build, step 10.

### How requests reach the API

- CloudFront `/api/*` → VPC origin → internal ALB (HTTP 80, idle timeout 120 s) → API Lambda (timeout 120 s) → Lambda Web
  Adapter → Fastify on `127.0.0.1:8080` (`AWS_LWA_PORT`; the server reads the same variable in cloud mode).
- **Host.** `/api/*` uses the managed `AllViewer` origin request policy, so the API sees the viewer's `Host`: the custom
  domain, or the distribution's `*.cloudfront.net` name when there is none. The stack sets `KILOFRAME_ALLOWED_HOSTS` to that
  public host plus the ALB's DNS name (in-VPC callers such as the agent's tool bridge). Requests with another `Host` get
  421, and state-changing requests whose `Origin` is not one of those hosts get 403. With a custom domain, the
  `*.cloudfront.net` name is therefore refused by the API.
- **Health.** `GET /api/health` answers `{"ok":true}` without a session and whatever the `Host`; the ALB target group
  checks it and the adapter waits for it before the first request (`AWS_LWA_READINESS_CHECK_PATH`).
- **Timeouts.** The 120 s ALB and Lambda limits are for the agent's synchronous tools, which call the ALB directly. Browser
  requests also pass CloudFront, whose `/api/*` origin read timeout is 60 s.
- **SPA routes.** A CloudFront Function on the default behavior rewrites paths without a file extension to `/index.html`.
  `/api/*` and `/media/*` are not affected; there is no distribution-wide error response that would turn their 404s into
  the web app.
- In cloud mode the API mounts neither the web app nor `/media/*` and starts no background work (task recovery, deploy
  resume, idle sweep, SQS loop, default admin account); see `startup` in `server/src/app.ts` for what takes each over.

The table, the main and frontend buckets and the user pool are retained when the stack is deleted; the table also has
deletion protection.

## Checks without AWS

```
pnpm --filter @kiloframe/cdk typecheck
pnpm --filter @kiloframe/cdk test       # aws-cdk-lib/assertions
pnpm --filter @kiloframe/cdk synth:ci   # synth with made-up parameters, no credentials needed
```

## Not done yet

- **API Lambda, interim state.** Until the DynamoDB repository lands, every Lambda instance keeps its own SQLite database
  in `/tmp/kiloframe` (not shared, lost on recycle). A cold start also downloads the motion fonts and the muser engine into `/tmp`
  (about 135 MB, through NAT), started by `registerMotionRoutes`. Routes that run ffmpeg in the request
  (`GET /api/assets/:id/media-info`, `GET /api/assets/:id/thumb`, `POST /api/assets/:id/poster`,
  `POST /api/projects/:pid/frame`) fail in the API image, which has no ffmpeg.

- **NAT egress allowlist.** Egress through NAT is open. The plan is an AWS Network Firewall between the private subnets
  and NAT with a stateful domain-list rule group built from `egressAllowedDomains` (Hugging Face, SaaS vendors, web
  fetch); it needs firewall subnets and per-AZ route changes, so it is left out until it can be tested.
- **Handlers.** Ingest, scheduled and render Lambdas run placeholder code (`index.ingest`, `index.tick`,
  `index.render`); the render Lambda becomes a container image with chrome-headless-shell and ffmpeg.
- **Tasks.** The state machine (`server/src/sfn/definition.ts`) runs a task's nodes layer by layer, each node in the step
  Lambda (15 minutes at most). SageMaker async nodes return once submitted and are collected after the SNS notification,
  so the Endpoints' async notification config must point at the `InferenceResultsTopicArn` output. Nodes that need
  ffmpeg, a human, a long render or an external service's own polling do not fit one step yet (see `server/src/sfn/step.ts`).
- **ALB listener** is HTTP on port 80, reachable only from the VPC CIDR (CloudFront VPC origin ENIs). Add an HTTPS
  listener when a private certificate is available.
- **Media key layout.** CloudFront forwards `/media/<key>` to S3 as `media/<key>`, so the cloud BlobStore stores each
  BlobStore key under `media/`. Objects under `exports/` expire after a day; per-project exports under
  `media/p/<projectId>/exports/` expire when written with the tag `kiloframe:expire=1d` (S3 lifecycle prefixes cannot match
  the middle of a key).
- **WAF.** `SizeRestrictions_BODY` of the common rule set only counts, so large `/media/*` uploads are not blocked.
- **Cost.** Each interface endpoint, NAT gateway and the WAF bill by the hour; trim `interfaceEndpoints` for test stacks.
