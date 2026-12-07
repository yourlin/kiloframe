# 运行方式：本地 / 容器 / Amazon EC2

[English](run-modes.md)

三种方式跑的都是同一个 Studio（Web 界面 + API）。模型推理都在 Amazon SageMaker 异步推理 Endpoint 上执行，空闲时缩到 0；
Studio 本身不需要 GPU。三种方式默认都**不对外暴露**：只能从运行它的机器上访问，或者经过 IAM 认证的隧道访问。

| 方式 | 命令                                                      | 访问地址                        | 适合                   |
| ---- | --------------------------------------------------------- | ------------------------------- | ---------------------- |
| 本地 | `scripts/quickstart.sh`                                   | http://localhost:8787           | 个人电脑上使用、开发   |
| 容器 | `docker compose up --build` 或 `scripts/container-run.sh` | http://localhost:8787           | 不想装 Node / Python   |
| EC2  | 部署 `deploy/ec2/kiloframe-ec2.yaml` 后用 SSM 端口转发    | http://localhost:8787（经隧道） | 长期运行、团队共用一台 |

首次使用时用 `admin` / `password` 登录。系统会先要求你修改密码，再请你选择界面语言；默认项目和示例工作流会按这个语言创建
（之后可以在右上角切换）。

> 样例代码，不适用于生产环境。部署模型后，每种方式都会在你的账号里产生计费的 AWS 资源。

## 本地

```bash
scripts/quickstart.sh            # 检查环境 → 安装依赖 → 构建 → 启动，访问 http://localhost:8787
scripts/quickstart.sh --dev      # 开发模式：Vite http://localhost:5173（热更新）+ API 127.0.0.1:8787
scripts/quickstart.sh --check    # 只检查环境
```

需要 Node.js 24+（推荐 26）、pnpm 10（`npm install -g pnpm@10.30.3`；Node.js 25 起不再自带 corepack）、Python 3.10+（部署脚本使用；第一次部署时会创建一个装好 boto3 的私有虚拟环境）；
ffmpeg 可选（演示模式的占位视频、裁剪、合成）。用 `KILOFRAME_PORT` 可以换端口；开发模式下同样有效，Vite 开发服务器会把 `/api` 代理到这个端口。

没有 AWS 凭证时以演示模式启动。有凭证后（`aws configure`、AWS IAM Identity Center 或环境变量），在「设置 → AWS 与基础资源」准备基础资源，
在「设置 → 模型部署」部署模型。

服务默认监听 `127.0.0.1`（`KILOFRAME_HOST`）。不要把 `KILOFRAME_HOST` 设成非回环地址：那会把 Studio 连同它使用的 AWS 凭证暴露到网络上。
请求的 Host 头必须是这个回环地址；`KILOFRAME_ALLOWED_HOSTS`（逗号分隔的 `主机:端口`）可以追加允许的值，例如换了发布端口时。
要从别的机器访问，请用 SSH 隧道，不要放宽监听地址：

```bash
ssh -L 8787:127.0.0.1:8787 <主机>
```

## 容器

```bash
docker compose up --build        # 或 scripts/container-run.sh（docker / podman 都可以）
```

- 端口只发布到宿主机的 `127.0.0.1:8787`（`KILOFRAME_PORT` 可以改宿主机端口）。不要改成 `8787:8787`，那会监听所有网卡。
  容器内的服务监听 `0.0.0.0`（镜像里设置了 `KILOFRAME_HOST`），这样端口映射才能连到它。`compose.yaml` 和 `scripts/container-run.sh`
  会把 `KILOFRAME_ALLOWED_HOSTS` 设为发布端口对应的 `localhost:<端口>,127.0.0.1:<端口>`。
- AWS 凭证：只读挂载 `~/.aws`，或者通过环境变量传入 `AWS_PROFILE`、`AWS_REGION`（用 `scripts/container-run.sh` 时还可以传
  `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_SESSION_TOKEN`）；镜像里不放任何凭证。`HF_TOKEN` 会传进容器，用于需要授权的 Hugging Face 仓库。
- 数据（SQLite 数据库、作品文件）存在 `kiloframe-data` 卷里。容器以非特权用户 `node` 运行。
- 自己的模型配置：用 compose 时取消 `compose.yaml` 里 `config/models.local.yaml` 那一行挂载的注释；`scripts/container-run.sh`
  在文件存在时会自动挂载。用 `CONTAINER_ENGINE` 可以指定 docker 或 podman。

## Amazon EC2（AWS CloudFormation）

```bash
aws cloudformation deploy --stack-name kiloframe \
  --template-file deploy/ec2/kiloframe-ec2.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides VpcId=vpc-xxxx SubnetId=subnet-xxxx
# 堆栈创建完成后，在本机运行输出里的 AccessCommand，再访问 http://localhost:8787
aws cloudformation describe-stacks --stack-name kiloframe --query "Stacks[0].Outputs"
```

实例会安装 Node.js，从 `SourceRepoUrl` / `SourceRef` 拉取并构建 Studio，以专用用户 `kiloframe` 作为 systemd 服务运行。
安装完成后，实例最多等 20 分钟，直到 Studio 在 `127.0.0.1:8787` 上有响应，再通知 CloudFormation（堆栈自身的超时是 30 分钟）；
如果 Studio 始终没有就绪，或者安装失败，堆栈会失败。输出 `AccessCommand` 是一条 SSM Session Manager 端口转发命令：

```bash
aws ssm start-session --region <区域> --target <实例 ID> \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters '{"host":["127.0.0.1"],"portNumber":["8787"],"localPortNumber":["8787"]}'
```

| 参数                | 默认值                                                                      | 说明                                                               |
| ------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `VpcId`、`SubnetId` | —                                                                           | 子网需要能出站访问互联网；推荐放在带 NAT 网关的私有子网            |
| `AssociatePublicIp` | `false`                                                                     | 只在没有 NAT 的公有子网里打开；无论开关，都没有人能连进来          |
| `InstanceType`      | `t3.large`                                                                  | t3.medium / large / xlarge、m6i.large / xlarge、m7i.large / xlarge |
| `VolumeSize`        | `60`（GiB）                                                                 | 30–1000；存放代码、SQLite 数据库和下载的作品                       |
| `LatestAmiId`       | 最新的 Amazon Linux 2023（SSM 公共参数）                                    |                                                                    |
| `SourceRepoUrl`     | `https://github.com/aws-samples/sample-kiloframe-genai-creative-studio.git` | 只接受 https                                                       |
| `SourceRef`         | `main`                                                                      | 分支、标签或 commit                                                |

安全设计：

- **没有入站端口**：安全组没有任何入站规则，只允许出站 TCP 443 / 80。访问只通过 SSM Session Manager 端口转发
  （本机需要 AWS CLI 和 Session Manager 插件），由 IAM 控制谁能连。实例上的服务仍只监听 `127.0.0.1`。
- **实例角色按资源收窄**：创建 / 修改 / 删除类操作只能作用于 Studio 自己的资源：名字为 `kiloframe-*` 的 SageMaker 模型、
  Endpoint 配置和 Endpoint、CodeBuild 项目、ECR 仓库、SNS 主题、SQS 队列、CloudWatch 告警，以及这些 Endpoint 和构建的日志组；
  S3 桶 `sagemaker-<区域>-<账号>`；`/kiloframe/` 下的 SSM 参数。列表 / 描述类调用、指标读取、Service Quotas 的读取，以及
  Application Auto Scaling 的全部操作——包括写操作（`RegisterScalableTarget` / `DeregisterScalableTarget`、`PutScalingPolicy` /
  `DeleteScalingPolicy`、`PutScheduledAction` / `DeleteScheduledAction`）——都是 `Resource: '*'`，因为这些操作不支持对 SageMaker
  变体做资源级权限控制。角色另外带有 Session Manager 需要的 `AmazonSSMManagedInstanceCore`。
- **名称和区域**：实例角色只能操作名字为 `kiloframe-*` 的资源（Endpoint、告警、日志组），它创建的角色也只能从账号 `763104351884`
  拉取 AWS Deep Learning Containers，所以 EC2 方式需要使用默认的 Endpoint 名称，并且所在区域的 DLC 镜像仓库属于这个账号
  （大多数商业区域都是；例外见 `sagemaker/common/deploy_common.py` 里的 `DLC_ACCOUNTS`）。
- **权限边界**：Studio 需要为 SageMaker、CodeBuild 和权重缓存创建服务角色。实例只能创建名字以 `Kiloframe` 开头、并带上模板里
  `CreatedRolesBoundary` 权限边界的角色，只能把它们传给 `sagemaker.amazonaws.com` 和 `codebuild.amazonaws.com`，并且明确禁止
  `iam:DeleteRolePermissionsBoundary` 和 `iam:AttachRolePolicy`。所以就算某个角色的内联策略写宽了，实际权限也不会超过边界。
- 强制 IMDSv2，根卷加密；Node.js 从 nodejs.org 下载，并按官方公布的 SHA-256 校验。

删除堆栈不会删除 Studio 创建的资源：SageMaker Endpoint（及其配置、模型、扩缩策略和告警）、Studio 创建的 IAM 角色（`Kiloframe*`，
如 `KiloframeSageMakerRole`、`KiloframeCodeBuildRole`、`KiloframeWeightsStagingRole`）、SNS 主题和 SQS 队列、SSM 参数 `/kiloframe/hf-token`、
CloudWatch 日志组、CodeBuild 项目、ECR 仓库和镜像，以及 S3 数据。请先在「设置 → 模型部署」里（或用 `sagemaker/cleanup.py`）删除 Endpoint。
只要 Studio 创建的角色还引用着堆栈的 `CreatedRolesBoundary` 策略，删除堆栈就会失败，所以要先删掉这些 `Kiloframe*` 角色再删堆栈；
其他资源不再需要时再清理。

## 模型配置

内置模型目录只包含许可证允许随样例发布的模型，见 [models.zh-CN.md](models.zh-CN.md)。其他模型写在 `config/models.local.yaml`
（不会提交到 git），格式见 [`config/models.example.yaml`](../config/models.example.yaml)：能力组合（`profiles`）、模型的部署版本
（`variants`，含权重来源 `weights`）、图像节点的模型选项（`imageModels`）和提示词指南（`guides`）。使用前请自行确认所加模型的许可证。
