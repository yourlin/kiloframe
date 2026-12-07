import { ArnFormat, Aws, Duration, Stack } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as elbv2Targets from 'aws-cdk-lib/aws-elasticloadbalancingv2-targets';
import * as events from 'aws-cdk-lib/aws-events';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as eventTargets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEvents from 'aws-cdk-lib/aws-lambda-event-sources';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as schedulerTargets from 'aws-cdk-lib/aws-scheduler-targets';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import { Construct } from 'constructs';
import type { KiloframeConfig } from './config.ts';
import type { Data } from './data.ts';
import type { Network } from './network.ts';
// The state machine is the server's own definition (dependency-free), so the server tests run the same one
import { workflowDefinition } from '../../../server/src/sfn/definition.ts';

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

function ecrCode(scope: Construct, id: string, uri: string): lambda.Code {
  const p = parseEcrImageUri(uri);
  const repo = ecr.Repository.fromRepositoryAttributes(scope, id, {
    repositoryName: p.repository,
    repositoryArn: `arn:${Aws.PARTITION}:ecr:${p.region}:${p.account}:repository/${p.repository}`,
  });
  return lambda.Code.fromEcrImage(repo, { tagOrDigest: p.tagOrDigest });
}

/** Placeholder handler: logs the event. Replaced by real code when each piece is built (stages 1-4b). */
const placeholder = (handler: string) =>
  lambda.Code.fromInline(`exports.${handler} = async (event) => { console.log(JSON.stringify(event)); return {}; };`);

/** Longest step Lambda run (Lambda's limit): a node that runs longer inside the step fails (see the PR / README) */
export const STEP_TIMEOUT = Duration.minutes(15);

/**
 * Lambdas (all arm64, all inside the VPC, none with a Function URL), the internal ALB in front of the API Lambda,
 * the task state machine with its step Lambda, the SNS/SQS path of SageMaker async results, and the scheduled Lambda.
 */
export class Compute extends Construct {
  readonly api: lambda.Function;
  readonly ingest: lambda.Function;
  readonly notify: lambda.Function;
  readonly step: lambda.Function;
  readonly scheduled: lambda.Function;
  readonly render: lambda.Function;
  readonly alb: elbv2.ApplicationLoadBalancer;
  readonly stateMachine: sfn.StateMachine;
  readonly inferenceTopic: sns.Topic;

  constructor(scope: Construct, id: string, cfg: KiloframeConfig, network: Network, data: Data) {
    super(scope, id);
    const vpc = network.vpc;

    const appSg = new ec2.SecurityGroup(this, 'AppSg', { vpc, description: 'Kiloframe API and task Lambdas' });
    const renderSg = new ec2.SecurityGroup(this, 'RenderSg', {
      vpc,
      description: 'Kiloframe render Lambdas: HTTPS to S3 only',
      allowAllOutbound: false,
    });
    // Inline on purpose: addEgressRule puts a prefix-list rule in a separate resource and drops the inline rules,
    // and a security group created without inline egress gets EC2's default allow-all egress.
    (renderSg.node.defaultChild as ec2.CfnSecurityGroup).securityGroupEgress = [
      { ipProtocol: 'tcp', fromPort: 443, toPort: 443, destinationPrefixListId: cfg.s3PrefixListId, description: 'S3 gateway endpoint' },
    ];

    const env = { KILOFRAME_MODE: 'cloud', KILOFRAME_TABLE: data.table.tableName, KILOFRAME_BUCKET: data.mainBucket.bucketName };
    const inVpc = { vpc, vpcSubnets: network.privateSubnets, securityGroups: [appSg] };
    const fnBase = { architecture: lambda.Architecture.ARM_64, runtime: lambda.Runtime.NODEJS_24_X, ...inVpc };

    // ---- Tasks: one Step Functions execution per run, the nodes layer by layer, each node in the step Lambda
    // (server/src/sfn). The task Lambdas run the API's code from the `tasks` image target (no Web Adapter).
    const tasksFn = (id: string, handler: 'step' | 'notify', o: { timeout: Duration; memorySize: number }) =>
      new lambda.Function(this, id, {
        ...inVpc,
        architecture: lambda.Architecture.ARM_64,
        runtime: lambda.Runtime.FROM_IMAGE,
        handler: lambda.Handler.FROM_IMAGE,
        code: ecrCode(this, `${id}Repo`, cfg.tasksImageUri),
        ...o,
        environment: { ...env, KILOFRAME_HANDLER: handler, KILOFRAME_DATA_DIR: '/tmp/kiloframe' },
      });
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
    this.stateMachine = new sfn.StateMachine(this, 'Workflow', {
      stateMachineName: workflowName,
      definitionBody: sfn.DefinitionBody.fromString(JSON.stringify(workflowDefinition({ stepFunctionArn: this.step.functionArn }))),
      timeout: Duration.hours(24),
    });
    this.step.grantInvoke(this.stateMachine);
    this.step.addToRolePolicy(
      new iam.PolicyStatement({ actions: ['states:SendTaskSuccess', 'states:SendTaskFailure'], resources: [workflowArn] }),
    );
    data.table.grantReadWriteData(this.step);
    data.mainBucket.grantReadWrite(this.step);
    // SageMaker async inference of the generation nodes (resources.ts / providers/sagemaker.ts): submit, the endpoint's
    // state, scale-from-zero, and the read-only checks behind the capacity / quota messages
    const endpoints = Stack.of(this).formatArn({ service: 'sagemaker', resource: 'endpoint', resourceName: '*' });
    this.step.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sagemaker:InvokeEndpointAsync', 'sagemaker:DescribeEndpoint', 'sagemaker:UpdateEndpointWeightsAndCapacities'],
        resources: [endpoints],
      }),
    );
    this.step.addToRolePolicy(
      new iam.PolicyStatement({
        // These have no resource-level permissions
        actions: ['application-autoscaling:DescribeScalingActivities', 'cloudwatch:GetMetricStatistics', 'servicequotas:ListServiceQuotas'],
        resources: ['*'],
      }),
    );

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
    this.stateMachine.grantStartExecution(this.api);
    this.stateMachine.grantRead(this.api);
    this.stateMachine.grantExecution(this.api, 'states:StopExecution'); // cancel
    data.restrictOutboundWriter(this.api.role!);

    // ---- Upload ingest: S3 Object Created (via EventBridge) under p/ -> validate and record
    this.ingest = new lambda.Function(this, 'Ingest', {
      ...fnBase,
      handler: 'index.ingest',
      code: placeholder('ingest'),
      timeout: Duration.seconds(60),
      environment: env,
    });
    data.table.grantReadWriteData(this.ingest);
    data.mainBucket.grantRead(this.ingest);
    new events.Rule(this, 'UploadRule', {
      eventPattern: {
        source: ['aws.s3'],
        detailType: ['Object Created'],
        detail: { bucket: { name: [data.mainBucket.bucketName] }, object: { key: [{ prefix: 'p/' }] } },
      },
      targets: [new eventTargets.LambdaFunction(this.ingest)],
    });

    // ---- SageMaker async results: SNS -> SQS -> notify Lambda -> SendTaskSuccess / SendTaskFailure
    this.inferenceTopic = new sns.Topic(this, 'InferenceResults', { enforceSSL: true });
    const dlq = new sqs.Queue(this, 'NotifyDlq', { retentionPeriod: Duration.days(14), enforceSSL: true });
    const queue = new sqs.Queue(this, 'NotifyQueue', {
      visibilityTimeout: Duration.seconds(180),
      enforceSSL: true,
      deadLetterQueue: { queue: dlq, maxReceiveCount: 5 },
    });
    this.inferenceTopic.addSubscription(new snsSubs.SqsSubscription(queue, { rawMessageDelivery: true }));
    this.notify = tasksFn('Notify', 'notify', { timeout: Duration.seconds(30), memorySize: 1024 });
    this.notify.addEventSource(new lambdaEvents.SqsEventSource(queue, { batchSize: 10, reportBatchItemFailures: true }));
    this.stateMachine.grantTaskResponse(this.notify);
    data.table.grantReadWriteData(this.notify);

    // ---- Periodic housekeeping (EventBridge Scheduler)
    this.scheduled = new lambda.Function(this, 'Scheduled', {
      ...fnBase,
      handler: 'index.tick',
      code: placeholder('tick'),
      timeout: Duration.minutes(5),
      environment: env,
    });
    data.table.grantReadWriteData(this.scheduled);
    new scheduler.Schedule(this, 'Tick', {
      schedule: scheduler.ScheduleExpression.expression(cfg.scheduleExpression),
      target: new schedulerTargets.LambdaInvoke(this.scheduled),
    });

    // ---- Code animation render: isolated subnet, egress to S3 only
    this.render = new lambda.Function(this, 'Render', {
      ...fnBase,
      vpcSubnets: network.isolatedSubnets,
      securityGroups: [renderSg],
      handler: 'index.render',
      code: placeholder('render'), // shortcut: swap for the chrome-headless-shell + ffmpeg image in stage 4b
      memorySize: 3008,
      timeout: Duration.minutes(15),
      environment: env,
    });
    data.mainBucket.grantReadWrite(this.render);
    this.render.grantInvoke(this.stateMachine);

    // ---- Internal ALB -> API Lambda. CloudFront VPC origin ENIs sit in this VPC, so the VPC CIDR is the only source.
    const albSg = new ec2.SecurityGroup(this, 'AlbSg', { vpc, description: 'Kiloframe internal ALB', allowAllOutbound: false });
    albSg.addIngressRule(ec2.Peer.ipv4(vpc.vpcCidrBlock), ec2.Port.tcp(80), 'CloudFront VPC origin');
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
