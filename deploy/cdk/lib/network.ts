import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';
import type { InterfaceEndpointName, KiloframeConfig } from './config.ts';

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
 */
export class Network extends Construct {
  readonly vpc: ec2.Vpc;
  readonly s3Endpoint: ec2.GatewayVpcEndpoint;
  readonly dynamoEndpoint: ec2.GatewayVpcEndpoint;
  /** The configured interface endpoints, by name */
  readonly interfaceEndpoints: Partial<Record<InterfaceEndpointName, ec2.InterfaceVpcEndpoint>> = {};
  readonly privateSubnets: ec2.SubnetSelection = { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS };
  readonly isolatedSubnets: ec2.SubnetSelection = { subnetType: ec2.SubnetType.PRIVATE_ISOLATED };

  constructor(scope: Construct, id: string, cfg: KiloframeConfig) {
    super(scope, id);
    this.vpc = new ec2.Vpc(this, 'Vpc', {
      ...(cfg.availabilityZones ? { availabilityZones: cfg.availabilityZones } : { maxAzs: cfg.maxAzs }),
      natGateways: cfg.natGateways,
      subnetConfiguration: [
        { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24, mapPublicIpOnLaunch: false },
        { name: 'private', subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 20 },
        { name: 'render', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 22 },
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

    // Egress allowlist (Hugging Face, SaaS vendors, web fetch): not enforced yet, see README "NAT egress allowlist".
    // shortcut: NAT egress is open; add a Network Firewall (domain-list rule group) between private subnets and NAT before production.
  }
}
