import { App, CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { AgentRuntime } from './agent.ts';
import { Compute } from './compute.ts';
import type { KiloframeConfig } from './config.ts';
import { Data } from './data.ts';
import { Edge } from './edge.ts';
import { Network } from './network.ts';
import { EdgeWaf } from './waf.ts';

/** WAF for the distribution, in the Region CloudFront-scope WebACLs must be created in. */
export class KiloframeWafStack extends Stack {
  readonly waf: EdgeWaf;
  constructor(scope: Construct, id: string, cfg: KiloframeConfig, props?: StackProps) {
    super(scope, id, props);
    this.waf = new EdgeWaf(this, 'Waf', { rateLimit: cfg.wafRateLimit });
    new CfnOutput(this, 'WebAclArn', { value: this.waf.webAcl.attrArn });
  }
}

export interface KiloframeStackProps extends StackProps {
  /** WebACL ARN from KiloframeWafStack, config.webAclArn, or undefined to create the WAF inside this stack. */
  webAclArn?: string;
}

export class KiloframeStack extends Stack {
  readonly network: Network;
  readonly data: Data;
  readonly compute: Compute;
  readonly edge: Edge;
  readonly agent?: AgentRuntime;
  private readonly explicitAzs?: string[];

  constructor(scope: Construct, id: string, cfg: KiloframeConfig, props: KiloframeStackProps) {
    super(scope, id, props);
    this.explicitAzs = cfg.availabilityZones;
    const webAclArn = props.webAclArn ?? new EdgeWaf(this, 'Waf', { rateLimit: cfg.wafRateLimit }).webAcl.attrArn;

    this.network = new Network(this, 'Network', cfg);
    this.data = new Data(this, 'Data', cfg, this.network);
    this.compute = new Compute(this, 'Compute', cfg, this.network, this.data);
    this.edge = new Edge(this, 'Edge', cfg, this.data, this.compute, webAclArn);
    if (cfg.agentImageUri)
      this.agent = new AgentRuntime(this, 'Agent', {
        imageUri: cfg.agentImageUri,
        network: this.network,
        data: this.data,
        compute: this.compute,
      });

    const out = (name: string, value: string) => new CfnOutput(this, name, { value });
    out('DistributionDomainName', this.edge.distribution.distributionDomainName);
    out('DistributionId', this.edge.distribution.distributionId);
    out('MediaKeyGroupId', this.edge.keyGroup.keyGroupId);
    out('TableName', this.data.table.tableName);
    out('MainBucketName', this.data.mainBucket.bucketName);
    out('FrontendBucketName', this.data.frontendBucket.bucketName);
    out('OutboundBucketName', this.data.outboundBucket.bucketName);
    out('UserPoolId', this.edge.userPool.userPoolId);
    out('UserPoolClientId', this.edge.userPoolClient.userPoolClientId);
    out('HostedUiBaseUrl', this.edge.userPoolDomain.baseUrl());
    out('CognitoAdminGroup', cfg.cognitoAdminGroup);
    out('ApiFunctionName', this.compute.api.functionName);
    out('StateMachineArn', this.compute.stateMachine.stateMachineArn);
    out('InferenceResultsTopicArn', this.compute.inferenceTopic.topicArn);
    out('RenderFunctionName', this.compute.render.functionName);
    out('IngestFunctionName', this.compute.ingest.functionName);
    out('MediaOpsFunctionName', this.compute.mediaOps.functionName);
    out('MediaSigningKeySecretArn', this.compute.mediaSigningKey.secretArn);
    if (this.agent) out('AgentRuntimeArn', this.agent.runtime.attrAgentRuntimeArn);
  }

  /** Explicit zones skip the Availability Zone lookup (CI and tests synthesize without credentials). */
  override get availabilityZones(): string[] {
    return this.explicitAzs ?? super.availabilityZones;
  }
}

/** Builds every stack for one configuration (used by bin/kiloframe.ts and the tests). */
export function buildStacks(app: App, cfg: KiloframeConfig): { main: KiloframeStack; waf?: KiloframeWafStack } {
  const env = { account: cfg.account, region: cfg.region };
  let waf: KiloframeWafStack | undefined;
  let webAclArn = cfg.webAclArn;
  if (!webAclArn && cfg.wafRegion !== cfg.region) {
    waf = new KiloframeWafStack(app, 'KiloframeWaf', cfg, {
      env: { account: cfg.account, region: cfg.wafRegion },
      crossRegionReferences: true,
    });
    webAclArn = waf.waf.webAcl.attrArn;
  }
  const main = new KiloframeStack(app, 'Kiloframe', cfg, { env, webAclArn, crossRegionReferences: !!waf });
  if (waf) main.addStackDependency(waf);
  return { main, waf };
}
