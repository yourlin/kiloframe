import { ArnFormat, Aws, Duration, Stack } from 'aws-cdk-lib';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { parseEcrImageUri, type Compute } from './compute.ts';
import type { Data } from './data.ts';
import type { Network } from './network.ts';

/** S3 key pattern of project agent workspaces: the blob store's p/<projectId>/workspace/ under media/ (agentcore/src/workspace-sync.ts) */
export const WORKSPACE_KEYS = 'media/p/*/workspace/*';
/** One agent turn of a chat runs in one invocation of the chat worker: Lambda's limit (the turn is stopped before it) */
export const CHAT_TURN_TIMEOUT = Duration.minutes(15);

/**
 * The agent CLI (Claude Code on Bedrock behind an ACP adapter) as an arm64 container on AgentCore Runtime, VPC network mode.
 * Declared with the L1 CfnRuntime from aws-cdk-lib. Wires the API Lambda to it: the runtime ARN and the right to invoke it.
 */
export class AgentRuntime extends Construct {
  readonly runtime: agentcore.CfnRuntime;
  readonly role: iam.Role;
  /** The chat worker: runs each agent turn of a chat (server/src/acp/chat-turn.ts), invoked asynchronously by the API */
  readonly chatWorker: lambda.Function;

  constructor(scope: Construct, id: string, props: { imageUri: string; network: Network; data: Data; compute: Compute }) {
    super(scope, id);
    const { network, data, compute } = props;
    const image = parseEcrImageUri(props.imageUri);

    this.role = new iam.Role(this, 'Role', {
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com', {
        conditions: {
          StringEquals: { 'aws:SourceAccount': Aws.ACCOUNT_ID },
          ArnLike: { 'aws:SourceArn': `arn:${Aws.PARTITION}:bedrock-agentcore:${Aws.REGION}:${Aws.ACCOUNT_ID}:*` },
        },
      }),
    });
    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ecr:BatchGetImage', 'ecr:GetDownloadUrlForLayer'],
        resources: [`arn:${Aws.PARTITION}:ecr:${image.region}:${image.account}:repository/${image.repository}`],
      }),
    );
    this.role.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken'], resources: ['*'] }));
    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:${Aws.PARTITION}:bedrock:*::foundation-model/*`,
          `arn:${Aws.PARTITION}:bedrock:*:${Aws.ACCOUNT_ID}:inference-profile/*`,
        ],
      }),
    );
    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents', 'logs:DescribeLogStreams'],
        resources: [`arn:${Aws.PARTITION}:logs:${Aws.REGION}:${Aws.ACCOUNT_ID}:log-group:/aws/bedrock-agentcore/runtimes/*`],
      }),
    );
    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['xray:PutTraceSegments', 'xray:PutTelemetryRecords', 'cloudwatch:PutMetricData'],
        resources: ['*'],
      }),
    );
    // The relay channel (permission answers, cancels) is the only thing the container reads from the table
    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['dynamodb:Query', 'dynamodb:DeleteItem'],
        resources: [data.table.tableArn],
        conditions: { 'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': ['AGENTCTL#*'] } },
      }),
    );
    // Project workspaces: read at start, written after each turn; nothing else in the bucket
    this.role.addToPolicy(
      new iam.PolicyStatement({ actions: ['s3:GetObject', 's3:PutObject'], resources: [data.mainBucket.arnForObjects(WORKSPACE_KEYS)] }),
    );
    this.role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [data.mainBucket.bucketArn],
        conditions: { StringLike: { 's3:prefix': [WORKSPACE_KEYS] } },
      }),
    );

    const agentApiUrl = `http://${compute.alb.loadBalancerDnsName}`;
    const sg = new ec2.SecurityGroup(this, 'Sg', { vpc: network.vpc, description: 'Kiloframe AgentCore Runtime' });
    const subnets = network.vpc.selectSubnets(network.privateSubnets).subnetIds;

    this.runtime = new agentcore.CfnRuntime(this, 'Runtime', {
      agentRuntimeName: 'kiloframe_agent',
      description: 'Kiloframe agent (ACP adapter over the agent CLI)',
      roleArn: this.role.roleArn,
      agentRuntimeArtifact: { containerConfiguration: { containerUri: props.imageUri } },
      networkConfiguration: { networkMode: 'VPC', networkModeConfig: { subnets, securityGroups: [sg.securityGroupId] } },
      environmentVariables: {
        KILOFRAME_MODE: 'cloud',
        KILOFRAME_TABLE: data.table.tableName,
        KILOFRAME_WORKSPACE_BUCKET: data.mainBucket.bucketName,
        KILOFRAME_WORKSPACE_PREFIX: 'media',
        // The MCP bridge calls the studio's tools through the internal ALB (its security group admits the VPC CIDR)
        KILOFRAME_AGENT_API_URL: agentApiUrl,
        CLAUDE_CODE_USE_BEDROCK: '1',
        AWS_REGION: Aws.REGION,
      },
    });
    this.runtime.node.addDependency(this.role);

    // The chat worker: the API only stores the message and the queued turn, then invokes this asynchronously; the turn
    // (the AgentCore prompt stream, dialogs, cancel) runs here for up to 15 minutes. Same image as the task Lambdas
    // (the same server code, no Web Adapter), handler `chat`. No retries: a failed turn is reported, not run twice.
    // A fixed name: the worker starts the next turn itself (film changes queued during a turn), and a grant on its own
    // ARN by reference would be a cycle (the function depends on its role's policy)
    const workerName = `${Stack.of(this).stackName}-chat-worker`;
    this.chatWorker = compute.tasksFunction('ChatWorker', 'chat', {
      timeout: CHAT_TURN_TIMEOUT,
      memorySize: 1024,
      functionName: workerName,
    });
    const workerArn = Stack.of(this).formatArn({
      service: 'lambda',
      resource: 'function',
      resourceName: workerName,
      arnFormat: ArnFormat.COLON_RESOURCE_NAME,
    });
    this.chatWorker.addEnvironment('KILOFRAME_CHAT_FUNCTION', workerName);
    this.chatWorker.addToRolePolicy(new iam.PolicyStatement({ actions: ['lambda:InvokeFunction'], resources: [workerArn] }));
    this.chatWorker.configureAsyncInvoke({ retryAttempts: 0, maxEventAge: Duration.minutes(15) });
    data.table.grantReadWriteData(this.chatWorker);
    // Big message fields spill to repo/* in the main bucket (server/src/repo); without ListBucket a missing key is a 403
    this.chatWorker.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        resources: [data.mainBucket.arnForObjects('repo/*')],
      }),
    );
    this.chatWorker.addToRolePolicy(new iam.PolicyStatement({ actions: ['s3:ListBucket'], resources: [data.mainBucket.bucketArn] }));
    this.chatWorker.grantInvoke(compute.api);
    compute.api.addEnvironment('KILOFRAME_CHAT_FUNCTION', this.chatWorker.functionName);

    const invokeRuntime = () =>
      new iam.PolicyStatement({
        // Invoke for every agent run; StopRuntimeSession ends a one-shot run's session (server/src/acp/oneshot.ts)
        actions: ['bedrock-agentcore:InvokeAgentRuntime', 'bedrock-agentcore:StopRuntimeSession'],
        // The runtime and its endpoints (DEFAULT or a qualifier), nothing else
        resources: [this.runtime.attrAgentRuntimeArn, `${this.runtime.attrAgentRuntimeArn}/runtime-endpoint/*`],
      });
    // The API still calls the runtime itself: one-shot agent calls ("Test agent")
    for (const fn of [compute.api, this.chatWorker]) {
      fn.addEnvironment('KILOFRAME_AGENTCORE_RUNTIME_ARN', this.runtime.attrAgentRuntimeArn);
      fn.addEnvironment('KILOFRAME_AGENT_API_URL', agentApiUrl);
      fn.addToRolePolicy(invokeRuntime());
    }
    // The task step: workflow agent nodes and the quality check's AI review (one-shot runs with no studio tools, so
    // no bridge URL)
    compute.step.addEnvironment('KILOFRAME_AGENTCORE_RUNTIME_ARN', this.runtime.attrAgentRuntimeArn);
    compute.step.addToRolePolicy(invokeRuntime());
  }
}
