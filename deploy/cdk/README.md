# Kiloframe on AWS (CDK)

[中文](README.zh-CN.md)

AWS CDK v2 (TypeScript) app that describes the serverless cloud deployment of Kiloframe. Local mode does not use any of
it. The stacks are synthesized and unit-tested in CI; **deploying is up to you** (steps below). Nothing in this
directory names an account, Region, domain or certificate: every value is a parameter.

## What it creates

| Part    | Resources                                                                                                                                                                                                                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network | VPC with public (NAT only), private (API, agent, task Lambdas, internal ALB) and isolated (render Lambdas, no NAT route) subnets. Gateway endpoints for S3 and DynamoDB; interface endpoints for `sagemaker.api`, `sagemaker.runtime`, `bedrock-runtime`, `bedrock-agentcore`, `secretsmanager`, `sqs`, `sts`, `logs`, `monitoring`, `states` |
| Data    | DynamoDB single table (`PK`/`SK`, `GSI1PK`/`GSI1SK`, TTL `ttl`, on demand, PITR); its resource policy denies data access that does not come through the VPC's DynamoDB gateway endpoint. Main bucket (project media), frontend bucket, outbound bucket for SaaS reference images                                                              |
| Entry   | CloudFront: `/*` frontend bucket (OAC), `/api/*` VPC origin to the internal ALB (no caching, every viewer header incl. Cookie and Authorization), `/media/*` main bucket (OAC, signed cookies, `nosniff` + `CSP: sandbox`). WAF WebACL (AWS managed rules + per-IP rate limit). Cognito user pool and app client                              |
| Compute | API Lambda (container image, arm64, Lambda Web Adapter), upload-ingest Lambda (S3 → EventBridge), notify Lambda (SNS → SQS, for SageMaker async results), scheduled Lambda (EventBridge Scheduler), render Lambda (isolated subnet, egress to the S3 prefix list only), Step Functions skeleton                                               |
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

1. **Images.** Build the API image for arm64 with the Lambda Web Adapter as an extension
   (`COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:<version> /lambda-adapter /opt/extensions/lambda-adapter`), with
   the server listening on port 8080 (`KILOFRAME_PORT`, set by the stack). Push it, and the agent image if any, to ECR.
2. **Signing key pair.** `openssl genrsa -out media.key 2048 && openssl rsa -in media.key -pubout -out media.pub`.
   `media.pub` is `mediaPublicKeyPem`. Keep `media.key` in Secrets Manager for the API (it signs the cookies); never commit it.
3. **S3 prefix list ID.** `aws ec2 describe-managed-prefix-lists --region <region> --filters Name=prefix-list-name,Values=com.amazonaws.<region>.s3 --query 'PrefixLists[0].PrefixListId'`.
4. **Certificate (custom domain only).** Request or import it in ACM in the CloudFront Region, then validate it.
5. **Bootstrap** both Regions once: `pnpm --filter @kiloframe/cdk exec cdk bootstrap aws://<account>/<region> aws://<account>/<wafRegion>`.
6. **Review**: `pnpm --filter @kiloframe/cdk exec cdk diff -c account=... -c region=... ...` (or set the `KILOFRAME_CDK_*` variables).
7. **Deploy**: `pnpm --filter @kiloframe/cdk exec cdk deploy --all <same parameters>`.
8. **Frontend**: `pnpm build`, then `aws s3 sync web/dist s3://<FrontendBucketName> --delete`. The frontend bucket has
   no VPC condition, so this works from your machine. (The main bucket and the table only accept `opsRoleArn` from outside the VPC.)
9. **DNS**: point `domainName` at the `DistributionDomainName` output.

The table, the main and frontend buckets and the user pool are retained when the stack is deleted; the table also has
deletion protection.

## Checks without AWS

```
pnpm --filter @kiloframe/cdk typecheck
pnpm --filter @kiloframe/cdk test       # aws-cdk-lib/assertions
pnpm --filter @kiloframe/cdk synth:ci   # synth with made-up parameters, no credentials needed
```

## Not done yet

- **NAT egress allowlist.** Egress through NAT is open. The plan is an AWS Network Firewall between the private subnets
  and NAT with a stateful domain-list rule group built from `egressAllowedDomains` (Hugging Face, SaaS vendors, web
  fetch); it needs firewall subnets and per-AZ route changes, so it is left out until it can be tested.
- **Handlers.** Ingest, notify, scheduled and render Lambdas run placeholder code (`index.ingest`, `index.notify`,
  `index.tick`, `index.render`); the render Lambda becomes a container image with chrome-headless-shell and ffmpeg.
  The state machine is `Pass → Succeed`.
- **ALB listener** is HTTP on port 80, reachable only from the VPC CIDR (CloudFront VPC origin ENIs). Add an HTTPS
  listener when a private certificate is available.
- **Media key layout.** CloudFront forwards `/media/<key>` to S3 as `media/<key>`, so the cloud BlobStore stores each
  BlobStore key under `media/`. Objects under `exports/` expire after a day; per-project exports under
  `media/p/<projectId>/exports/` expire when written with the tag `kiloframe:expire=1d` (S3 lifecycle prefixes cannot match
  the middle of a key).
- **WAF.** `SizeRestrictions_BODY` of the common rule set only counts, so large `/media/*` uploads are not blocked.
- **Cost.** Each interface endpoint, NAT gateway and the WAF bill by the hour; trim `interfaceEndpoints` for test stacks.
