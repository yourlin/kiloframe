import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';
import type { Compute } from './compute.ts';
import type { KiloframeConfig } from './config.ts';
import type { Data } from './data.ts';

/**
 * SPA fallback for the web app, the same rule as the local server's: a path whose last segment has no file extension
 * loads index.html (react-router routes); a missing file stays a 404 / 403 from S3. Attached to the default behavior only,
 * so /api/* and /media/* keep their own responses. A distribution-wide custom error response would also rewrite their 404s.
 */
const SPA_REWRITE = `function handler(event) {
  var r = event.request;
  if (!/\\.[a-z0-9]+$/i.test(r.uri)) r.uri = '/index.html';
  return r;
}`;

/**
 * One CloudFront distribution:
 *   /*       web app bucket (OAC)
 *   /api/*   VPC origin -> internal ALB -> API Lambda; no caching, every viewer header (Host, Cookie, Authorization) forwarded
 *   /media/* main bucket (OAC, read + write), signed cookies required; S3 key = "media/" + BlobStore key
 * plus the Cognito user pool the API signs users in with.
 */
export class Edge extends Construct {
  readonly distribution: cloudfront.Distribution;
  readonly keyGroup: cloudfront.KeyGroup;
  readonly userPool: cognito.UserPool;
  readonly userPoolClient: cognito.UserPoolClient;
  readonly userPoolDomain?: cognito.UserPoolDomain;

  constructor(scope: Construct, id: string, cfg: KiloframeConfig, data: Data, compute: Compute, webAclArn: string | undefined) {
    super(scope, id);

    const publicKey = new cloudfront.PublicKey(this, 'MediaPublicKey', {
      encodedKey: cfg.mediaPublicKeyPem,
      comment: 'Kiloframe /media/* signed cookies',
    });
    this.keyGroup = new cloudfront.KeyGroup(this, 'MediaKeyGroup', { items: [publicKey] });

    const mediaHeaders = new cloudfront.ResponseHeadersPolicy(this, 'MediaHeaders', {
      comment: 'Kiloframe /media/*: never sniff, never run as a page',
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        contentSecurityPolicy: { contentSecurityPolicy: 'sandbox', override: true },
      },
    });

    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: 'Kiloframe',
      domainNames: cfg.domainName ? [cfg.domainName] : undefined,
      certificate: cfg.certificateArn ? acm.Certificate.fromCertificateArn(this, 'Cert', cfg.certificateArn) : undefined,
      minimumProtocolVersion: cfg.certificateArn ? cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021 : undefined,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      webAclId: webAclArn,
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(data.frontendBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        functionAssociations: [
          {
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
            function: new cloudfront.Function(this, 'SpaRewrite', {
              code: cloudfront.FunctionCode.fromInline(SPA_REWRITE),
              runtime: cloudfront.FunctionRuntime.JS_2_0,
            }),
          },
        ],
      },
      additionalBehaviors: {
        '/api/*': {
          origin: origins.VpcOrigin.withApplicationLoadBalancer(compute.alb, {
            protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
            readTimeout: Duration.seconds(60),
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          // All viewer headers, cookies and query strings (Authorization included), and the viewer's Host: the API checks
          // Host and Origin against KILOFRAME_ALLOWED_HOSTS (below). CloudFront only accepts Hosts of this distribution.
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
        },
        '/media/*': {
          origin: origins.S3BucketOrigin.withOriginAccessControl(data.mainBucket, {
            originAccessLevels: [cloudfront.AccessLevel.READ, cloudfront.AccessLevel.WRITE],
          }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL, // PUT uploads
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy: mediaHeaders,
          trustedKeyGroups: [this.keyGroup],
        },
      },
    });
    data.restrictMainBucket(this.distribution.distributionArn);

    // ---- Cognito (cloud-mode sign-in)
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      selfSignUpEnabled: false,
      signInAliases: { username: true, email: true },
      passwordPolicy: { minLength: 12, requireSymbols: false },
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: { sms: false, otp: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const publicHost = cfg.domainName ?? this.distribution.distributionDomainName;
    const origin = `https://${publicHost}`;
    // Host values the API accepts: the public host (forwarded by /api/*) and the internal ALB's name (in-VPC callers such
    // as the agent's tool bridge, KILOFRAME_AGENT_API_URL)
    compute.api.addEnvironment('KILOFRAME_ALLOWED_HOSTS', `${publicHost},${compute.alb.loadBalancerDnsName}`);
    this.userPoolClient = this.userPool.addClient('WebClient', {
      generateSecret: true, // confidential client: the API does the code exchange
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: cfg.cognitoCallbackUrls ?? [`${origin}/api/auth/callback`],
        logoutUrls: cfg.cognitoLogoutUrls ?? [`${origin}/`],
      },
      preventUserExistenceErrors: true,
    });
    if (cfg.cognitoDomainPrefix) {
      this.userPoolDomain = this.userPool.addDomain('HostedUi', { cognitoDomain: { domainPrefix: cfg.cognitoDomainPrefix } });
    }
  }
}
