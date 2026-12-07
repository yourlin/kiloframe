# Run modes: local, container, Amazon EC2

[中文](run-modes.zh-CN.md)

All three modes run the same studio (web UI + API). Model inference always runs on Amazon SageMaker asynchronous
endpoints that scale to zero when idle, so the studio itself needs no GPU. By default none of the modes is exposed
to the network: the studio is reachable only from the machine it runs on, or through an IAM-authenticated tunnel.

| Mode      | Command                                                       | Open                                       | Good for                                     |
| --------- | ------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------- |
| Local     | `scripts/quickstart.sh`                                       | http://localhost:8787                      | your own computer, development               |
| Container | `docker compose up --build` or `scripts/container-run.sh`     | http://localhost:8787                      | no local Node.js / Python install            |
| EC2       | deploy `deploy/ec2/kiloframe-ec2.yaml`, then SSM port forward | http://localhost:8787 (through the tunnel) | long-running, one shared instance for a team |

On first use, sign in with `admin` / `password`. You are asked to change the password, then to choose the interface
language; the default project and the sample workflows are created in that language (you can switch it later at the
top right).

> Sample code, not for production use. Each mode creates billable AWS resources once you deploy models.

## Local

```bash
scripts/quickstart.sh            # check prerequisites → install → build → start on http://localhost:8787
scripts/quickstart.sh --dev      # development mode: Vite on http://localhost:5173 (hot reload) + API on 127.0.0.1:8787
scripts/quickstart.sh --check    # only check prerequisites
```

Requirements: Node.js 24+ (26 recommended), pnpm 10 (`npm install -g pnpm@10.30.3`; Node.js 25+ no longer ships corepack) and Python 3.10+ (used by the deployment
scripts; a private virtual environment with boto3 is created on first deployment). ffmpeg is optional (demo-mode
placeholder videos, trimming, composing). Set `KILOFRAME_PORT` to use another port; this also works in development
mode, where the Vite dev server proxies `/api` to that port.

Without AWS credentials the studio starts in demo mode. With credentials (`aws configure`, AWS IAM Identity Center
or environment variables), prepare the base resources in _Settings → AWS & resources_ and deploy models in
_Settings → Model deployments_.

The server binds `127.0.0.1` by default (`KILOFRAME_HOST`). Do not set `KILOFRAME_HOST` to a non-loopback address:
that exposes the studio, and the AWS credentials it uses, to the network. Requests must carry a `Host` header for
that loopback address; `KILOFRAME_ALLOWED_HOSTS` (comma-separated `host:port` values) adds more accepted values, for
example a different published port. To use the studio from another machine, open an SSH tunnel instead of widening
the bind address:

```bash
ssh -L 8787:127.0.0.1:8787 <host>
```

## Container

```bash
docker compose up --build        # or scripts/container-run.sh (docker or podman)
```

- The port is published on the host's `127.0.0.1:8787` only (`KILOFRAME_PORT` changes the host port). Do not change
  it to `8787:8787`: that listens on every interface. Inside the container the server binds `0.0.0.0`
  (`KILOFRAME_HOST` in the image) so the port mapping can reach it. `compose.yaml` and `scripts/container-run.sh`
  set `KILOFRAME_ALLOWED_HOSTS` to `localhost:<port>,127.0.0.1:<port>` for the published port.
- AWS credentials: `~/.aws` is mounted read-only, or pass `AWS_PROFILE`, `AWS_REGION` (and, with
  `scripts/container-run.sh`, `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_SESSION_TOKEN`) as environment
  variables. No credentials are baked into the image. `HF_TOKEN` is passed through for gated Hugging Face
  repositories.
- Data (SQLite database, generated media) lives in the `kiloframe-data` volume. The container runs as the
  unprivileged `node` user.
- Your own model configuration: with compose, uncomment the `config/models.local.yaml` volume line in `compose.yaml`;
  `scripts/container-run.sh` mounts the file automatically when it exists. Set `CONTAINER_ENGINE` to choose between
  docker and podman.

## Amazon EC2 (AWS CloudFormation)

```bash
aws cloudformation deploy --stack-name kiloframe \
  --template-file deploy/ec2/kiloframe-ec2.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides VpcId=vpc-xxxx SubnetId=subnet-xxxx
# When the stack is complete, run the AccessCommand output on your machine, then open http://localhost:8787
aws cloudformation describe-stacks --stack-name kiloframe --query "Stacks[0].Outputs"
```

The instance installs Node.js and the studio from `SourceRepoUrl` / `SourceRef`, builds it and runs it as a systemd
service under a dedicated `kiloframe` user. After the install, the instance waits up to 20 minutes for the studio to
answer on `127.0.0.1:8787`, then signals CloudFormation (the stack's own timeout is 30 minutes); if the studio never
becomes healthy, or the install fails, the stack fails. The `AccessCommand` output is an SSM Session Manager port
forward:

```bash
aws ssm start-session --region <region> --target <instance-id> \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters '{"host":["127.0.0.1"],"portNumber":["8787"],"localPortNumber":["8787"]}'
```

| Parameter           | Default                                                                     | Notes                                                                                           |
| ------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `VpcId`, `SubnetId` | —                                                                           | the subnet needs outbound internet access; a private subnet behind a NAT gateway is recommended |
| `AssociatePublicIp` | `false`                                                                     | turn on only in a public subnet without NAT; nothing can connect in either way                  |
| `InstanceType`      | `t3.large`                                                                  | t3.medium / large / xlarge, m6i.large / xlarge, m7i.large / xlarge                              |
| `VolumeSize`        | `60` (GiB)                                                                  | 30–1000; code, SQLite database and downloaded media                                             |
| `LatestAmiId`       | latest Amazon Linux 2023 (SSM public parameter)                             |                                                                                                 |
| `SourceRepoUrl`     | `https://github.com/aws-samples/sample-kiloframe-genai-creative-studio.git` | https only                                                                                      |
| `SourceRef`         | `main`                                                                      | branch, tag or commit                                                                           |

Security design:

- **No inbound ports.** The security group has no inbound rules and allows outbound TCP 443 and 80 only. Access is
  through SSM Session Manager port forwarding (AWS CLI and the Session Manager plugin on your machine), so IAM
  decides who can connect. On the instance the studio still listens on `127.0.0.1` only.
- **Scoped instance role.** Create / update / delete actions are limited to the studio's own resources: SageMaker
  models, endpoint configurations and endpoints, CodeBuild projects, ECR repositories, SNS topics, SQS queues,
  CloudWatch alarms named `kiloframe-*` and the log groups of those endpoints and builds, the S3 bucket `sagemaker-<region>-<account>`, and SSM
  parameters under `/kiloframe/`. List / describe calls, metric reads, Service Quotas reads and all Application Auto
  Scaling actions — including the writes (`RegisterScalableTarget` / `DeregisterScalableTarget`,
  `PutScalingPolicy` / `DeleteScalingPolicy`, `PutScheduledAction` / `DeleteScheduledAction`) — use `Resource: '*'`,
  because those actions do not support resource-level permissions for SageMaker variants. The role also carries
  `AmazonSSMManagedInstanceCore` for Session Manager.
- **Names and region.** Because the role is scoped to `kiloframe-*` names (endpoints, alarms, log groups) and the
  roles it creates may pull AWS Deep Learning Containers only from account `763104351884`, EC2 mode needs the default
  endpoint names and a region whose DLC registry is that account (most commercial regions; the exceptions are listed
  in `DLC_ACCOUNTS` in `sagemaker/common/deploy_common.py`).
- **Permissions boundary.** The studio creates service roles for SageMaker, CodeBuild and weight staging. The
  instance may only create roles named `Kiloframe*` that carry the template's `CreatedRolesBoundary` boundary, may
  pass them only to `sagemaker.amazonaws.com` and `codebuild.amazonaws.com`, and is explicitly denied
  `iam:DeleteRolePermissionsBoundary` and `iam:AttachRolePolicy`. Even if a created role's inline policy is broad,
  its effective permissions never exceed the boundary.
- IMDSv2 is required, the root volume is encrypted, and Node.js is downloaded from nodejs.org and verified against
  its published SHA-256.

Deleting the stack does not delete what the studio created: SageMaker endpoints (and their configurations, models,
scaling policies and alarms), the IAM roles it created (`Kiloframe*`, e.g. `KiloframeSageMakerRole`,
`KiloframeCodeBuildRole`, `KiloframeWeightsStagingRole`), the SNS topics and SQS queue, the SSM parameter
`/kiloframe/hf-token`, CloudWatch log groups, CodeBuild projects, ECR repositories and images, and the S3 data.
Delete the endpoints in _Settings → Model deployments_ (or with `sagemaker/cleanup.py`) first. Stack deletion fails
while studio-created roles still reference the stack's `CreatedRolesBoundary` policy, so delete those `Kiloframe*`
roles before deleting the stack, then remove the other resources if you no longer need them.

## Model configuration

The built-in catalogue only contains models whose licences allow them to ship with this sample — see
[models.md](models.md). Other models go into `config/models.local.yaml` (ignored by git); the format is documented
in [`config/models.example.yaml`](../config/models.example.yaml): capability combinations (`profiles`), deployable
model versions (`variants`, including the weight sources in `weights`), image-node model options (`imageModels`)
and prompt guides (`guides`). Check the licence of every model you add.
