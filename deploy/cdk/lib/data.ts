import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import type { KiloframeConfig } from './config.ts';
import type { Network } from './network.ts';

/** Data-plane actions only: denying control-plane calls to outside callers would also lock out CloudFormation. */
const TABLE_DATA_ACTIONS = [
  'dynamodb:BatchGetItem',
  'dynamodb:BatchWriteItem',
  'dynamodb:ConditionCheckItem',
  'dynamodb:DeleteItem',
  'dynamodb:GetItem',
  'dynamodb:PartiQLDelete',
  'dynamodb:PartiQLInsert',
  'dynamodb:PartiQLSelect',
  'dynamodb:PartiQLUpdate',
  'dynamodb:PutItem',
  'dynamodb:Query',
  'dynamodb:Scan',
  'dynamodb:UpdateItem',
  'dynamodb:ExportTableToPointInTime',
  // Not dynamodb:ImportTable: it creates a new table, and a table's resource policy rejects it as an invalid action
];

/** Object-level S3 actions (plus listing); bucket configuration stays manageable by CloudFormation. */
export const BUCKET_DATA_ACTIONS = ['s3:GetObject*', 's3:PutObject*', 's3:DeleteObject*', 's3:ListBucket*', 's3:RestoreObject'];

/** Lifecycle tag the server sets on objects that expire after a day (per-project exports under p/<projectId>/exports/). */
export const EXPIRE_TAG = { key: 'kiloframe:expire', value: '1d' };

/**
 * Single DynamoDB table and the S3 buckets:
 *   main      - project media (p/<projectId>/...), reachable only through the VPC gateway endpoint and this distribution's OAC
 *   frontend  - built web app, served by CloudFront (OAC)
 *   outbound  - SaaS reference images: written by one role, read by the SaaS through presigned URLs, deleted after a day
 */
export class Data extends Construct {
  readonly table: dynamodb.TableV2;
  readonly mainBucket: s3.Bucket;
  readonly frontendBucket: s3.Bucket;
  readonly outboundBucket: s3.Bucket;

  constructor(
    scope: Construct,
    id: string,
    private readonly cfg: KiloframeConfig,
    private readonly network: Network,
  ) {
    super(scope, id);
    const vpceDeny = (vpceId: string) => {
      const c: Record<string, Record<string, unknown>> = { StringNotEquals: { 'aws:SourceVpce': vpceId } };
      if (cfg.opsRoleArn) c.ArnNotEquals = { 'aws:PrincipalArn': cfg.opsRoleArn };
      return c;
    };

    this.table = new dynamodb.TableV2(this, 'Table', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      // The repository's indexes (server/src/repo/dynamo.ts): GSI1 = an item's main parent (a project's tasks, a user's
      // projects), GSI2 = a second one (a workflow's tasks and chats, a task's assets), GSI3 = a third (a chat's tasks,
      // a user's chats); sort keys start with the zero-padded creation time
      globalSecondaryIndexes: (['GSI1', 'GSI2', 'GSI3'] as const).map((indexName) => ({
        indexName,
        partitionKey: { name: `${indexName}PK`, type: dynamodb.AttributeType.STRING },
        sortKey: { name: `${indexName}SK`, type: dynamodb.AttributeType.STRING },
      })),
      billing: dynamodb.Billing.onDemand(),
      // Epoch seconds: sessions, semaphore places, tool tokens (DynamoDB deletes them some time after)
      timeToLiveAttribute: 'expiresAt',
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
      resourcePolicy: new iam.PolicyDocument({
        statements: [
          new iam.PolicyStatement({
            sid: 'DenyOutsideVpcEndpoint',
            effect: iam.Effect.DENY,
            principals: [new iam.AnyPrincipal()],
            actions: TABLE_DATA_ACTIONS,
            resources: ['*'], // the table's own ARN would be a circular reference
            conditions: vpceDeny(network.dynamoEndpoint.vpcEndpointId),
          }),
        ],
      }),
    });

    const common = {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
    } satisfies s3.BucketProps;

    this.mainBucket = new s3.Bucket(this, 'MainBucket', {
      ...common,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        { id: 'exports-1d', prefix: 'exports/', expiration: Duration.days(1) },
        { id: 'tagged-1d', tagFilters: { [EXPIRE_TAG.key]: EXPIRE_TAG.value }, expiration: Duration.days(1) },
        { id: 'abort-multipart', abortIncompleteMultipartUploadAfter: Duration.days(1) },
      ],
    });
    // S3 -> EventBridge for the upload ingest Lambda, set natively (no notification custom resource)
    (this.mainBucket.node.defaultChild as s3.CfnBucket).notificationConfiguration = {
      eventBridgeConfiguration: { eventBridgeEnabled: true },
    };

    this.frontendBucket = new s3.Bucket(this, 'FrontendBucket', { ...common, removalPolicy: RemovalPolicy.RETAIN });

    this.outboundBucket = new s3.Bucket(this, 'OutboundBucket', {
      ...common,
      removalPolicy: RemovalPolicy.DESTROY,
      lifecycleRules: [{ id: 'expire-1d', expiration: Duration.days(1), abortIncompleteMultipartUploadAfter: Duration.days(1) }],
    });
  }

  /**
   * Main bucket: deny object access unless it arrives through this VPC's S3 gateway endpoint or from this distribution (OAC).
   * The OAC allow statement itself is added by the CloudFront origin.
   */
  restrictMainBucket(distributionArn: string) {
    const conditions: Record<string, Record<string, unknown>> = {
      StringNotEquals: { 'aws:SourceVpce': this.network.s3Endpoint.vpcEndpointId },
      StringNotEqualsIfExists: { 'aws:SourceArn': distributionArn },
    };
    if (this.cfg.opsRoleArn) conditions.ArnNotEquals = { 'aws:PrincipalArn': this.cfg.opsRoleArn };
    const sm = this.cfg.sagemakerRoleArns;
    if (sm.length) {
      // External SageMaker Endpoints (not in this VPC) read job inputs and write outputs / progress under their prefixes:
      // the deny below does not cover those prefixes for those roles, and they get nothing else of the bucket
      const smObjects = this.cfg.sagemakerPrefixes.map((p) => this.mainBucket.arnForObjects(`${p}/*`));
      this.mainBucket.addToResourcePolicy(
        new iam.PolicyStatement({
          sid: 'SageMakerEndpointsObjects',
          principals: sm.map((a) => new iam.ArnPrincipal(a)),
          actions: ['s3:GetObject', 's3:PutObject', 's3:AbortMultipartUpload', 's3:ListMultipartUploadParts'],
          resources: smObjects,
        }),
      );
      this.mainBucket.addToResourcePolicy(
        new iam.PolicyStatement({
          sid: 'DenySageMakerRolesOutsidePrefixes',
          effect: iam.Effect.DENY,
          principals: [new iam.AnyPrincipal()],
          actions: BUCKET_DATA_ACTIONS,
          notResources: smObjects,
          conditions: { ArnEquals: { 'aws:PrincipalArn': sm } },
        }),
      );
      conditions.ArnNotEquals = { 'aws:PrincipalArn': [...(this.cfg.opsRoleArn ? [this.cfg.opsRoleArn] : []), ...sm] };
    }
    this.mainBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: 'DenyOutsideVpcEndpointAndCloudFront',
        effect: iam.Effect.DENY,
        principals: [new iam.AnyPrincipal()],
        actions: BUCKET_DATA_ACTIONS,
        resources: [this.mainBucket.bucketArn, this.mainBucket.arnForObjects('*')],
        conditions,
      }),
    );
  }

  /** Outbound bucket: only `writer` may put objects. Reads are presigned by the writer, so no VPC condition on reads. */
  restrictOutboundWriter(writer: iam.IRole) {
    this.outboundBucket.grantPut(writer);
    this.outboundBucket.grantRead(writer); // presigned GET URLs are signed with the writer's credentials
    this.outboundBucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: 'DenyWriteExceptWriterRole',
        effect: iam.Effect.DENY,
        principals: [new iam.AnyPrincipal()],
        actions: ['s3:PutObject*', 's3:DeleteObject*'],
        resources: [this.outboundBucket.arnForObjects('*')],
        conditions: { ArnNotEquals: { 'aws:PrincipalArn': writer.roleArn } },
      }),
    );
  }
}
