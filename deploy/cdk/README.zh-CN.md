# Kiloframe 云上部署（CDK）

[English](README.md)

用 AWS CDK v2（TypeScript）描述 Kiloframe 的 Serverless 云上部署。本机模式不用这里的任何东西。CI 只做 synth 和单元测试，**部署由你自己执行**（步骤见下）。本目录不写任何具体的账号、区域、域名或证书，全部是参数。

## 创建的资源

- **网络**：VPC，三层子网：公有（只放 NAT）、私有（API、Agent、任务 Lambda、内部 ALB）、隔离（渲染 Lambda 和 Fargate 渲染任务，没有 NAT 路由）。S3、DynamoDB 走网关端点；`sagemaker.api`、`sagemaker.runtime`、`bedrock-runtime`、`bedrock-agentcore`、`secretsmanager`、`sqs`、`sts`、`logs`、`monitoring`、`states`、`ecr.api`、`ecr.dkr` 开接口端点（可配置）。设了 `egressAllowedDomains` 时，NAT 前面加一层 Network Firewall 域名白名单（默认不建）。
- **数据**：DynamoDB 单表（`PK`/`SK`，索引 `GSI1`–`GSI3`（`GSI<n>PK`/`GSI<n>SK`），TTL 属性 `expiresAt`，按需计费，PITR），资源策略拒绝不经本 VPC DynamoDB 网关端点的数据访问。主桶（项目媒体）、前端桶、SaaS 参考图外发桶。
- **入口**：CloudFront：`/*` 前端桶（OAC）；`/api/*` 经 VPC Origin 到内部 ALB（不缓存，转发全部请求头，含 Cookie 和 Authorization）；`/media/*` 主桶（OAC，要求签名 Cookie，响应头加 `nosniff` 和 `CSP: sandbox`）。WAF WebACL（AWS 托管规则 + 按 IP 限速）。Cognito 用户池和 App Client。
- **计算**：API Lambda（容器镜像，arm64，Lambda Web Adapter），上传入库 Lambda（S3 → EventBridge），通知 Lambda（SNS → SQS，接 SageMaker 异步结果），定时 Lambda（EventBridge Scheduler），渲染 Lambda 和 Fargate 渲染任务（ECS 集群），都用渲染镜像（隔离子网，只能出站到 S3 前缀列表和 ECR / 日志端点，角色只能读写 `render/`），任务状态机（Step Functions）和它的步骤 Lambda。
- **Agent**：设置了 `agentImageUri` 时声明 AgentCore Runtime（aws-cdk-lib 里的 L1 `CfnRuntime`），VPC 网络模式；同时声明 chat worker Lambda（`tasks` 镜像，handler `chat`，15 分钟，私有子网）：API 只把聊天消息入库并异步调用它，一轮 Agent 对话在它里面跑（InvokeAgentRuntime、读写表）。

Stack：`Kiloframe`（全部资源）和 `KiloframeWaf`（WebACL）。CloudFront 作用域的 WebACL 只能建在 AWS 为 CloudFront 全局资源指定的区域（见 AWS WAF 开发者指南），CDK 会检查。`region` 和 `wafRegion` 相同时 WebACL 放进 `Kiloframe`，不生成 `KiloframeWaf`；给了 `webAclArn` 就不建 WAF。跨区域的值用 `Fn::GetStackOutput` 传，不用自定义资源。

## 参数

用 CDK context（`-c key=value`）或环境变量 `KILOFRAME_CDK_<大写下划线形式>`（如 `mediaPublicKeyPem` → `KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM`）传入。缺少或格式不对时 synth 失败，并一次列出所有问题。完整说明见 [README.md](README.md#parameters)。

必填：`account`、`region`、`wafRegion`（给了 `webAclArn` 时不用）、`apiImageUri`、`tasksImageUri`、`mediaImageUri`（媒体 Lambda 镜像，[`media/Dockerfile`](../../media/Dockerfile)）、`renderImageUri`（代码动画渲染镜像，[`render/Dockerfile`](../../render/Dockerfile)，渲染 Lambda 和 Fargate 渲染任务共用）、`mediaPublicKeyPem`、`s3PrefixListId`、`cloudFrontPrefixListId`（部署区域里 AWS 托管前缀列表 `com.amazonaws.global.cloudfront.origin-facing` 的 ID，ALB 安全组靠它放行 CloudFront VPC origin 的流量）、`cognitoDomainPrefix`（Hosted UI 域名前缀，云上登录要用）。
选填：`webAclArn`、`agentImageUri`、`mediaPrivateKeySecretName`（签名私钥的 Secrets Manager 名字，默认 `kiloframe/media/cloudfront-private-key`，由 stack 创建）、`mediaCookieHours`（签名 Cookie 有效小时数，1–24，默认 4）、`domainName` + `certificateArn`（成对，证书要和 WebACL 在同一区域签发）、`cognitoAdminGroup`（管理员组名，默认 `kiloframe-admin`）、`passwordMinLength`（Cognito 密码最短长度，8–128，默认 12，不要求字符类别）、`cognitoCallbackUrls`、`cognitoLogoutUrls`（API 用各自的第一个）、`opsRoleArn`、`interfaceEndpoints`（逗号分隔或 `none`；缺 `ecr.api`、`ecr.dkr`、`logs` 中任何一个就不建 Fargate 渲染任务）、`availabilityZones`、`maxAzs`、`natGateways`、`wafRateLimit`、`scheduleExpression`、`egressAllowedDomains`（逗号分隔的出站域名白名单；设了就会建 Network Firewall，按小时收费，见下文 [NAT 出站域名白名单](#nat-出站域名白名单)；默认空，不建，出站不受限）。

## 部署步骤（由你执行）

所有命令都在仓库根目录、用你自己的凭证执行。`<account>` 和 `<region>` 换成你的，这里不假定任何账号或区域。

1. **ECR 仓库**（一次）：`aws ecr create-repository --repository-name kiloframe-api --image-scanning-configuration scanOnPush=true --region <region>`。
2. **API 镜像**：[`server/lambda/Dockerfile`](../../server/lambda/Dockerfile) 构建 linux/arm64 的 API 镜像：只含 `server/`
   和 `shared/` 及生产依赖，Lambda Web Adapter 装成扩展（固定版本），`KILOFRAME_MODE=cloud`；不含前端、ffmpeg 和 Python。
   在 x86 机器上 buildx 会用 QEMU 模拟 arm64，慢但可用：

   ```
   docker buildx build --platform linux/arm64 --provenance=false -f server/lambda/Dockerfile -t kiloframe-api:<tag> --load .
   ```

   `--provenance=false` 让推上去的是单个镜像清单，Lambda 能直接用。任务 Lambda（状态机的步骤、SageMaker 通知）用同一个
   Dockerfile 的 `tasks` 目标：代码相同，不带 Web Adapter。推到单独的仓库（`kiloframe-tasks`），作为 `tasksImageUri` 传入：

   ```
   docker buildx build --platform linux/arm64 --provenance=false -f server/lambda/Dockerfile --target tasks -t kiloframe-tasks:<tag> --load .
   ```

3. **推送**：

   ```
   aws ecr get-login-password --region <region> | docker login --username AWS --password-stdin <account>.dkr.ecr.<region>.amazonaws.com
   docker tag kiloframe-api:<tag> <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-api:<tag>
   docker push <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-api:<tag>
   ```

   每次构建用新 tag（或推送后的 `@sha256:` 摘要）作 `apiImageUri`：Lambda 在函数更新时才解析镜像，沿用旧 tag 不会换上新镜像。
   有 Agent 镜像的话同样推。媒体镜像也同样构建和推送（`docker buildx build --platform linux/arm64 --provenance=false -f media/Dockerfile -t kiloframe-media:<tag> --load .`，ECR 仓库 `kiloframe-media`），作 `mediaImageUri`。
   渲染镜像推到 `kiloframe-render`，作 `renderImageUri`（渲染 Lambda 用它的 `render/index.handler`，Fargate 任务用同一镜像，入口改为 `node /var/task/render/fargate.mjs`）：

   ```
   docker buildx build --platform linux/arm64 --provenance=false -f render/Dockerfile -t kiloframe-render:<tag> --load .
   docker tag kiloframe-render:<tag> <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-render:<tag>
   docker push <account>.dkr.ecr.<region>.amazonaws.com/kiloframe-render:<tag>
   ```

4. **签名密钥对**：`openssl genrsa -out media.key 2048 && openssl rsa -in media.key -pubout -out media.pub`。`media.pub` 的内容就是 `mediaPublicKeyPem`。第一次部署后把 `media.key` 写进 stack 建好的 secret（输出 `MediaSigningKeySecretArn`，初始是随机占位值）：`aws secretsmanager put-secret-value --secret-id <arn> --secret-string file://media.key`。API 用它签 Cookie 和上传 URL，不要提交到仓库。
5. **S3 前缀列表 ID**：`aws ec2 describe-managed-prefix-lists --region <region> --filters Name=prefix-list-name,Values=com.amazonaws.<region>.s3 --query 'PrefixLists[0].PrefixListId'`。CloudFront 的那个（`cloudFrontPrefixListId`）用同样的命令，把过滤值换成 `Values=com.amazonaws.global.cloudfront.origin-facing`。
6. **证书**（只在用自定义域名时）：在 CloudFront 所需区域的 ACM 申请或导入并完成验证。
7. **Bootstrap** 两个区域各一次：`pnpm --filter @kiloframe/cdk exec cdk bootstrap aws://<account>/<region> aws://<account>/<wafRegion>`。
8. **检查改动**：`pnpm --filter @kiloframe/cdk exec cdk diff -c account=... -c region=... -c apiImageUri=... ...`（或设置 `KILOFRAME_CDK_*` 环境变量）。
9. **部署**：`pnpm --filter @kiloframe/cdk exec cdk deploy --all <同样的参数>`。
10. **前端**：`pnpm build`，再 `scripts/upload-web.sh <FrontendBucketName>`（末尾加 `--dryrun` 只看不传，或加 `--profile <name>`）。
    `web/dist/assets/*` 带 `Cache-Control: public, max-age=31536000, immutable` 上传，其余文件（`index.html` 最后传）带
    `no-cache`，和本机服务发的响应头一致。旧的带哈希文件留在桶里，已打开的页面还能加载；不再构建出来的其他文件会删掉。
    不用做缓存失效：`/*` 的缓存策略遵守 `no-cache`（`index.html` 最多缓存最小 TTL 一秒）。前端桶没有 VPC 条件，可以从本机上传
    （主桶和表从 VPC 外只接受 `opsRoleArn`）。
11. **DNS**：把 `domainName` 指向输出 `DistributionDomainName`。
12. **第一个管理员**：见下面「登录（Cognito）」。

发布新的 API 版本：用新 tag 重做第 2、3、9 步；发布新的前端：第 10 步。

### 登录（Cognito）

云上没有本地账号，也不建默认的 `admin` / `password`。用户经 Cognito Hosted UI 登录（授权码 + PKCE），API 校验后发 Studio
自己的会话 Cookie（`kf_sid`，HttpOnly、Secure、SameSite=Strict，7 天，存在表里带 TTL），后面的请求和本机一样。

- App Client 是机密客户端：换 token 在 API 里做，部署时由自定义资源把 secret 写进 Secrets Manager（只有 API 角色能读，API 环境变量里只有它的 ARN），
  同时带 PKCE（S256）。授权码被截获也换不了 token。
- ID token 用 jose 校验签名（用户池 JWKS，RS256）、`iss`、`aud`、`exp`、`token_use`=`id` 和本次登录的 `nonce`；`state` 先和
  10 分钟有效的 `__Host-` Cookie 比对。回调和登出地址从配置读，不用请求的 `Host`。
- 首次登录按用户池 + `sub` 建 Studio 用户；每次登录按是否在 `cognitoAdminGroup` 组同步角色（Cognito 里的改动下次登录生效）。
- Studio 里仍可停用、删除用户；密码登录、改密码、建用户、改角色返回 `403 managed_by_cognito`。登出先清 Studio 会话再跳 Cognito `/logout`。
- API 经 NAT 访问 `<prefix>.auth.<region>.amazoncognito.com`（换 token）和 `cognito-idp.<region>.amazonaws.com`（JWKS），请加进 `egressAllowedDomains`。
- 外部 Agent 令牌和 MCP 工具令牌是独立的 Bearer 令牌，不经过 Cognito。

**第一个管理员（部署后由你执行）**：用户池不开放自助注册，先建用户，再加进管理员组。`<UserPoolId>`、`<CognitoAdminGroup>` 是栈输出：

```
aws cognito-idp admin-create-user --region <region> --user-pool-id <UserPoolId> --username <name> \
  --user-attributes Name=email,Value=<email> Name=email_verified,Value=true
aws cognito-idp admin-add-user-to-group --region <region> --user-pool-id <UserPoolId> --username <name> --group-name <CognitoAdminGroup>
```

Cognito 会把临时密码发到邮箱；打开 Studio 点「登录」，在 Hosted UI 设新密码即可。也可以在控制台（Amazon Cognito → 用户池 → 用户 / 组）操作。其他用户同样创建，不加组。

### 请求怎样到达 API

- CloudFront `/api/*` → VPC Origin → 内部 ALB（HTTP 80，空闲超时 120 秒）→ API Lambda（超时 120 秒）→ Lambda Web Adapter →
  `127.0.0.1:8080` 上的 Fastify（`AWS_LWA_PORT`，云上模式服务端读同一个变量）。
- **Host**：`/api/*` 用托管的 `AllViewer` 源请求策略，API 看到的是浏览器请求的 `Host`：有自定义域名时是该域名，没有时是分发的
  `*.cloudfront.net` 域名。stack 把 `KILOFRAME_ALLOWED_HOSTS` 设成这个公网 Host 加 ALB 的 DNS 名（VPC 内的调用方，比如 Agent
  的工具桥）。其他 `Host` 返回 421；改状态的请求 `Origin` 不在其中返回 403。所以用了自定义域名时，API 不接受 `*.cloudfront.net`。
- **健康检查**：`GET /api/health` 不需要登录、不看 `Host`，只返回 `{"ok":true}`；ALB 目标组用它做健康检查，Adapter 也等它就绪后才转发第一个请求（`AWS_LWA_READINESS_CHECK_PATH`）。
- **超时**：ALB 和 Lambda 的 120 秒是给 Agent 同步工具的，它们直接调 ALB。浏览器请求还要经过 CloudFront，`/api/*` 源读取超时是 60 秒。
- **前端路由**：默认行为上的 CloudFront Function 把没有文件扩展名的路径改写成 `/index.html`。`/api/*` 和 `/media/*` 不受影响；没有用分发级的错误响应，否则它们的 404 也会变成前端页面。
- 云上模式 API 不挂载前端和 `/media/*`，也不启动后台工作（任务恢复、部署续跑、空闲缩容、SQS 循环、默认管理员账号）；各自由谁接管见 `server/src/app.ts` 的 `startup`。

### 媒体（`/media/*`）

- **读取**：CloudFront 从主桶的 `media/<key>`（OAC）提供 `/media/<key>`，必须带有效的 CloudFront 签名（受信任密钥组）。API 先自己校验权限，再按前缀下发签名 Cookie（自定义策略，RSA-SHA256，`CloudFront-Hash-Algorithm=SHA256`），每个前缀一组、`Path=/media/<前缀>`：取项目列表时发 `u/<userId>/`，前端打开项目时发 `p/<projectId>/`（`POST /api/media/cookies`），管理员另有 `admin/`。多个项目的 Cookie 同时存在，每个请求只带自己前缀那一组。是会话 Cookie，有效期 `mediaCookieHours`，前端在过期前 10 分钟续期。下载在 URL 上加 `response-content-disposition`，这是 `/media/*` 缓存策略唯一转发的查询参数。
- **上传**：`POST /api/uploads` 登记文件（权限、扩展名白名单、大小上限），返回只对 `/media/<前缀>/uploads/<id>/file.<ext>` 这一个对象有效的签名 URL（固定策略），浏览器 PUT 到这里。OAC 对 PUT 和 GET 一样做 SigV4 签名（S3 源不需要浏览器带 `x-amz-content-sha256`，Lambda URL 源才需要），桶策略允许本分发写入。`/media/*` 上有一个 CloudFront Function：GET、HEAD 放行，PUT 只放行带签名 URL 参数、路径是上传位置的请求；否则读取用的项目 Cookie 覆盖整个项目前缀，持有者能覆盖项目里的文件。其他方法（DELETE、POST 等）一律拒绝。签名 URL 限制不了大小，由入库再检查。
- **入库**：S3 → EventBridge 的 `Object Created`（`media/{p,u}/*/uploads/*/file.*`）触发 Ingest Lambda：没有登记、扩展名不符、超过大小上限、ffprobe 认不出扩展名对应的格式，都删除。素材上传复制成旁边的 `media.<ext>`（Content-Type 按扩展名；MP4 / MOV 用 `+faststart` 只换封装），生成缩略图、读媒体信息、建素材；前端轮询 `GET /api/uploads/status`。封面、海报和 muser 项目由使用它的接口收尾（传 `{ uploadId }`）。
- **媒体操作**：API 镜像没有 ffmpeg，媒体信息、缩略图兜底、视频封面、截帧改为同步调用 MediaOps Lambda（同一个镜像，`KILOFRAME_MEDIA_FUNCTION`）。两个媒体 Lambda 都只能写 `media/` 和 `repo/`，只能删上传目录里的对象。

删除 stack 时保留表、主桶、前端桶和用户池；表还开了删除保护。

## 复用已有的 SageMaker Endpoint

本机 studio 已经部署过的 Endpoint（设置 → 部署页）可以同时给云上 studio 用，模型权重和 GPU 实例不用付两份钱。云上 studio 的任务输入、输出和进度都走自己的主桶；Endpoint 照旧把异步响应写到它自己的 `S3OutputPath`，并通知它自己的 topic。用四个选填参数把两边接起来：

- `sagemakerRoleArns`：Endpoint 模型的执行角色，逗号分隔。它们可以从 VPC 外读写主桶里 `sagemakerPrefixes` 下的对象，主桶其他内容都碰不到。
- `sagemakerPrefixes`：这些任务的顶层前缀，默认 `image,video,music`（studio 设置里各模块的前缀）；不能是 `media`、`render`、`exports`、`spill`。
- `sagemakerOutputBuckets`：Endpoint 的 `S3OutputPath` / `S3FailurePath` 所在桶，逗号分隔；step、media step、API 和定时 Lambda 获得这些桶的 `s3:GetObject`。
- `inferenceTopicArns`：Endpoint 异步通知的 SNS topic，逗号分隔；stack 的通知队列会订阅它们。不是云上 studio 提交的任务找不到 task token，通知直接丢弃。

执行角色在别的账号时，它自己的 IAM 策略也要允许主桶这些前缀的 `s3:GetObject` / `s3:PutObject`；同账号时桶策略就够了。部署完后，在云上 studio 的设置页像本机一样填 Endpoint 名字。定时缩容看的是 Endpoint 的 CloudWatch 积压量，所有调用方的任务都算在内，所以不会把本机正在用的 Endpoint 缩到 0。

## NAT 出站域名白名单

默认不开。`egressAllowedDomains` 为空时 stack 里没有任何 Network Firewall 资源，VPC 和加这个选项之前完全一样（`test/network-off.snapshot.json` 锁定）。设了之后 stack 增加：

- 每个可用区一个 `firewall` 子网（`/28`），里面各放一个 AWS Network Firewall（`<stack>-egress-<n>`）；
- 路由：私有子网 `0.0.0.0/0` → 本可用区的防火墙端点 → 防火墙子网 `0.0.0.0/0` → NAT → 互联网网关。每个公有子网对每个私有子网网段加一条回程路由，指向那个私有子网所在可用区的防火墙端点，保证去程回程经过同一个端点（防火墙有状态）；
- 一个有状态域名列表规则组（`ALLOWLIST`，匹配 TLS SNI 和 HTTP `Host`），严格规则顺序，策略默认动作 `aws:drop_established` + `aws:alert_established`：SNI / `Host` 不在名单里的连接被丢弃，其他经 NAT 出去的协议也被丢弃。告警写到 CloudWatch Logs `/aws/vendedlogs/<stack>-egress/alerts`（保留 30 天）。

不经过防火墙的：S3 和 DynamoDB（网关端点路由比 `0.0.0.0/0` 更具体）、接口端点（VPC 内本地路由）、渲染子网（根本没有默认路由）。其他子网的网段不变，所以开关只会增删资源，并原地改两条私有子网默认路由的目标。

**写法**：`example.com` 只匹配这个名字；`.example.com` 匹配 `example.com` 和它的所有子域名。小写主机名，不带协议、端口、路径或 `*`；最多 500 个（规则组容量固定为 1000，每个域名占两种目标类型）。匹配的是客户端发出的名字，不查 DNS。

**代码经 NAT 访问的域名**（从 `server/src` 查出；Bedrock、SageMaker、AgentCore、Secrets Manager、STS、SQS、CloudWatch、Step Functions、S3、DynamoDB 走端点，不用加）：

| 谁                                 | 域名                                                                                                     | 什么时候需要                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Cognito 登录（API）                | `<cognitoDomainPrefix>.auth.<region>.amazoncognito.com`、`cognito-idp.<region>.amazonaws.com`            | 始终（换 token、JWKS）                                              |
| fal.ai（`saas/vendors/fal.ts`）    | `.fal.run`（队列 API）、`.fal.media`（结果文件）                                                         | 配了 fal.ai key                                                     |
| kie.ai（`saas/vendors/kie.ts`）    | `api.kie.ai`，再加结果链接所在的主机                                                                     | 配了 kie.ai key                                                     |
| Kling（`saas/vendors/kling.ts`）   | `api-singapore.klingai.com`（或 key 的 base URL，如 `api-beijing.klingai.com`）、`.klingai.com` 结果文件 | 配了 Kling key                                                      |
| BytePlus ModelArk（`byteplus.ts`） | `ark.ap-southeast.bytepluses.com`（或 key 的 base URL）、`.bytepluses.com` 结果文件                      | 配了 BytePlus key                                                   |
| muser（`motion/muser.ts`）         | `github.com`、`release-assets.githubusercontent.com`、`objects.githubusercontent.com`                    | 跑 `music.procedural` 且镜像里没有 muser（从 GitHub Releases 下载） |
| 链接素材（`webpage.ts`）           | 用户添加的任意网页                                                                                       | 用户添加网页链接；开了白名单后只能抓名单里的站点                    |

SaaS 厂商把结果文件以链接形式返回，主机由厂商决定（`saas/index.ts` 下载任何 `https` 链接）；上面的结果主机是这些厂商目前用的，可能变化，kie.ai 的结果主机这里不确定。第一次跑任务后看告警日志里被拦的主机，再加进来。Hugging Face 不在名单里：模型权重由 SageMaker 容器拉取，它们不在这个 VPC 里。动画字体在渲染场景时（`motion/render.ts`）从 `raw.githubusercontent.com` 和 `github.com` 下载，但渲染在渲染子网里跑，本来就没有 NAT 路由。

推荐初始值（包含所有厂商；没配 key 的可以去掉；替换 `<prefix>` 和 `<region>`）：

```
-c egressAllowedDomains=<prefix>.auth.<region>.amazoncognito.com,cognito-idp.<region>.amazonaws.com,.fal.run,.fal.media,api.kie.ai,api-singapore.klingai.com,.klingai.com,ark.ap-southeast.bytepluses.com,.bytepluses.com,github.com,release-assets.githubusercontent.com,objects.githubusercontent.com
```

**费用**：Network Firewall 按端点小时和处理流量计费。以美国东部（弗吉尼亚北部）写作时的价格为例，每端点每小时约 0.395 美元（每个可用区每月约 290 美元，默认两个可用区约 580 美元），另加每 GB 0.065 美元；每个防火墙端点的用量可抵免一个 NAT 网关同等的小时费和流量费。告警日志按 CloudWatch Logs 写入和存储计费。具体以你所在区域的 AWS Network Firewall 价格页为准。

**开启 / 关闭**：传入名单（`-c egressAllowedDomains=...` 或 `KILOFRAME_CDK_EGRESS_ALLOWED_DOMAINS`）后 `cdk deploy`；不传再部署一次就关掉。改名单会原地更新规则组。

## 不需要 AWS 的检查

```
pnpm --filter @kiloframe/cdk typecheck
pnpm --filter @kiloframe/cdk test       # aws-cdk-lib/assertions
pnpm --filter @kiloframe/cdk synth:ci   # 用假参数 synth，不需要凭证
```

## 还没做的

- **API Lambda**：数据在 DynamoDB 里，所有实例共享。API 镜像里没有 ffmpeg：上传入库、缩略图、媒体信息、封面、截帧都在媒体 Lambda 里做；云上也不再预取动画字体和 muser。

- **NAT 出站域名白名单**：默认不开（经 NAT 的出站不受限），也还没在真实部署上跑过；见 [NAT 出站域名白名单](#nat-出站域名白名单)。
- **渲染**：没有缓存的场景在渲染 Lambda 里渲染（渲染镜像，15 分钟，4096 MB，`/tmp` 4 GiB）；渲染时限一次调用放不下的（`server/src/motion/runner.ts` 的 `routeRender`），改用同一镜像的 Fargate 任务（2 vCPU、4 GiB、arm64，最长 4 小时）：状态机的 Render Map 用 `ecs:runTask.sync` 启动它，任务把结果写到 `render/result/`，步骤再去读。两者都在隔离子网、用同一个安全组，角色只能读写 `render/`。任务经 `ecr.api`、`ecr.dkr`、`logs` 接口端点拉镜像、发日志（镜像层走 S3 网关端点），这是没有 NAT 路由时成本最低的做法；安全组只放行到这三个端点安全组的 443 和 S3 前缀列表。`interfaceEndpoints` 少了其中任何一个就不建任务，超过 Lambda 时限的场景会报错说明。还没在 AWS 上实测：CI 不构建也不推送镜像，端点仍是默认（完全访问）策略。
- **任务**：状态机（`server/src/sfn/definition.ts`）按拓扑层运行任务的节点，每个节点在步骤 Lambda 里执行（最长 15 分钟）。SageMaker 异步节点提交后就返回，收到 SNS 通知后再取结果，所以 Endpoint 的异步通知要配到输出 `InferenceResultsTopicArn`；没配时，定时任务会在 S3 上有结果后（15 分钟后，`KILOFRAME_INFERENCE_SWEEP_MINUTES`）替它回答。人工审核最长等 7 天（执行上限 8 天），外部服务和等待另一个任务的输入节点用 Wait 状态轮询，质检重抽走 Reroll 循环，渲染走 Render Map，需要 ffmpeg 的节点转给媒体步骤 Lambda（见 `server/src/sfn/step.ts`）。`maxConcurrentTasks` 通过 DynamoDB 信号量跨实例生效。
- **ALB 监听**是 80 端口 HTTP，只允许 VPC 网段访问（CloudFront VPC Origin 的网卡在 VPC 里）。有私有证书后再加 HTTPS 监听。
- **媒体 key 布局**：CloudFront 把 `/media/<key>` 原样转给 S3，对应的对象 key 是 `media/<key>`，所以云上 BlobStore 要把 key 存在 `media/` 下。`exports/` 下的对象 1 天后删除；按项目的导出 `media/p/<projectId>/exports/` 要在写入时打标签 `kiloframe:expire=1d` 才会 1 天删除（S3 生命周期前缀匹配不了 key 中间的部分）。
- **WAF**：通用规则集里的 `SizeRestrictions_BODY` 只计数不拦截，否则大文件经 `/media/*` 上传会被挡。
- **费用**：每个接口端点（按可用区）、NAT 网关、WAF 和（开启时）每个 Network Firewall 端点都按小时计费，测试用的 stack 可以减少 `interfaceEndpoints`。`ecr.api` 和 `ecr.dkr` 只给 Fargate 渲染任务用。Fargate 按任务运行秒数计费。
