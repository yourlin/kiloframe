import { ArnFormat, Aws, Duration, RemovalPolicy, Size, Stack } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as elbv2Targets from 'aws-cdk-lib/aws-elasticloadbalancingv2-targets';
import * as events from 'aws-cdk-lib/aws-events';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as eventTargets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEvents from 'aws-cdk-lib/aws-lambda-event-sources';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as schedulerTargets from 'aws-cdk-lib/aws-scheduler-targets';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import { Construct } from 'constructs';
import { FARGATE_RENDER_ENDPOINTS, type KiloframeConfig } from './config.ts';
import type { Data } from './data.ts';
import type { Network } from './network.ts';
// The state machine is the server's own definition (dependency-free), so the server tests run the same one
import { EXECUTION_TIMEOUT_SECONDS, RENDER_TIMEOUT_SECONDS, workflowDefinition } from '../../../server/src/sfn/definition.ts';

/** Port the Fastify server listens on inside the API image (AWS_LWA_PORT: the adapter and the server both read it). */
export const API_PORT = 8080;
/** Unauthenticated liveness route of the API (server/src/app.ts HEALTH_PATH): ALB health check and adapter readiness check */
export const API_HEALTH_PATH = '/api/health';
/**
 * Longest API request: ALB idle timeout and API Lambda timeout. The agent's synchronous tools call the API through the
 * internal ALB and can take up to two minutes.
 */
export const API_TIMEOUT = Duration.seconds(120);

/** <account>.dkr.ecr.<region>.amazonaws.com[.cn]/<repo>(:<tag>|@<digest>) */
export function parseEcrImageUri(uri: string): { account: string; region: string; repository: string; tagOrDigest: string } {
  const m = /^(\d{12})\.dkr\.ecr\.([a-z0-9-]+)\.amazonaws\.com(?:\.cn)?\/([a-z0-9._/-]+)(?::([\w.-]+)|@(sha256:[0-9a-f]{64}))$/.exec(uri);
  if (!m) throw new Error(`not an ECR image URI with a tag or digest: ${uri}`);
  return { account: m[1], region: m[2], repository: m[3], tagOrDigest: m[4] ?? m[5] };
}

/** The ECR repository of an image URI, and the image's tag or digest */
function ecrImage(scope: Construct, id: string, uri: string): { repo: ecr.IRepository; tagOrDigest: string } {
  const p = parseEcrImageUri(uri);
  const repo = ecr.Repository.fromRepositoryAttributes(scope, id, {
    repositoryName: p.repository,
    repositoryArn: `arn:${Aws.PARTITION}:ecr:${p.region}:${p.account}:repository/${p.repository}`,
  });
  return { repo, tagOrDigest: p.tagOrDigest };
}

/** Code from an ECR image; `cmd` overrides the image's CMD (the handler, for Lambda base images) */
function ecrCode(scope: Construct, id: string, uri: string, cmd?: string[]): lambda.Code {
  const { repo, tagOrDigest } = ecrImage(scope, id, uri);
  return lambda.Code.fromEcrImage(repo, { tagOrDigest, cmd });
}

/** Entries of the render image (render/Dockerfile): the Lambda handler (its CMD) and the Fargate task's entry point */
export const RENDER_HANDLER = 'render/index.handler';
export const RENDER_FARGATE_ENTRY = ['node', '/var/task/render/fargate.mjs'];
/** Container name in the render task definition (server/src/motion/runner.ts KILOFRAME_RENDER_CONTAINER default) */
export const RENDER_CONTAINER = 'render';
/** S3 keys the render Lambda and task may read and write (server/src/motion/runner-cloud.ts) */
export const RENDER_KEYS = 'render/*';

/** Handlers of the media image (media/Dockerfile, server/lambda/media.mjs) */
export const MEDIA_HANDLERS = { ingest: 'server/lambda/media.ingest', ops: 'server/lambda/media.ops', step: 'server/lambda/media.step' };
/** S3 keys a browser PUTs a direct upload to (server/src/uploads.ts): the only keys the ingest rule fires on */
export const UPLOAD_KEY_PATTERNS = ['media/p/*/uploads/*/file.*', 'media/u/*/uploads/*/file.*'];

/** Handlers of the `tasks` image (KILOFRAME_HANDLER, server/src/lambda/tasks.ts) */
export type TasksHandler = 'step' | 'notify' | 'scheduled' | 'chat';

/** Longest step Lambda run (Lambda's limit): a node that runs longer inside the step fails (see the PR / README) */
export const STEP_TIMEOUT = Duration.minutes(15);

/**
 * Lambdas (all arm64, all inside the VPC, none with a Function URL), the internal ALB in front of the API Lambda,
 * the task state machine with its step Lambda, the SNS/SQS path of SageMaker async results, and the scheduled Lambda.
 */
export class Compute extends Construct {
  readonly api: lambda.Function;
  readonly ingest: lambda.Function;
  readonly mediaOps: lambda.Function;
  /** PEM private key of the /media/* signing key pair (the operator puts it in; see README) */
  readonly mediaSigningKey: secretsmanager.Secret;
  readonly notify: lambda.Function;
  readonly step: lambda.Function;
  /** The steps of nodes that run ffmpeg (server/src/sfn/step.ts MEDIA_NODES): the step handler in the media image */
  readonly mediaStep: lambda.Function;
  readonly scheduled: lambda.Function;
  readonly render: lambda.Function;
  /** Fargate renders of scenes over the Lambda limit; absent when an endpoint it needs is not configured */
  readonly renderFargate?: { cluster: ecs.Cluster; taskDefinition: ecs.FargateTaskDefinition };
  readonly alb: elbv2.ApplicationLoadBalancer;
  readonly stateMachine: sfn.StateMachine;
  readonly inferenceTopic: sns.Topic;
  /** A Lambda from the `tasks` image running one handler (server/src/lambda/tasks.ts), in the private subnets */
  readonly tasksFunction: (
    id: string,
    handler: TasksHandler,
    o: { timeout: Duration; memorySize: number; functionName?: string },
  ) => lambda.Function;

  constructor(scope: Construct, id: string, cfg: KiloframeConfig, network: Network, data: Data) {
    super(scope, id);
    const vpc = network.vpc;

    const appSg = new ec2.SecurityGroup(this, 'AppSg', { vpc, description: 'Kiloframe API and task Lambdas' });
    // Fargate renders need the image pull and log endpoints; their absence (a trimmed test stack) leaves Lambda only
    const fargateEndpoints = FARGATE_RENDER_ENDPOINTS.map((name) => network.interfaceEndpoints[name]);
    const withFargate = fargateEndpoints.every(Boolean);
    const renderSg = new ec2.SecurityGroup(this, 'RenderSg', {
      vpc,
      // Unchanged since the Lambda-only days on purpose: a new description replaces the group. With Fargate the
      // egress below also reaches the ECR and logs endpoints.
      description: 'Kiloframe render Lambdas: HTTPS to S3 only',
      allowAllOutbound: false,
    });
    // Inline on purpose: addEgressRule puts a prefix-list rule in a separate resource and drops the inline rules,
    // and a security group created without inline egress gets EC2's default allow-all egress.
    (renderSg.node.defaultChild as ec2.CfnSecurityGroup).securityGroupEgress = [
      { ipProtocol: 'tcp', fromPort: 443, toPort: 443, destinationPrefixListId: cfg.s3PrefixListId, description: 'S3 gateway endpoint' },
      // The Fargate task's ENI pulls the image (ECR API + registry; layers come from S3) and ships its logs
      ...(withFargate
        ? FARGATE_RENDER_ENDPOINTS.map((name, i) => ({
            ipProtocol: 'tcp',
            fromPort: 443,
            toPort: 443,
            destinationSecurityGroupId: fargateEndpoints[i]!.connections.securityGroups[0].securityGroupId,
            description: `${name} interface endpoint`,
          }))
        : []),
    ];

    const env = { KILOFRAME_MODE: 'cloud', KILOFRAME_TABLE: data.table.tableName, KILOFRAME_BUCKET: data.mainBucket.bucketName };
    const inVpc = { vpc, vpcSubnets: network.privateSubnets, securityGroups: [appSg] };

    // ---- Tasks: one Step Functions execution per run, the nodes layer by layer, each node in the step Lambda
    // (server/src/sfn). The task Lambdas run the API's code from the `tasks` image target (no Web Adapter).
    const tasksFn = (id: string, handler: TasksHandler, o: { timeout: Duration; memorySize: number; functionName?: string }) =>
      new lambda.Function(this, id, {
        ...inVpc,
        architecture: lambda.Architecture.ARM_64,
        runtime: lambda.Runtime.FROM_IMAGE,
        handler: lambda.Handler.FROM_IMAGE,
        code: ecrCode(this, `${id}Repo`, cfg.tasksImageUri),
        ...o,
        environment: { ...env, KILOFRAME_HANDLER: handler, KILOFRAME_DATA_DIR: '/tmp/kiloframe' },
      });
    // ---- Code animation render (render/Dockerfile): isolated subnet, egress to S3 (and the Fargate endpoints) only,
    // a role that reads and writes render/ and nothing else
    const renderImage = ecrImage(this, 'RenderRepo', cfg.renderImageUri);
    const renderObjects = new iam.PolicyStatement({
      actions: ['s3:GetObject', 's3:PutObject'],
      resources: [data.mainBucket.arnForObjects(RENDER_KEYS)],
    });
    this.render = new lambda.DockerImageFunction(this, 'Render', {
      vpc,
      vpcSubnets: network.isolatedSubnets,
      securityGroups: [renderSg],
      architecture: lambda.Architecture.ARM_64,
      code: lambda.DockerImageCode.fromEcr(renderImage.repo, { tagOrDigest: renderImage.tagOrDigest, cmd: [RENDER_HANDLER] }),
      // Lambda's limit (runner.ts LAMBDA_MAX_MS); a scene whose render limit does not fit goes to Fargate
      timeout: Duration.seconds(RENDER_TIMEOUT_SECONDS),
      // Chrome (one tab: the step sizes the worker's tabs by its own CPUs), its GPU process and ffmpeg: about 2 vCPUs
      memorySize: 4096,
      // The unpacked project (fonts, 3D assets), the browser profile and the encoded video under /tmp
      ephemeralStorageSize: Size.gibibytes(4),
      environment: env,
    });
    this.render.addToRolePolicy(renderObjects);

    if (withFargate) {
      // ---- Fargate render: the same image for scenes over the Lambda limit, in the same subnets and security group
      const cluster = new ecs.Cluster(this, 'RenderCluster', { vpc });
      const taskDefinition = new ecs.FargateTaskDefinition(this, 'RenderTask', {
        family: `${Stack.of(this).stackName}-render`,
        runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.ARM64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX },
        cpu: 2048,
        memoryLimitMiB: 4096, // the task's ephemeral storage stays at Fargate's free 20 GiB
      });
      taskDefinition.addContainer(RENDER_CONTAINER, {
        containerName: RENDER_CONTAINER,
        // Grants the execution role the pull (ecr:GetAuthorizationToken and this repository's layers)
        image: ecs.ContainerImage.fromEcrRepository(renderImage.repo, renderImage.tagOrDigest),
        // The Lambda base image's entry point runs the Lambda runtime client; the task runs one render and exits
        entryPoint: RENDER_FARGATE_ENTRY,
        environment: env, // RENDER_EVENT comes as a container override (server/src/sfn/definition.ts RenderFargate)
        logging: ecs.LogDrivers.awsLogs({
          streamPrefix: 'render',
          logGroup: new logs.LogGroup(this, 'RenderTaskLogs', {
            retention: logs.RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.DESTROY,
          }),
        }),
      });
      taskDefinition.addToTaskRolePolicy(renderObjects);
      this.renderFargate = { cluster, taskDefinition };
    }
    this.tasksFunction = tasksFn;
    this.step = tasksFn('Step', 'step', { timeout: STEP_TIMEOUT, memorySize: 2048 });
    // A fixed name, so the step's SendTaskSuccess grant names the machine without a reference back to it (the
    // machine's definition already refers to the step: a Ref the other way would be a cycle)
    const workflowName = `${Stack.of(this).stackName}-workflow`;
    const workflowArn = Stack.of(this).formatArn({
      service: 'states',
      resource: 'stateMachine',
      resourceName: workflowName,
      arnFormat: ArnFormat.COLON_RESOURCE_NAME,
    });
    const renderSubnets = vpc.selectSubnets(network.isolatedSubnets).subnetIds;
    const fargate = this.renderFargate && {
      cluster: this.renderFargate.cluster.clusterArn,
      taskDefinition: this.renderFargate.taskDefinition.taskDefinitionArn,
      subnets: renderSubnets,
      securityGroups: [renderSg.securityGroupId],
      container: RENDER_CONTAINER,
    };
    this.stateMachine = new sfn.StateMachine(this, 'Workflow', {
      stateMachineName: workflowName,
      definitionBody: sfn.DefinitionBody.fromString(
        JSON.stringify(
          workflowDefinition({
            stepFunctionArn: this.step.functionArn,
            renderFunctionArn: this.render.functionArn,
            renderFargate: fargate,
          }),
        ),
      ),
      // The longest human review (7 days) and a day for the rest of the task
      timeout: Duration.seconds(EXECUTION_TIMEOUT_SECONDS),
    });
    this.step.grantInvoke(this.stateMachine);
    this.render.grantInvoke(this.stateMachine);
    if (this.renderFargate) {
      // ecs:runTask.sync (DefinitionBody.fromString adds no grants): start this family's tasks on this cluster, watch
      // and stop them, pass the task's two roles, and the managed rule Step Functions follows the task with
      const { cluster, taskDefinition } = this.renderFargate;
      const stack = Stack.of(this);
      this.stateMachine.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['ecs:RunTask'],
          resources: [stack.formatArn({ service: 'ecs', resource: 'task-definition', resourceName: `${taskDefinition.family}:*` })],
          conditions: { ArnEquals: { 'ecs:cluster': cluster.clusterArn } },
        }),
      );
      this.stateMachine.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['ecs:DescribeTasks', 'ecs:StopTask'],
          resources: [stack.formatArn({ service: 'ecs', resource: 'task', resourceName: `${cluster.clusterName}/*` })],
        }),
      );
      this.stateMachine.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['iam:PassRole'],
          resources: [taskDefinition.taskRole.roleArn, taskDefinition.obtainExecutionRole().roleArn],
          conditions: { StringEquals: { 'iam:PassedToService': 'ecs-tasks.amazonaws.com' } },
        }),
      );
      this.stateMachine.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['events:PutTargets', 'events:PutRule', 'events:DescribeRule'],
          resources: [stack.formatArn({ service: 'events', resource: 'rule', resourceName: 'StepFunctionsGetEventsForECSTaskRule' })],
        }),
      );
    }

    // Media step: the step handler in the media image (ffmpeg); the step Lambda forwards those nodes to it
    this.mediaStep = new lambda.Function(this, 'MediaStep', {
      ...inVpc,
      architecture: lambda.Architecture.ARM_64,
      runtime: lambda.Runtime.FROM_IMAGE,
      handler: lambda.Handler.FROM_IMAGE,
      code: ecrCode(this, 'MediaRepoStep', cfg.mediaImageUri, [MEDIA_HANDLERS.step]),
      memorySize: 3008,
      ephemeralStorageSize: Size.gibibytes(4), // a film's clips and the composed output
      timeout: STEP_TIMEOUT,
      environment: { ...env, KILOFRAME_DATA_DIR: '/tmp/kiloframe', KILOFRAME_BLOB_CACHE_MB: '2048' },
    });
    // What every task step may do, on both step functions
    // SageMaker async inference of the generation nodes (resources.ts / providers/sagemaker.ts): submit, the endpoint's
    // state, scale-from-zero, and the read-only checks behind the capacity / quota messages
    const endpoints = Stack.of(this).formatArn({ service: 'sagemaker', resource: 'endpoint', resourceName: '*' });
    // Endpoints made outside the stack keep their S3OutputPath / S3FailurePath in their own bucket: the result is read
    // there (and copied into media/, task-outputs.ts importObject), the sweep looks for it there
    const grantSageMakerOutputs = (fn: lambda.IFunction) => {
      if (!cfg.sagemakerOutputBuckets.length) return;
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['s3:GetObject'],
          resources: cfg.sagemakerOutputBuckets.map((b) => `arn:${Stack.of(this).partition}:s3:::${b}/*`),
        }),
      );
      // Without ListBucket S3 answers 403 instead of 404 for an output that is not there yet, and the sweep's
      // HeadObject fails ("UnknownError") instead of seeing "still running"; limited to the Endpoints' prefixes
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['s3:ListBucket'],
          resources: cfg.sagemakerOutputBuckets.map((b) => `arn:${Stack.of(this).partition}:s3:::${b}`),
          conditions: { StringLike: { 's3:prefix': cfg.sagemakerPrefixes.map((p) => `${p}/*`) } },
        }),
      );
    };
    for (const fn of [this.step, this.mediaStep]) {
      // Answer this one machine's tokens, and start queued tasks into a freed slot (sfn/runner.ts pump)
      fn.addToRolePolicy(
        new iam.PolicyStatement({ actions: ['states:SendTaskSuccess', 'states:SendTaskFailure'], resources: [workflowArn] }),
      );
      fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['states:StartExecution'], resources: [workflowArn] }));
      fn.addEnvironment('KILOFRAME_STATE_MACHINE', workflowArn);
      // Scene renders: the project goes to render/in/, the video comes from render/cache/ (motion/runner-cloud.ts)
      fn.addEnvironment('KILOFRAME_RENDER_FUNCTION', this.render.functionName);
      fn.addEnvironment('KILOFRAME_RENDER_BUCKET', data.mainBucket.bucketName);
      // A long scene may go to Fargate (runner.ts cloudRenderConfig); the state machine starts the task, not the step
      if (fargate) {
        fn.addEnvironment('KILOFRAME_RENDER_CLUSTER', fargate.cluster);
        fn.addEnvironment('KILOFRAME_RENDER_TASK_DEFINITION', fargate.taskDefinition);
        fn.addEnvironment('KILOFRAME_RENDER_SUBNETS', fargate.subnets.join(','));
        fn.addEnvironment('KILOFRAME_RENDER_SECURITY_GROUPS', fargate.securityGroups.join(','));
        fn.addEnvironment('KILOFRAME_RENDER_CONTAINER', fargate.container);
      }
      data.table.grantReadWriteData(fn);
      data.mainBucket.grantReadWrite(fn);
      grantSageMakerOutputs(fn);
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ['sagemaker:InvokeEndpointAsync', 'sagemaker:DescribeEndpoint', 'sagemaker:UpdateEndpointWeightsAndCapacities'],
          resources: [endpoints],
        }),
      );
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          // These have no resource-level permissions
          actions: [
            'application-autoscaling:DescribeScalingActivities',
            'cloudwatch:GetMetricStatistics',
            'servicequotas:ListServiceQuotas',
          ],
          resources: ['*'],
        }),
      );
    }
    this.mediaStep.grantInvoke(this.step);
    this.step.addEnvironment('KILOFRAME_MEDIA_STEP_FUNCTION', this.mediaStep.functionName);

    // ---- API: Fastify in a container image behind the Lambda Web Adapter
    this.api = new lambda.Function(this, 'Api', {
      ...inVpc,
      architecture: lambda.Architecture.ARM_64,
      runtime: lambda.Runtime.FROM_IMAGE,
      handler: lambda.Handler.FROM_IMAGE,
      code: ecrCode(this, 'ApiRepo', cfg.apiImageUri),
      memorySize: 2048,
      timeout: API_TIMEOUT,
      // KILOFRAME_ALLOWED_HOSTS is added by Edge, once the public host is known
      environment: {
        ...env,
        KILOFRAME_STATE_MACHINE: this.stateMachine.stateMachineArn,
        KILOFRAME_OUTBOUND_BUCKET: data.outboundBucket.bucketName,
        KILOFRAME_DATA_DIR: '/tmp/kiloframe', // the only writable path in Lambda
        AWS_LWA_PORT: String(API_PORT),
        AWS_LWA_READINESS_CHECK_PATH: API_HEALTH_PATH,
      },
    });
    data.table.grantReadWriteData(this.api);
    data.mainBucket.grantReadWrite(this.api);
    grantSageMakerOutputs(this.api); // a running job's timing reads its async output (providers/sagemaker.ts cloudTiming)
    // Model deployments page (read-only): Endpoint status, finding and adopting an Endpoint deployed from a local studio
    // (deploy.ts endpointStatus, adoptInCloud), the capacity and quota hints
    this.api.addToRolePolicy(
      new iam.PolicyStatement({
        // DescribeModel: which runtime and model an Endpoint runs, for its profile and capabilities (deploy.ts inferEndpoint)
        actions: ['sagemaker:DescribeEndpoint', 'sagemaker:DescribeEndpointConfig', 'sagemaker:DescribeModel'],
        resources: [
          endpoints,
          Stack.of(this).formatArn({ service: 'sagemaker', resource: 'endpoint-config', resourceName: '*' }),
          Stack.of(this).formatArn({ service: 'sagemaker', resource: 'model', resourceName: '*' }),
        ],
      }),
    );
    this.api.addToRolePolicy(
      new iam.PolicyStatement({
        // These have no resource-level permissions
        actions: [
          'sagemaker:ListEndpoints',
          'application-autoscaling:DescribeScalingActivities',
          'cloudwatch:GetMetricStatistics',
          'servicequotas:ListServiceQuotas',
        ],
        resources: ['*'],
      }),
    );
    this.stateMachine.grantStartExecution(this.api);
    this.stateMachine.grantRead(this.api);
    this.stateMachine.grantExecution(this.api, 'states:StopExecution'); // cancel
    this.stateMachine.grantTaskResponse(this.api); // a review decision resumes the waiting execution (sfn/review.ts)
    data.restrictOutboundWriter(this.api.role!);

    // ---- Media image (server code + ffmpeg): upload ingest and the media ops the API calls (it has no ffmpeg)
    const mediaBase = {
      ...inVpc,
      architecture: lambda.Architecture.ARM_64,
      runtime: lambda.Runtime.FROM_IMAGE,
      handler: lambda.Handler.FROM_IMAGE,
      memorySize: 3008,
      // The S3 store's cache and ffmpeg's output: a 300 MB upload plus its faststart copy, with room to spare
      ephemeralStorageSize: Size.gibibytes(4),
      environment: { ...env, KILOFRAME_DATA_DIR: '/tmp/kiloframe', KILOFRAME_BLOB_CACHE_MB: '2048' },
    };
    const mediaImage = (id: string, cmd: string) => ecrCode(this, id, cfg.mediaImageUri, [cmd]);
    // Upload ingest: S3 Object Created (via EventBridge) of a direct upload's PUT key -> checked, made an asset
    this.ingest = new lambda.Function(this, 'Ingest', {
      ...mediaBase,
      code: mediaImage('MediaRepoIngest', MEDIA_HANDLERS.ingest),
      timeout: Duration.minutes(15), // a 300 MB faststart rewrite, its thumbnail and the copies to and from S3
    });
    // Media ops: synchronous calls from the API (media info, thumbnail, poster, frame grab); the /api/* origin waits 60 s
    this.mediaOps = new lambda.Function(this, 'MediaOps', {
      ...mediaBase,
      code: mediaImage('MediaRepoOps', MEDIA_HANDLERS.ops),
      timeout: Duration.seconds(60),
    });
    const objects = (...prefixes: string[]) => prefixes.map((p) => data.mainBucket.arnForObjects(p));
    const uploads = objects('media/p/*/uploads/*', 'media/u/*/uploads/*');
    for (const fn of [this.ingest, this.mediaOps]) {
      data.table.grantReadWriteData(fn);
      // Without ListBucket a missing key is a 403, not the 404 the store reads as "not there"
      fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['s3:ListBucket'], resources: [data.mainBucket.bucketArn] }));
      // The repository's spilled fields (repo/...)
      fn.addToRolePolicy(
        new iam.PolicyStatement({ actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'], resources: objects('repo/*') }),
      );
      // Uploads: read, store the checked copy and its thumbnail next to it, delete the PUT key
      fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'], resources: uploads }));
    }
    // Ops read and write any media object (thumbnails and frames sit next to an asset's file); they delete only uploads
    this.mediaOps.addToRolePolicy(
      new iam.PolicyStatement({ actions: ['s3:GetObject', 's3:PutObject', 's3:PutObjectTagging'], resources: objects('media/*') }),
    );
    new events.Rule(this, 'UploadRule', {
      eventPattern: {
        source: ['aws.s3'],
        detailType: ['Object Created'],
        detail: {
          bucket: { name: [data.mainBucket.bucketName] },
          object: { key: UPLOAD_KEY_PATTERNS.map((wildcard) => ({ wildcard })) },
        },
      },
      targets: [new eventTargets.LambdaFunction(this.ingest, { retryAttempts: 2 })],
    });

    // ---- Signed /media/* cookies and upload URLs: the API reads the private key from this secret
    this.mediaSigningKey = new secretsmanager.Secret(this, 'MediaSigningKey', {
      secretName: cfg.mediaPrivateKeySecretName,
      description: 'Kiloframe: PEM private key of the CloudFront key pair that signs /media/* cookies (replace the placeholder)',
      removalPolicy: RemovalPolicy.RETAIN,
    });
    this.mediaSigningKey.grantRead(this.api);
    this.mediaOps.grantInvoke(this.api);
    this.api.addEnvironment('KILOFRAME_MEDIA_FUNCTION', this.mediaOps.functionName);
    // The step makes each output's thumbnail before it answers (tasks.ts createAsset); its image has no ffmpeg either
    this.mediaOps.grantInvoke(this.step);
    this.step.addEnvironment('KILOFRAME_MEDIA_FUNCTION', this.mediaOps.functionName);
    this.api.addEnvironment('KILOFRAME_MEDIA_PRIVATE_KEY_SECRET', cfg.mediaPrivateKeySecretName);
    this.api.addEnvironment('KILOFRAME_MEDIA_COOKIE_HOURS', String(cfg.mediaCookieHours));

    // ---- SageMaker async results: SNS -> SQS -> notify Lambda -> SendTaskSuccess / SendTaskFailure
    this.inferenceTopic = new sns.Topic(this, 'InferenceResults', { enforceSSL: true });
    const dlq = new sqs.Queue(this, 'NotifyDlq', { retentionPeriod: Duration.days(14), enforceSSL: true });
    const queue = new sqs.Queue(this, 'NotifyQueue', {
      visibilityTimeout: Duration.seconds(180),
      enforceSSL: true,
      deadLetterQueue: { queue: dlq, maxReceiveCount: 5 },
    });
    this.inferenceTopic.addSubscription(new snsSubs.SqsSubscription(queue, { rawMessageDelivery: true }));
    // Existing Endpoints notify their own topics: subscribe the queue too. Notifications of jobs this stack did not
    // submit find no task token and are dropped (sfn/notify.ts)
    cfg.inferenceTopicArns.forEach((arn, i) =>
      sns.Topic.fromTopicArn(this, `ExistingInferenceTopic${i}`, arn).addSubscription(
        new snsSubs.SqsSubscription(queue, { rawMessageDelivery: true }),
      ),
    );
    this.notify = tasksFn('Notify', 'notify', { timeout: Duration.seconds(30), memorySize: 1024 });
    this.notify.addEventSource(new lambdaEvents.SqsEventSource(queue, { batchSize: 10, reportBatchItemFailures: true }));
    this.stateMachine.grantTaskResponse(this.notify);
    data.table.grantReadWriteData(this.notify);

    // ---- Periodic housekeeping (EventBridge Scheduler): the tasks image's scheduled handler runs every job
    // (server/src/sfn/jobs.ts): the SageMaker token sweep, task slots, idle endpoint scale-down
    this.scheduled = tasksFn('Scheduled', 'scheduled', { timeout: Duration.minutes(5), memorySize: 1024 });
    this.scheduled.addEnvironment('KILOFRAME_STATE_MACHINE', this.stateMachine.stateMachineArn);
    data.table.grantReadWriteData(this.scheduled);
    this.stateMachine.grantTaskResponse(this.scheduled);
    this.stateMachine.grantStartExecution(this.scheduled);
    // The sweep only looks whether an inference's output or failure object is there
    data.mainBucket.grantRead(this.scheduled);
    grantSageMakerOutputs(this.scheduled);
    this.scheduled.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sagemaker:DescribeEndpoint', 'sagemaker:UpdateEndpointWeightsAndCapacities'],
        resources: [endpoints],
      }),
    );
    // An Endpoint entry stored without its instance type gets it from the config (resources.ts backfillInstanceTypes)
    this.scheduled.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sagemaker:DescribeEndpointConfig'],
        resources: [Stack.of(this).formatArn({ service: 'sagemaker', resource: 'endpoint-config', resourceName: '*' })],
      }),
    );
    this.scheduled.addToRolePolicy(new iam.PolicyStatement({ actions: ['cloudwatch:GetMetricStatistics'], resources: ['*'] }));

    // SaaS provider keys (server/src/secrets.ts: one secret per name under kiloframe/saas/, which the owner creates).
    // Read by the API (source lists, status, submissions) and the steps that call the vendors. Without the grant a
    // missing key is AccessDenied instead of "not configured", and every request that looks one up fails
    const saasSecrets = Stack.of(this).formatArn({
      service: 'secretsmanager',
      resource: 'secret',
      resourceName: 'kiloframe/saas/*',
      arnFormat: ArnFormat.COLON_RESOURCE_NAME,
    });
    for (const fn of [this.api, this.step, this.mediaStep, this.scheduled])
      fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['secretsmanager:GetSecretValue'], resources: [saasSecrets] }));
    new scheduler.Schedule(this, 'Tick', {
      schedule: scheduler.ScheduleExpression.expression(cfg.scheduleExpression),
      target: new schedulerTargets.LambdaInvoke(this.scheduled),
    });

    // ---- Internal ALB -> API Lambda. CloudFront VPC origin ENIs sit in this VPC, so the VPC CIDR is the only source.
    const albSg = new ec2.SecurityGroup(this, 'AlbSg', { vpc, description: 'Kiloframe internal ALB', allowAllOutbound: false });
    // CloudFront VPC origin: its traffic is admitted by the CloudFront origin-facing prefix list, not by a VPC CIDR rule
    // (the first real deploy timed out on every /api request with only the CIDR rule). The CIDR rule stays for callers
    // inside the VPC (the AgentCore container's MCP bridge, KILOFRAME_AGENT_API_URL).
    albSg.addIngressRule(ec2.Peer.prefixList(cfg.cloudFrontPrefixListId), ec2.Port.tcp(80), 'CloudFront VPC origin');
    albSg.addIngressRule(ec2.Peer.ipv4(vpc.vpcCidrBlock), ec2.Port.tcp(80), 'Callers inside the VPC');
    this.alb = new elbv2.ApplicationLoadBalancer(this, 'Alb', {
      vpc,
      internetFacing: false,
      vpcSubnets: network.privateSubnets,
      securityGroup: albSg,
      dropInvalidHeaderFields: true,
      idleTimeout: API_TIMEOUT,
    });
    // shortcut: HTTP between the VPC origin and the ALB (traffic stays inside AWS); add an HTTPS listener when a private certificate exists
    const apiTargets = new elbv2.ApplicationTargetGroup(this, 'ApiTargets', {
      targetType: elbv2.TargetType.LAMBDA,
      targets: [new elbv2Targets.LambdaTarget(this.api)],
      multiValueHeadersEnabled: true, // several Set-Cookie headers (session + CloudFront signed cookies)
      // Off by default for Lambda targets. The route answers without a session and whatever the Host header
      healthCheck: { enabled: true, path: API_HEALTH_PATH, healthyHttpCodes: '200' },
    });
    this.alb.addListener('Http', { port: 80, open: false, defaultTargetGroups: [apiTargets] });
  }
}
