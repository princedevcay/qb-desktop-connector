import path from "node:path";
import { fileURLToPath } from "node:url";
import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as kms from "aws-cdk-lib/aws-kms";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface PracticeConnectorStackProps extends cdk.StackProps {
  practiceId: string;
  pilotSyntheticOnly?: boolean;
  operatorTokenHash?: string;
  pilotEndsAt?: string;
}

/**
 * Isolated per-practice AWS infrastructure in eu-west-1 (Ireland) per DEC-001 / CHG-001.
 * Provisions:
 *  - Dedicated customer-managed KMS key with annual rotation (CMP-005, CTL-CRYPTO-001)
 *  - Private KMS-encrypted DynamoDB metadata & audit store with PITR (CMP-004, CTL-REC-001)
 *  - Private KMS-encrypted S3 snapshot bucket with BlockPublicAccess + TLS-only (CMP-004, CTL-CONFIG-001)
 *  - Least-privilege runtime IAM role scoped strictly to this practice's resources (TB-005)
 *  - Node.js 22 Lambda + API Gateway HTTP API (HTTPS) serving MCP, Sync API & Practice Console (CMP-001, CMP-002)
 */
export class PracticeConnectorStack extends cdk.Stack {
  readonly kmsKey: kms.Key;
  readonly metadataTable: dynamodb.Table;
  readonly snapshotsBucket: s3.Bucket;
  readonly runtimeRole: iam.Role;
  readonly connectorFn: lambda.Function;
  readonly httpApi: apigwv2.HttpApi;

  constructor(scope: Construct, id: string, props: PracticeConnectorStackProps) {
    super(scope, id, props);

    const isPilot = props.pilotSyntheticOnly ?? true;
    const removalPolicy = isPilot ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN;

    this.kmsKey = new kms.Key(this, "PracticeKmsKey", {
      alias: `alias/opskeep-qbd-${props.practiceId}`,
      description: `Dedicated KMS key for QuickBooks Desktop Connector practice ${props.practiceId}`,
      enableKeyRotation: true,
      pendingWindow: cdk.Duration.days(7),
      removalPolicy,
    });

    this.metadataTable = new dynamodb.Table(this, "PracticeMetadataTable", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.CUSTOMER_MANAGED,
      encryptionKey: this.kmsKey,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      timeToLiveAttribute: "expires_at",
      removalPolicy,
    });

    this.snapshotsBucket = new s3.Bucket(this, "EncryptedSnapshotsBucket", {
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: this.kmsKey,
      bucketKeyEnabled: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: false,
      removalPolicy,
      autoDeleteObjects: isPilot,
    });

    this.runtimeRole = new iam.Role(this, "ConnectorRuntimeRole", {
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
      description: `Least-privilege runtime role for QuickBooks Desktop Connector practice ${props.practiceId}`,
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSLambdaBasicExecutionRole"),
      ],
    });

    this.kmsKey.grantEncryptDecrypt(this.runtimeRole);
    this.metadataTable.grantReadWriteData(this.runtimeRole);
    this.snapshotsBucket.grantReadWrite(this.runtimeRole);

    const logGroup = new logs.LogGroup(this, "ConnectorLogGroup", {
      retention: logs.RetentionDays.THREE_MONTHS,
      removalPolicy,
    });

    const lambdaBundleDir = path.resolve(__dirname, "../../connector/dist-lambda");
    this.connectorFn = new lambda.Function(this, "ConnectorFunction", {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(lambdaBundleDir),
      role: this.runtimeRole,
      memorySize: 512,
      timeout: cdk.Duration.seconds(30),
      logGroup,
      environment: {
        PRACTICE_ID: props.practiceId,
        AWS_KMS_KEY_ID: this.kmsKey.keyId,
        AWS_TABLE_NAME: this.metadataTable.tableName,
        AWS_SNAPSHOTS_BUCKET: this.snapshotsBucket.bucketName,
        ...(props.operatorTokenHash ? { OPERATOR_TOKEN_HASH: props.operatorTokenHash } : {}),
        ...(props.pilotEndsAt ? { PILOT_ENDS_AT: props.pilotEndsAt } : {}),
      },
    });

    this.httpApi = new apigwv2.HttpApi(this, "ConnectorHttpApi", {
      apiName: `opskeep-qbd-${props.practiceId}`,
      description: `HTTPS MCP, Sync API, and Practice Console endpoint for ${props.practiceId}`,
      defaultIntegration: new HttpLambdaIntegration("ConnectorLambdaIntegration", this.connectorFn),
    });

    cdk.Tags.of(this).add("Project", "qb-desktop-connector");
    cdk.Tags.of(this).add("PracticeId", props.practiceId);
    cdk.Tags.of(this).add("Scope", isPilot ? "pilot-synthetic-only" : "production");

    new cdk.CfnOutput(this, "ConnectorHttpsUrl", { value: this.httpApi.apiEndpoint });
    new cdk.CfnOutput(this, "PracticeKmsKeyArn", { value: this.kmsKey.keyArn });
    new cdk.CfnOutput(this, "PracticeMetadataTableName", { value: this.metadataTable.tableName });
    new cdk.CfnOutput(this, "EncryptedSnapshotsBucketName", { value: this.snapshotsBucket.bucketName });
  }
}
