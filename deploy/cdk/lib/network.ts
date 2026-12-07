import { Fn, Stack } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as nfw from 'aws-cdk-lib/aws-networkfirewall';
import { Construct } from 'constructs';
import { EGRESS_RULE_CAPACITY, type InterfaceEndpointName, type KiloframeConfig } from './config.ts';

const ENDPOINT_SERVICES: Record<InterfaceEndpointName, ec2.InterfaceVpcEndpointAwsService> = {
  'sagemaker.api': ec2.InterfaceVpcEndpointAwsService.SAGEMAKER_API,
  'sagemaker.runtime': ec2.InterfaceVpcEndpointAwsService.SAGEMAKER_RUNTIME,
  'bedrock-runtime': ec2.InterfaceVpcEndpointAwsService.BEDROCK_RUNTIME,
  'bedrock-agentcore': ec2.InterfaceVpcEndpointAwsService.BEDROCK_AGENTCORE,
  secretsmanager: ec2.InterfaceVpcEndpointAwsService.SECRETS_MANAGER,
  sqs: ec2.InterfaceVpcEndpointAwsService.SQS,
  sts: ec2.InterfaceVpcEndpointAwsService.STS,
  logs: ec2.InterfaceVpcEndpointAwsService.CLOUDWATCH_LOGS,
  monitoring: ec2.InterfaceVpcEndpointAwsService.CLOUDWATCH_MONITORING,
  states: ec2.InterfaceVpcEndpointAwsService.STEP_FUNCTIONS,
  'ecr.api': ec2.InterfaceVpcEndpointAwsService.ECR,
  'ecr.dkr': ec2.InterfaceVpcEndpointAwsService.ECR_DOCKER,
};

/**
 * VPC with three tiers:
 *   public   - NAT gateways only (CloudFront VPC origins also need the VPC to have an internet gateway)
 *   private  - API / Agent / task Lambdas and the internal ALB; egress through NAT
 *   isolated - render Lambda and Fargate tasks; no route to NAT or the internet, S3 through the gateway endpoint only
 *              (Fargate also pulls its image and sends its logs through the ecr.api / ecr.dkr / logs endpoints)
 * S3 and DynamoDB use gateway endpoints; the listed AWS APIs use interface endpoints in the private subnets.
 *
 * With egressAllowedDomains a fourth tier, firewall, holds one Network Firewall endpoint per AZ and the private
 * subnets' default route goes private -> firewall endpoint -> NAT -> IGW (see EgressFirewall). Without it nothing
 * about the VPC changes.
 */
export class Network extends Construct {
  readonly vpc: ec2.Vpc;
  readonly s3Endpoint: ec2.GatewayVpcEndpoint;
  readonly dynamoEndpoint: ec2.GatewayVpcEndpoint;
  /** The configured interface endpoints, by name */
  readonly interfaceEndpoints: Partial<Record<InterfaceEndpointName, ec2.InterfaceVpcEndpoint>> = {};
  readonly privateSubnets: ec2.SubnetSelection = { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS };
  // By group name: the firewall subnets are PRIVATE_ISOLATED too
  readonly isolatedSubnets: ec2.SubnetSelection = { subnetGroupName: 'render' };
  readonly egressFirewall?: EgressFirewall;

  constructor(scope: Construct, id: string, cfg: KiloframeConfig) {
    super(scope, id);
    const nat = ec2.NatProvider.gateway(); // the Vpc default, kept to read which NAT serves which AZ
    const firewalled = cfg.egressAllowedDomains.length > 0;
    this.vpc = new ec2.Vpc(this, 'Vpc', {
      ...(cfg.availabilityZones ? { availabilityZones: cfg.availabilityZones } : { maxAzs: cfg.maxAzs }),
      natGateways: cfg.natGateways,
      natGatewayProvider: nat,
      subnetConfiguration: [
        { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24, mapPublicIpOnLaunch: false },
        { name: 'private', subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 20 },
        { name: 'render', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 22 },
        // Last, so turning the firewall on leaves the other subnets' CIDRs (and the subnets) as they are
        ...(firewalled ? [{ name: 'firewall', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 28 }] : []),
      ],
      gatewayEndpoints: {}, // added below so the endpoint objects stay addressable
    });
    const gatewaySubnets = [this.privateSubnets, this.isolatedSubnets];
    this.s3Endpoint = this.vpc.addGatewayEndpoint('S3', { service: ec2.GatewayVpcEndpointAwsService.S3, subnets: gatewaySubnets });
    this.dynamoEndpoint = this.vpc.addGatewayEndpoint('DynamoDb', {
      service: ec2.GatewayVpcEndpointAwsService.DYNAMODB,
      subnets: [this.privateSubnets],
    });

    for (const name of cfg.interfaceEndpoints) {
      const id = name.replace(/[^a-zA-Z0-9]/g, '');
      this.interfaceEndpoints[name] = this.vpc.addInterfaceEndpoint(id, {
        service: ENDPOINT_SERVICES[name],
        subnets: this.privateSubnets,
        privateDnsEnabled: true,
      });
    }

    if (firewalled) this.egressFirewall = new EgressFirewall(this, 'Egress', { vpc: this.vpc, nat, domains: cfg.egressAllowedDomains });
  }
}

/**
 * NAT egress allowlist: AWS Network Firewall between the private subnets and NAT.
 *   private subnet  0.0.0.0/0          -> firewall endpoint of its AZ
 *   firewall subnet 0.0.0.0/0          -> the NAT that served that AZ before (same AZ, else the first)
 *   public subnet   <private CIDR>     -> firewall endpoint of that private subnet's AZ (return path, symmetric)
 * Gateway endpoint (S3, DynamoDB) prefix-list routes and the VPC-local route are more specific than 0.0.0.0/0, so
 * gateway and interface endpoint traffic never reaches the firewall; the render subnets have no default route at all.
 *
 * One firewall per AZ, each with one subnet: AWS::NetworkFirewall::Firewall lists its EndpointIds in no particular
 * order, so with one subnet the single entry is that AZ's endpoint. The bill is per endpoint either way.
 * Rules: one stateful domain-list rule group (ALLOWLIST on TLS SNI and HTTP Host) under strict order, default
 * drop_established + alert_established, so every flow not allowed by name is dropped and logged.
 */
export class EgressFirewall extends Construct {
  readonly ruleGroup: nfw.CfnRuleGroup;
  readonly policy: nfw.CfnFirewallPolicy;
  readonly alertLogGroup: logs.LogGroup;
  readonly firewalls: nfw.CfnFirewall[] = [];

  constructor(scope: Construct, id: string, props: { vpc: ec2.Vpc; nat: ec2.NatProvider; domains: string[] }) {
    super(scope, id);
    const { vpc, nat, domains } = props;
    const name = `${Stack.of(this).stackName}-egress`;

    this.ruleGroup = new nfw.CfnRuleGroup(this, 'Domains', {
      ruleGroupName: `${name}-domains`,
      type: 'STATEFUL',
      // Fixed: capacity cannot change after creation, and config.ts caps the list to fit
      capacity: EGRESS_RULE_CAPACITY,
      description: 'Kiloframe NAT egress allowlist (egressAllowedDomains)',
      ruleGroup: {
        statefulRuleOptions: { ruleOrder: 'STRICT_ORDER' },
        rulesSource: { rulesSourceList: { generatedRulesType: 'ALLOWLIST', targetTypes: ['TLS_SNI', 'HTTP_HOST'], targets: domains } },
      },
    });
    this.policy = new nfw.CfnFirewallPolicy(this, 'Policy', {
      firewallPolicyName: `${name}-policy`,
      firewallPolicy: {
        statelessDefaultActions: ['aws:forward_to_sfe'],
        statelessFragmentDefaultActions: ['aws:forward_to_sfe'],
        statefulEngineOptions: { ruleOrder: 'STRICT_ORDER' },
        // drop_established lets the TCP handshake through so the SNI / Host can be read, then drops what no rule passed
        statefulDefaultActions: ['aws:drop_established', 'aws:alert_established'],
        statefulRuleGroupReferences: [{ resourceArn: this.ruleGroup.attrRuleGroupArn, priority: 100 }],
      },
    });
    this.alertLogGroup = new logs.LogGroup(this, 'Alerts', {
      // /aws/vendedlogs/ keeps the log delivery resource policy short (CloudWatch Logs guidance for vended logs)
      logGroupName: `/aws/vendedlogs/${name}/alerts`,
      retention: logs.RetentionDays.ONE_MONTH,
    });

    const firewallSubnets = vpc.selectSubnets({ subnetGroupName: 'firewall' }).subnets as ec2.Subnet[];
    const natFor = (az: string) => (nat.configuredGateways.find((g) => g.az === az) ?? nat.configuredGateways[0]).gatewayId;
    const endpointFor = new Map<string, string>();
    firewallSubnets.forEach((subnet, i) => {
      const fw = new nfw.CfnFirewall(this, `Firewall${i + 1}`, {
        firewallName: `${name}-${i + 1}`,
        firewallPolicyArn: this.policy.attrFirewallPolicyArn,
        vpcId: vpc.vpcId,
        subnetMappings: [{ subnetId: subnet.subnetId }],
        description: `Kiloframe NAT egress allowlist, ${subnet.availabilityZone}`,
      });
      new nfw.CfnLoggingConfiguration(this, `Logging${i + 1}`, {
        firewallArn: fw.attrFirewallArn,
        loggingConfiguration: {
          logDestinationConfigs: [
            { logType: 'ALERT', logDestinationType: 'CloudWatchLogs', logDestination: { logGroup: this.alertLogGroup.logGroupName } },
          ],
        },
      });
      this.firewalls.push(fw);
      // "<az>:<vpce-id>"
      endpointFor.set(subnet.availabilityZone, Fn.select(1, Fn.split(':', Fn.select(0, fw.attrEndpointIds))));
      subnet.addRoute('DefaultRoute', {
        routerType: ec2.RouterType.NAT_GATEWAY,
        routerId: natFor(subnet.availabilityZone),
        enablesInternetConnectivity: true,
      });
    });

    vpc.privateSubnets.forEach((subnet, i) => {
      const endpoint = endpointFor.get(subnet.availabilityZone);
      if (!endpoint) throw new Error(`no firewall subnet in ${subnet.availabilityZone}`);
      // The NAT provider's route: same logical ID, only its target changes (an in-place route update)
      const route = subnet.node.findChild('DefaultRoute') as ec2.CfnRoute;
      route.natGatewayId = undefined;
      route.vpcEndpointId = endpoint;
      for (const pub of vpc.publicSubnets as ec2.PublicSubnet[]) {
        pub.addRoute(`ReturnToPrivate${i + 1}`, {
          routerType: ec2.RouterType.VPC_ENDPOINT,
          routerId: endpoint,
          destinationCidrBlock: subnet.ipv4CidrBlock,
        });
      }
    });
  }
}
