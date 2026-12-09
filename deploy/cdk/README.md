# Kiloframe on AWS (CDK)

[中文](README.zh-CN.md)

AWS CDK v2 (TypeScript) app that describes the serverless cloud deployment of Kiloframe. Local mode does not use any of
it. The stacks are synthesized and unit-tested in CI; **deploying is up to you** (steps below). Nothing in this
directory names an account, Region, domain or certificate: every value is a parameter.

## What it creates

| Part    | Resources                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network | VPC with public (NAT only), private (API, agent, task Lambdas, internal ALB) and isolated (render Lambda and Fargate render tasks, no NAT route) subnets. Gateway endpoints for S3 and DynamoDB; interface endpoints for `sagemaker.api`, `sagemaker.runtime`, `bedrock-runtime`, `bedrock-agentcore`, `secretsmanager`, `sqs`, `sts`, `logs`, `monitoring`, `states`, `ecr.api`, `ecr.dkr`. With `egressAllowedDomains`, a Network Firewall domain allowlist in front of NAT                                         |
| Data    | DynamoDB single table (`PK`/`SK`, indexes `GSI1`–`GSI3` on `GSI<n>PK`/`GSI<n>SK`, TTL `expiresAt`, on demand, PITR); its resource policy denies data access that does not come through the VPC's DynamoDB gateway endpoint. Main bucket (project media), frontend bucket, outbound bucket for SaaS reference images                                                                                                                                                                                                   |
| Entry   | CloudFront: `/*` frontend bucket (OAC), `/api/*` VPC origin to the internal ALB (no caching, every viewer header incl. Cookie and Authorization), `/media/*` main bucket (OAC, signed cookies, `nosniff` + `CSP: sandbox`). WAF WebACL (AWS managed rules + per-IP rate limit). Cognito user pool and app client                                                                                                                                                                                                      |
| Compute | API Lambda (container image, arm64, Lambda Web Adapter), media Lambdas from one image with ffmpeg (upload ingest on S3 → EventBridge, media ops the API calls), notify Lambda (SNS → SQS, for SageMaker async results), scheduled Lambda (EventBridge Scheduler), render Lambda and Fargate render task (ECS cluster) from the render image (isolated subnets, egress to the S3 prefix list and the ECR / logs endpoints only, a role limited to `render/`), task state machine (Step Functions) with its step Lambda |
| Agent   | AgentCore Runtime (`AWS::BedrockAgentCore::Runtime`, the L1 `CfnRuntime` in aws-cdk-lib) in VPC network mode, when `agentImageUri` is set; with it, the chat worker Lambda (`tasks` image, handler `chat`, 15 minutes, private subnets): the API stores a chat message and invokes it asynchronously, and it runs the agent turn (InvokeAgentRuntime, the table)                                                                                                                                                      |

Stacks: `Kiloframe` (everything) and `KiloframeWaf` (the WebACL). A CloudFront-scope WebACL can only be created in the
Region AWS designates for CloudFront global resources (see the AWS WAF developer guide); CDK checks this. When `region`
equals `wafRegion` the WebACL goes into `Kiloframe` and there is no `KiloframeWaf`; when `webAclArn` is given, no WAF is
created. The cross-Region value is passed with `Fn::GetStackOutput`, no custom resource.

## Parameters

Pass each as CDK context (`-c key=value`) or as the environment variable `KILOFRAME_CDK_<KEY>` in upper snake case
(`mediaPublicKeyPem` → `KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM`). Missing or malformed values fail synth with one message
that lists them all.

| Key                                        | Required           | Meaning                                                                                                                                                                                                |
| ------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `account`                                  | yes                | 12-digit account ID (falls back to `CDK_DEFAULT_ACCOUNT`)                                                                                                                                              |
| `region`                                   | yes                | Deployment Region (falls back to `CDK_DEFAULT_REGION`)                                                                                                                                                 |
| `wafRegion`                                | unless `webAclArn` | Region of the CloudFront-scope WebACL (see above)                                                                                                                                                      |
| `webAclArn`                                | no                 | Existing CloudFront-scope WebACL to attach instead of creating one                                                                                                                                     |
| `apiImageUri`                              | yes                | ECR image of the API, `<account>.dkr.ecr.<region>.amazonaws.com/<repo>:<tag>` or `@sha256:...`, arm64                                                                                                  |
| `tasksImageUri`                            | yes                | ECR image of the task Lambdas (step, notify): `server/lambda/Dockerfile` target `tasks`, arm64, same URI forms                                                                                         |
| `mediaImageUri`                            | yes                | ECR image of the media Lambdas ([`media/Dockerfile`](../../media/Dockerfile): server code + ffmpeg), same format, arm64                                                                                |
| `mediaPrivateKeySecretName`                | no                 | Secrets Manager name of the signing private key, default `kiloframe/media/cloudfront-private-key` (the stack creates it)                                                                               |
| `mediaCookieHours`                         | no                 | Hours a `/media/*` signed cookie is valid, 1–24, default 4 (the web app renews it before then)                                                                                                         |
| `renderImageUri`                           | yes                | ECR image of code-animation renders ([`render/Dockerfile`](../../render/Dockerfile): motion runtime, chrome-headless-shell, ffmpeg), same format, arm64: the render Lambda and the Fargate render task |
| `agentImageUri`                            | no                 | ECR image of the agent for AgentCore Runtime, arm64; no runtime is declared without it                                                                                                                 |
| `mediaPublicKeyPem`                        | yes                | PEM public key of the key pair that signs the `/media/*` cookies (literal `\n` is accepted)                                                                                                            |
| `s3PrefixListId`                           | yes                | ID of the AWS-managed S3 prefix list of the deployment Region (render security group)                                                                                                                  |
| `cloudFrontPrefixListId`                   | yes                | ID of the AWS-managed prefix list `com.amazonaws.global.cloudfront.origin-facing` in the deployment Region; the ALB security group admits CloudFront VPC origin traffic through it                     |
| `domainName` + `certificateArn`            | no, together       | Custom domain of the distribution and an ACM certificate CloudFront accepts (it must be issued in the same Region as the WebACL)                                                                       |
| `cognitoDomainPrefix`                      | yes                | Cognito Hosted UI domain prefix (`<prefix>.auth.<region>.amazoncognito.com`, unique in the Region); cloud sign-in goes through it                                                                      |
| `cognitoAdminGroup`                        | no                 | Cognito group whose members are studio admins; default `kiloframe-admin`                                                                                                                               |
| `passwordMinLength`                        | no                 | Minimum Cognito password length, 8–128, default 12 (no character-class rules)                                                                                                                          |
| `cognitoCallbackUrls`, `cognitoLogoutUrls` | no                 | Comma-separated; default `https://<domain>/api/auth/callback` and `https://<domain>/`. The API uses the first of each                                                                                  |
| `opsRoleArn`                               | no                 | Role still allowed to reach the table and the main bucket from outside the VPC                                                                                                                         |
| `interfaceEndpoints`                       | no                 | Comma-separated subset of the twelve names above, or `none`; default all. Without `ecr.api`, `ecr.dkr` and `logs` there is no Fargate render task                                                      |
| `availabilityZones`                        | no                 | Comma-separated zones; default: CDK looks them up (read-only) with your credentials and stores them in `cdk.context.json`                                                                              |
| `maxAzs`, `natGateways`                    | no                 | Default 2 and 1                                                                                                                                                                                        |
| `wafRateLimit`                             | no                 | Requests per 5 minutes per IP, default 2000                                                                                                                                                            |
| `scheduleExpression`                       | no                 | EventBridge Scheduler expression, default `rate(5 minutes)`                                                                                                                                            |
| `egressAllowedDomains`                     | no                 | Comma-separated domains NAT egress is limited to; set, it adds a Network Firewall (billed hourly, see [NAT egress allowlist](#nat-egress-allowlist)). Default empty: no firewall, egress open          |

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
   function is updated, so reusing a tag does not roll out a new image. Push the agent image the same way if you use one,
   and the media image (`docker buildx build --platform linux/arm64 --provenance=false -f media/Dockerfile -t kiloframe-media:<tag> --load .`,
   ECR repository `kiloframe-media`) as `mediaImageUri`. The render image goes to `kiloframe-render` and is
   `renderImageUri` (the render Lambda runs its `render/index.handler`, the Fargate task the same image with the entry
   point `node /var/task/render/fargate.mjs`):

   ```
   docker buildx build --platform linux/arm64 --provenance=false -f render/Dockerfile -t kiloframe-render:<tag> --load .
   docker tag kiloframe-render:<tag> <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-render:<tag>
   docker push <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-render:<tag>
   ```

4. **Signing key pair.** `openssl genrsa -out media.key 2048 && openssl rsa -in media.key -pubout -out media.pub`.
   `media.pub` is `mediaPublicKeyPem`. After the first deploy, put `media.key` into the secret the stack made (output
   `MediaSigningKeySecretArn`; it starts with a random placeholder): `aws secretsmanager put-secret-value --secret-id <arn>
--secret-string file://media.key`. The API signs cookies and upload URLs with it; never commit it.
5. **S3 prefix list ID.** `aws ec2 describe-managed-prefix-lists --region <region> --filters Name=prefix-list-name,Values=com.amazonaws.<region>.s3 --query 'PrefixLists[0].PrefixListId'`.
   The CloudFront one (`cloudFrontPrefixListId`) the same way with `Values=com.amazonaws.global.cloudfront.origin-facing`.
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
12. **First admin** (see [Signing in](#signing-in-cognito)): create a user in the pool and add it to the admin group.

To roll out a new API build, repeat steps 2, 3 and 9 with a new tag; for a new web build, step 10.

### Signing in (Cognito)

The cloud studio has no local accounts and no default `admin` / `password`: users sign in with the Cognito Hosted UI
(authorization code grant with PKCE), and the API then sets the studio's own session cookie (`kf_sid`, HttpOnly, Secure,
SameSite=Strict, 7 days, kept in the table with a TTL), as a local sign-in does.

- **App client.** Confidential (`GenerateSecret`): the code exchange runs in the API, a custom resource copies the
  secret at deploy time into a Secrets Manager secret that only the API role may read (its ARN, not the value, is in the
  API's environment), and the API sends
  PKCE (S256) too, so a stolen authorization code is useless without both the secret and the verifier. A public client
  would rely on PKCE alone.
- **Settings the stack gives the API**: `KILOFRAME_COGNITO_USER_POOL_ID`, `KILOFRAME_COGNITO_CLIENT_ID`,
  `KILOFRAME_COGNITO_DOMAIN`, `KILOFRAME_COGNITO_REDIRECT_URI` and `KILOFRAME_COGNITO_LOGOUT_URI` (first callback / sign-out
  URL; the API never builds them from the request's `Host`), `KILOFRAME_COGNITO_CLIENT_SECRET_ARN`,
  `KILOFRAME_COGNITO_ADMIN_GROUP`.
- **ID token checks** (jose): RS256 signature against the pool's JWKS, `iss` = the pool, `aud` = the app client, `exp`,
  `token_use` = `id`, and the `nonce` of this sign-in. `state` is checked against a 10-minute `__Host-` cookie first.
- **Users and roles.** The first sign-in creates the studio user, keyed by the pool and the token's `sub` (username from
  `preferred_username`, else `cognito:username`). Every sign-in sets the role: admin when the user is in the
  `cognitoAdminGroup` group, user otherwise. A change in Cognito takes effect at the next sign-in; an existing studio
  session keeps its role until then (sign the user out by disabling them in the studio, which ends their sessions).
- **What stays in the studio.** Disabling and deleting users (Settings → Users). Password sign-in, password changes,
  creating users and changing roles answer `403 managed_by_cognito`. Sign-out ends the studio session and then the
  Cognito session (Hosted UI `/logout`).
- **Egress.** The API reaches the token endpoint `<prefix>.auth.<region>.amazoncognito.com` and the JWKS on
  `cognito-idp.<region>.amazonaws.com` through NAT; add both to `egressAllowedDomains`.
- Agent access tokens (Settings → External agents) and the agent's MCP tool tokens are bearer tokens of their own and do
  not use Cognito.

**First admin (you run these, after the deploy).** Self sign-up is off, so create the user yourself, then add it to the
admin group. `<UserPoolId>` and `<CognitoAdminGroup>` are stack outputs:

```
aws cognito-idp admin-create-user --region <region> --user-pool-id <UserPoolId> --username <name> \
  --user-attributes Name=email,Value=<email> Name=email_verified,Value=true
aws cognito-idp admin-add-user-to-group --region <region> --user-pool-id <UserPoolId> --username <name> --group-name <CognitoAdminGroup>
```

Cognito emails a temporary password; open the studio, choose **Sign in**, and set a new password on the Hosted UI. The
console (Amazon Cognito → User pools → Users / Groups) does the same. Other users are created the same way, without the
group step.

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

### Media (`/media/*`)

- **Reading.** CloudFront serves `/media/<key>` from the main bucket's `media/<key>` (OAC) only with a valid CloudFront
  signature (trusted key group). The API sets signed cookies (custom policy, RSA-SHA256, `CloudFront-Hash-Algorithm=SHA256`)
  after its own access check, one set per prefix with `Path=/media/<prefix>`: `u/<userId>/` with the project list,
  `p/<projectId>/` when the web app opens a project (`POST /api/media/cookies`), `admin/` for admins. Sets of several
  projects sit side by side; each request carries only the set of its own prefix. They are session cookies, valid for
  `mediaCookieHours`, and the web app asks again ten minutes before they expire. Downloads add
  `response-content-disposition`, the one query string the `/media/*` cache policy forwards.
- **Uploading.** `POST /api/uploads` registers a file (access, extension allowlist, size limit) and returns a signed URL
  (canned policy) for exactly `/media/<prefix>/uploads/<id>/file.<ext>`; the browser PUTs it there. OAC signs PUTs to S3
  like GETs (SigV4; the S3 origin needs no `x-amz-content-sha256` from the viewer, unlike a Lambda URL origin) and the
  bucket policy allows the distribution to write. A CloudFront Function on `/media/*` passes GET and HEAD, and PUT only to
  that upload path with signed-URL parameters: a read cookie covers a whole project prefix and would otherwise let its
  holder overwrite the project's files. Everything else (DELETE, POST, ...) is refused. A signed URL cannot limit the body
  size, so the ingest checks it after the fact.
- **Ingest.** S3 → EventBridge `Object Created` on `media/{p,u}/*/uploads/*/file.*` invokes the Ingest Lambda: no
  registration, another extension, over the size limit or not what ffprobe expects for the extension → deleted. An asset
  upload is copied to `media.<ext>` beside it (Content-Type from the extension; MP4 / MOV rewritten with `+faststart`,
  streams copied), gets its thumbnail and media info, and becomes an asset; the web app polls `GET /api/uploads/status`.
  Posters, covers and muser projects are finished by the route that uses them (`{ uploadId }`).
- **Media ops.** The API image has no ffmpeg: media info, the thumbnail fallback, posters and frame grabs invoke the
  MediaOps Lambda (same image) synchronously (`KILOFRAME_MEDIA_FUNCTION`). Neither media Lambda can write outside
  `media/` and `repo/`, nor delete outside upload folders.

The table, the main and frontend buckets and the user pool are retained when the stack is deleted; the table also has
deletion protection.

## Reusing existing SageMaker Endpoints

Endpoints a local studio already deployed (its Settings → Deploy page) can serve the cloud studio too, so the model
weights and GPU instances are not paid twice. The cloud studio sends each job's inputs, outputs and progress through its
own main bucket; the Endpoint keeps writing its async response to its own `S3OutputPath` and notifying its own topics.
Four optional parameters connect the two:

| Key                      | Meaning                                                                                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sagemakerRoleArns`      | Comma-separated execution roles of the Endpoints' models. They may read and write `sagemakerPrefixes` of the main bucket from outside the VPC, and nothing else of it                                         |
| `sagemakerPrefixes`      | Top-level key prefixes of those jobs, default `image,video,music` (the module prefixes of the studio's settings); never `media`, `render`, `exports` or `spill`                                               |
| `sagemakerOutputBuckets` | Comma-separated buckets of the Endpoints' `S3OutputPath` / `S3FailurePath`; the step, media step, API and scheduled Lambdas get `s3:GetObject` on them                                                        |
| `inferenceTopicArns`     | Comma-separated SNS topics of the Endpoints' async notifications; the stack's notification queue subscribes to them. Notifications of jobs the cloud studio did not submit find no task token and are dropped |

The execution role also needs `s3:GetObject` / `s3:PutObject` on those prefixes of the main bucket in its own IAM
policy if it is in another account; in the same account the bucket policy statement is enough. After the deploy, enter
the Endpoint names on the cloud studio's Settings page as on a local one. The scheduled scale-down looks at the
Endpoint's CloudWatch backlog, which counts every caller's jobs, so it does not scale an Endpoint the local studio is
using to zero.

## NAT egress allowlist

Off by default. With `egressAllowedDomains` empty the stack has no Network Firewall resource and the VPC is exactly
what it was before this option existed (`test/network-off.snapshot.json` pins it). Set it and the stack adds:

- a `firewall` subnet (`/28`) in each AZ and one AWS Network Firewall per AZ in it (`<stack>-egress-<n>`);
- routes: private subnet `0.0.0.0/0` → the firewall endpoint of its AZ → firewall subnet `0.0.0.0/0` → NAT → internet
  gateway. Each public subnet gets a route per private subnet CIDR back to that subnet's firewall endpoint, so the return
  path passes the same endpoint (the firewall is stateful);
- one stateful domain-list rule group (`ALLOWLIST`, TLS SNI and HTTP `Host`) under strict rule order, with the policy's
  default actions `aws:drop_established` + `aws:alert_established`: a connection whose SNI / `Host` is not on the list
  is dropped, and so is any other protocol leaving through NAT. Alerts go to CloudWatch Logs
  `/aws/vendedlogs/<stack>-egress/alerts` (kept 30 days).

Not through the firewall: S3 and DynamoDB (gateway endpoint routes are more specific than `0.0.0.0/0`), the interface
endpoints (VPC-local), and the render subnets (no default route at all). The other subnets keep their CIDRs, so turning
it on or off only adds or removes resources and retargets the two private default routes in place.

**Entries.** `example.com` matches that name only; `.example.com` matches `example.com` and every subdomain. Lower-case
host names, no scheme, port, path or `*`; at most 500 (the rule group's capacity is fixed at 1000, two target types per
domain). Matching uses the name the client sends, not DNS.

**What the code reaches through NAT** (from `server/src`; Bedrock, SageMaker, AgentCore, Secrets Manager, STS, SQS,
CloudWatch, Step Functions, S3 and DynamoDB use endpoints and need no entry):

| Who                               | Domains                                                                                                          | Needed when                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Cognito sign-in (API)             | `<cognitoDomainPrefix>.auth.<region>.amazoncognito.com`, `cognito-idp.<region>.amazonaws.com`                    | always (token exchange, JWKS)                                                                |
| fal.ai (`saas/vendors/fal.ts`)    | `.fal.run` (queue API), `.fal.media` (result files)                                                              | a fal.ai key is configured                                                                   |
| kie.ai (`saas/vendors/kie.ts`)    | `api.kie.ai`, plus the host of its result links                                                                  | a kie.ai key is configured                                                                   |
| Kling (`saas/vendors/kling.ts`)   | `api-singapore.klingai.com` (or the key's base URL, e.g. `api-beijing.klingai.com`), `.klingai.com` result files | a Kling key is configured                                                                    |
| BytePlus ModelArk (`byteplus.ts`) | `ark.ap-southeast.bytepluses.com` (or the key's base URL), `.bytepluses.com` result files                        | a BytePlus key is configured                                                                 |
| muser (`motion/muser.ts`)         | `github.com`, `release-assets.githubusercontent.com`, `objects.githubusercontent.com`                            | `music.procedural` runs and the binary is not in the image (downloaded from GitHub Releases) |
| Link materials (`webpage.ts`)     | whatever site a user adds as a link                                                                              | users add web pages; with the allowlist on, only listed sites can be fetched                 |

SaaS vendors return the result file as a link on a host of their choosing (`saas/index.ts` downloads any `https` link);
the result hosts above are the ones these vendors use today and may change, and the kie.ai one is not known here. Check
the alert log for blocked hosts after the first job and add them. Hugging Face is not on the list: model weights are
pulled by the SageMaker containers, which do not run in this VPC. Motion fonts download from `raw.githubusercontent.com`
and `github.com` when a scene renders (`motion/render.ts`); rendering runs in the render subnets, which have no NAT route
either way.

Recommended starting value, for every vendor (drop the ones without a key; replace `<prefix>` and `<region>`):

```
-c egressAllowedDomains=<prefix>.auth.<region>.amazoncognito.com,cognito-idp.<region>.amazonaws.com,.fal.run,.fal.media,api.kie.ai,api-singapore.klingai.com,.klingai.com,ark.ap-southeast.bytepluses.com,.bytepluses.com,github.com,release-assets.githubusercontent.com,objects.githubusercontent.com
```

**Cost.** Network Firewall bills per endpoint-hour and per GB processed: in US East (N. Virginia) at the time of writing about
US$0.395 per endpoint-hour (about US$290 a month per AZ, so about US$580 for the default two AZs) plus US$0.065 per GB,
and one NAT gateway's hourly and per-GB charges are waived for each firewall endpoint's matching usage. Alert logs are
billed as CloudWatch Logs ingestion and storage. Check the AWS Network Firewall pricing page for your Region.

**Turning it on / off.** Pass the list (`-c egressAllowedDomains=...` or `KILOFRAME_CDK_EGRESS_ALLOWED_DOMAINS`) and run
`cdk deploy`; to turn it off, deploy without it. Changing the list updates the rule group in place.

## Checks without AWS

```
pnpm --filter @kiloframe/cdk typecheck
pnpm --filter @kiloframe/cdk test       # aws-cdk-lib/assertions
pnpm --filter @kiloframe/cdk synth:ci   # synth with made-up parameters, no credentials needed
```

## Not done yet

- **API Lambda.** Its data is in DynamoDB (shared by every instance). The API image has no ffmpeg: media work (upload ingest, thumbnails, media
  info, posters, frame grabs) runs in the media Lambdas, and the API skips the motion font / muser prefetch.

- **NAT egress allowlist** is off by default (egress through NAT is open) and has not run against a real deployment;
  see [NAT egress allowlist](#nat-egress-allowlist).
- **Renders.** A scene that is not cached renders in the render Lambda (render image, 15 minutes, 4096 MB, 4 GiB
  `/tmp`), or, when its render limit does not fit one invocation (`server/src/motion/runner.ts` `routeRender`), in a
  Fargate task from the same image (2 vCPU, 4 GiB, arm64, up to 4 hours): the state machine's Render Map starts it with
  `ecs:runTask.sync`, the task writes its result to `render/result/`, and the step reads it. Both run in the isolated
  subnets with one security group and a role that reads and writes `render/` only. The task pulls its image and sends
  its logs through the `ecr.api`, `ecr.dkr` and `logs` interface endpoints (layers through the S3 gateway endpoint),
  the cheapest way without a NAT route; the security group reaches those three endpoints' groups on 443 and the S3
  prefix list, nothing else. With any of the three left out of `interfaceEndpoints` there is no task, and a scene over
  the Lambda limit fails with a message saying so. Not tried on AWS yet: the image has not been built or pushed by CI,
  and the endpoints keep their default (full access) policies.
- **Tasks.** The state machine (`server/src/sfn/definition.ts`) runs a task's nodes layer by layer, each node in the step
  Lambda (15 minutes at most). SageMaker async nodes return once submitted and are collected after the SNS notification,
  so the Endpoints' async notification config must point at the `InferenceResultsTopicArn` output; without it the
  scheduled sweep answers a job once its S3 output is there (after 15 minutes, `KILOFRAME_INFERENCE_SWEEP_MINUTES`).
  A human review parks the node for up to 7 days (the execution's limit is 8), an external service and an input waiting
  for another task are polled through Wait states, a quality check re-rolls through a Reroll loop, renders run in a
  Render Map, and the nodes that run ffmpeg go to the media step Lambda (`server/src/sfn/step.ts`).
  `maxConcurrentTasks` holds across instances through a DynamoDB semaphore.
- **ALB listener** is HTTP on port 80, reachable only from the VPC CIDR (CloudFront VPC origin ENIs). Add an HTTPS
  listener when a private certificate is available.
- **Media key layout.** CloudFront forwards `/media/<key>` to S3 as `media/<key>`, so the cloud BlobStore stores each
  BlobStore key under `media/`. Objects under `exports/` expire after a day; per-project exports under
  `media/p/<projectId>/exports/` expire when written with the tag `kiloframe:expire=1d` (S3 lifecycle prefixes cannot match
  the middle of a key).
- **WAF.** `SizeRestrictions_BODY` of the common rule set only counts, so large `/media/*` uploads are not blocked.
- **Cost.** Each interface endpoint (per Availability Zone), NAT gateway, the WAF and (when on) each Network Firewall
  endpoint bill by the hour; trim
  `interfaceEndpoints` for test stacks. `ecr.api` and `ecr.dkr` are there for the Fargate render task only. Fargate
  bills per task second.
