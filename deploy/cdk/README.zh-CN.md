# Kiloframe 云上部署（CDK）

[English](README.md)

用 AWS CDK v2（TypeScript）描述 Kiloframe 的 Serverless 云上部署。本机模式不用这里的任何东西。CI 只做 synth 和单元测试，**部署由你自己执行**（步骤见下）。本目录不写任何具体的账号、区域、域名或证书，全部是参数。

## 创建的资源

- **网络**：VPC，三层子网：公有（只放 NAT）、私有（API、Agent、任务 Lambda、内部 ALB）、隔离（渲染 Lambda，没有 NAT 路由）。S3、DynamoDB 走网关端点；`sagemaker.api`、`sagemaker.runtime`、`bedrock-runtime`、`bedrock-agentcore`、`secretsmanager`、`sqs`、`sts`、`logs`、`monitoring`、`states` 开接口端点（可配置）。
- **数据**：DynamoDB 单表（`PK`/`SK`，索引 `GSI1`–`GSI3`（`GSI<n>PK`/`GSI<n>SK`），TTL 属性 `expiresAt`，按需计费，PITR），资源策略拒绝不经本 VPC DynamoDB 网关端点的数据访问。主桶（项目媒体）、前端桶、SaaS 参考图外发桶。
- **入口**：CloudFront：`/*` 前端桶（OAC）；`/api/*` 经 VPC Origin 到内部 ALB（不缓存，转发全部请求头，含 Cookie 和 Authorization）；`/media/*` 主桶（OAC，要求签名 Cookie，响应头加 `nosniff` 和 `CSP: sandbox`）。WAF WebACL（AWS 托管规则 + 按 IP 限速）。Cognito 用户池和 App Client。
- **计算**：API Lambda（容器镜像，arm64，Lambda Web Adapter），上传入库 Lambda（S3 → EventBridge），通知 Lambda（SNS → SQS，接 SageMaker 异步结果），定时 Lambda（EventBridge Scheduler），渲染 Lambda（隔离子网，只能出站到 S3 前缀列表），Step Functions 骨架。
- **Agent**：设置了 `agentImageUri` 时声明 AgentCore Runtime（aws-cdk-lib 里的 L1 `CfnRuntime`），VPC 网络模式。

Stack：`Kiloframe`（全部资源）和 `KiloframeWaf`（WebACL）。CloudFront 作用域的 WebACL 只能建在 AWS 为 CloudFront 全局资源指定的区域（见 AWS WAF 开发者指南），CDK 会检查。`region` 和 `wafRegion` 相同时 WebACL 放进 `Kiloframe`，不生成 `KiloframeWaf`；给了 `webAclArn` 就不建 WAF。跨区域的值用 `Fn::GetStackOutput` 传，不用自定义资源。

## 参数

用 CDK context（`-c key=value`）或环境变量 `KILOFRAME_CDK_<大写下划线形式>`（如 `mediaPublicKeyPem` → `KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM`）传入。缺少或格式不对时 synth 失败，并一次列出所有问题。完整说明见 [README.md](README.md#parameters)。

必填：`account`、`region`、`wafRegion`（给了 `webAclArn` 时不用）、`apiImageUri`、`mediaPublicKeyPem`、`s3PrefixListId`。
选填：`webAclArn`、`agentImageUri`、`domainName` + `certificateArn`（成对，证书要和 WebACL 在同一区域签发）、`cognitoDomainPrefix`、`cognitoCallbackUrls`、`cognitoLogoutUrls`、`opsRoleArn`、`interfaceEndpoints`（逗号分隔或 `none`）、`availabilityZones`、`maxAzs`、`natGateways`、`wafRateLimit`、`scheduleExpression`、`egressAllowedDomains`。

## 部署步骤（由你执行）

1. **镜像**：API 镜像按 arm64 构建，把 Lambda Web Adapter 装成扩展（`COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:<版本> /lambda-adapter /opt/extensions/lambda-adapter`），服务监听 8080 端口（stack 会设 `KILOFRAME_PORT`）。推到 ECR；有 Agent 镜像的话一起推。
2. **签名密钥对**：`openssl genrsa -out media.key 2048 && openssl rsa -in media.key -pubout -out media.pub`。`media.pub` 的内容就是 `mediaPublicKeyPem`；`media.key` 放进 Secrets Manager 给 API 签 Cookie，不要提交到仓库。
3. **S3 前缀列表 ID**：`aws ec2 describe-managed-prefix-lists --region <region> --filters Name=prefix-list-name,Values=com.amazonaws.<region>.s3 --query 'PrefixLists[0].PrefixListId'`。
4. **证书**（只在用自定义域名时）：在 CloudFront 所需区域的 ACM 申请或导入并完成验证。
5. **Bootstrap** 两个区域各一次：`pnpm --filter @kiloframe/cdk exec cdk bootstrap aws://<account>/<region> aws://<account>/<wafRegion>`。
6. **检查改动**：`pnpm --filter @kiloframe/cdk exec cdk diff -c account=... -c region=... ...`（或设置 `KILOFRAME_CDK_*` 环境变量）。
7. **部署**：`pnpm --filter @kiloframe/cdk exec cdk deploy --all <同样的参数>`。
8. **前端**：`pnpm build`，再 `aws s3 sync web/dist s3://<FrontendBucketName> --delete`。前端桶没有 VPC 条件，可以从本机同步（主桶和表从 VPC 外只接受 `opsRoleArn`）。
9. **DNS**：把 `domainName` 指向输出 `DistributionDomainName`。

删除 stack 时保留表、主桶、前端桶和用户池；表还开了删除保护。

## 不需要 AWS 的检查

```
pnpm --filter @kiloframe/cdk typecheck
pnpm --filter @kiloframe/cdk test       # aws-cdk-lib/assertions
pnpm --filter @kiloframe/cdk synth:ci   # 用假参数 synth，不需要凭证
```

## 还没做的

- **NAT 出站域名白名单**：目前经 NAT 的出站不受限。计划在私有子网和 NAT 之间加 AWS Network Firewall，用 `egressAllowedDomains`（Hugging Face、SaaS 厂商、网页抓取）生成有状态域名列表规则组；需要防火墙子网和按可用区改路由，等能实测时再加。
- **处理函数**：入库、通知、定时、渲染 Lambda 目前是占位代码（`index.ingest`、`index.notify`、`index.tick`、`index.render`）；渲染 Lambda 之后换成带 chrome-headless-shell 和 ffmpeg 的容器镜像。状态机目前是 `Pass → Succeed`。
- **ALB 监听**是 80 端口 HTTP，只允许 VPC 网段访问（CloudFront VPC Origin 的网卡在 VPC 里）。有私有证书后再加 HTTPS 监听。
- **媒体 key 布局**：CloudFront 把 `/media/<key>` 原样转给 S3，对应的对象 key 是 `media/<key>`，所以云上 BlobStore 要把 key 存在 `media/` 下。`exports/` 下的对象 1 天后删除；按项目的导出 `media/p/<projectId>/exports/` 要在写入时打标签 `kiloframe:expire=1d` 才会 1 天删除（S3 生命周期前缀匹配不了 key 中间的部分）。
- **WAF**：通用规则集里的 `SizeRestrictions_BODY` 只计数不拦截，否则大文件经 `/media/*` 上传会被挡。
- **费用**：每个接口端点、NAT 网关和 WAF 都按小时计费，测试用的 stack 可以减少 `interfaceEndpoints`。
