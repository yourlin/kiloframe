import { Aws } from 'aws-cdk-lib';
import * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { parseEcrImageUri } from './compute.ts';
import type { Data } from './data.ts';
import type { Network } from './network.ts';

/**
 * The agent CLI (Claude Code on Bedrock behind an ACP adapter) as an arm64 container on AgentCore Runtime, VPC network mode.
 * Declared with the L1 CfnRuntime from aws-cdk-lib.
 */
export class AgentRuntime extends Construct {
  readonly runtime: agentcore.CfnRuntime;
  readonly role: iam.Role;

  constructor(scope: Construct, id: string, props: { imageUri: string; network: Network; data: Data }) {
    super(scope, id);
    const { network, data } = props;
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
    data.table.grantReadWriteData(this.role); // tool tokens live in the table

    const sg = new ec2.SecurityGroup(this, 'Sg', { vpc: network.vpc, description: 'Kiloframe AgentCore Runtime' });
    const subnets = network.vpc.selectSubnets(network.privateSubnets).subnetIds;

    this.runtime = new agentcore.CfnRuntime(this, 'Runtime', {
      agentRuntimeName: 'kiloframe_agent',
      description: 'Kiloframe agent (ACP adapter over the agent CLI)',
      roleArn: this.role.roleArn,
      agentRuntimeArtifact: { containerConfiguration: { containerUri: props.imageUri } },
      networkConfiguration: { networkMode: 'VPC', networkModeConfig: { subnets, securityGroups: [sg.securityGroupId] } },
      environmentVariables: { KILOFRAME_MODE: 'cloud', KILOFRAME_TABLE: data.table.tableName },
    });
    this.runtime.node.addDependency(this.role);
  }
}
