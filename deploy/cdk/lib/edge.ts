import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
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
 * plus the Cognito user pool the API signs users in with (server/src/auth-cognito.ts): Hosted UI, authorization code
 * grant with PKCE, a confidential app client whose secret only the API reads (Secrets Manager), and the admin group.
 */
export class Edge extends Construct {
  readonly distribution: cloudfront.Distribution;
  readonly keyGroup: cloudfront.KeyGroup;
  readonly userPool: cognito.UserPool;
  readonly userPoolClient: cognito.UserPoolClient;
  readonly userPoolDomain: cognito.UserPoolDomain;
  readonly adminGroup: cognito.UserPoolGroup;
  readonly clientSecret: secretsmanager.Secret;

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
    const callbackUrls = cfg.cognitoCallbackUrls ?? [`${origin}/api/auth/callback`];
    const logoutUrls = cfg.cognitoLogoutUrls ?? [`${origin}/`];
    // Confidential client: the code exchange happens in the API, so the secret never reaches a browser, and the API
    // sends PKCE (S256) as well; a stolen authorization code is useless without both the secret and the verifier
    this.userPoolClient = this.userPool.addClient('WebClient', {
      generateSecret: true,
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls,
        logoutUrls,
      },
      supportedIdentityProviders: [cognito.UserPoolClientIdentityProvider.COGNITO],
      preventUserExistenceErrors: true,
    });
    this.userPoolDomain = this.userPool.addDomain('HostedUi', { cognitoDomain: { domainPrefix: cfg.cognitoDomainPrefix } });
    this.adminGroup = this.userPool.addGroup('AdminGroup', {
      groupName: cfg.cognitoAdminGroup,
      description: 'Kiloframe studio admins (role synced on every sign-in)',
    });
    // The client secret, read by a custom resource (DescribeUserPoolClient) at deploy time; only the API may read it
    this.clientSecret = new secretsmanager.Secret(this, 'WebClientSecret', {
      description: 'Kiloframe Cognito app client secret (API code exchange)',
      secretStringValue: this.userPoolClient.userPoolClientSecret,
    });
    this.clientSecret.grantRead(compute.api);
    // The first URL of each list is the one the API sends (it must match the app client's)
    const cognitoEnv: Record<string, string> = {
      KILOFRAME_COGNITO_USER_POOL_ID: this.userPool.userPoolId,
      KILOFRAME_COGNITO_CLIENT_ID: this.userPoolClient.userPoolClientId,
      KILOFRAME_COGNITO_DOMAIN: this.userPoolDomain.baseUrl(),
      KILOFRAME_COGNITO_REDIRECT_URI: callbackUrls[0],
      KILOFRAME_COGNITO_LOGOUT_URI: logoutUrls[0],
      KILOFRAME_COGNITO_CLIENT_SECRET_ARN: this.clientSecret.secretArn,
      KILOFRAME_COGNITO_ADMIN_GROUP: cfg.cognitoAdminGroup,
    };
    for (const [k, v] of Object.entries(cognitoEnv)) compute.api.addEnvironment(k, v);
  }
}
