import { Aws } from 'aws-cdk-lib';
import * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { parseEcrImageUri, type Compute } from './compute.ts';
import type { Data } from './data.ts';
import type { Network } from './network.ts';

/** S3 key pattern of project agent workspaces: the blob store's p/<projectId>/workspace/ under media/ (agentcore/src/workspace-sync.ts) */
export const WORKSPACE_KEYS = 'media/p/*/workspace/*';

/**
 * The agent CLI (Claude Code on Bedrock behind an ACP adapter) as an arm64 container on AgentCore Runtime, VPC network mode.
 * Declared with the L1 CfnRuntime from aws-cdk-lib. Wires the API Lambda to it: the runtime ARN and the right to invoke it.
 */
export class AgentRuntime extends Construct {
  readonly runtime: agentcore.CfnRuntime;
  readonly role: iam.Role;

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

    compute.api.addEnvironment('KILOFRAME_AGENT_API_URL', agentApiUrl);
    // The API (chat, Settings test) and the task step (workflow agent nodes, the quality check's AI review: one-shot
    // runs with no studio tools, so no bridge URL) run agents on this runtime
    for (const fn of [compute.api, compute.step]) {
      fn.addEnvironment('KILOFRAME_AGENTCORE_RUNTIME_ARN', this.runtime.attrAgentRuntimeArn);
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          // Invoke for every agent run; StopRuntimeSession ends a one-shot run's session (server/src/acp/oneshot.ts)
          actions: ['bedrock-agentcore:InvokeAgentRuntime', 'bedrock-agentcore:StopRuntimeSession'],
          // The runtime and its endpoints (DEFAULT or a qualifier), nothing else
          resources: [this.runtime.attrAgentRuntimeArn, `${this.runtime.attrAgentRuntimeArn}/runtime-endpoint/*`],
        }),
      );
    }
  }
}
