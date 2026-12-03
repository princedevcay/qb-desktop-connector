import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { PracticeConnectorStack } from "../lib/practice-stack.ts";

describe("PracticeConnectorStack (AWS eu-west-1)", () => {
  const app = new cdk.App();
  const stack = new PracticeConnectorStack(app, "OpskeepQbd-pilot-test", {
    practiceId: "pilot-test",
    pilotSyntheticOnly: true,
    env: { account: "111122223333", region: "eu-west-1" },
  });
  const template = Template.fromStack(stack);

  it("DEC-001 / CHG-001: targets eu-west-1 (Ireland)", () => {
    assert.equal(stack.region, "eu-west-1");
  });

  it("CTL-CRYPTO-001: provisions dedicated KMS key with key rotation enabled", () => {
    template.hasResourceProperties("AWS::KMS::Key", {
      EnableKeyRotation: true,
    });
  });

  it("CTL-REC-001 & CTL-CONFIG-001: DynamoDB table uses customer-managed KMS and PITR", () => {
    template.hasResourceProperties("AWS::DynamoDB::Table", {
      SSESpecification: { SSEEnabled: true, SSEType: "KMS" },
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
    });
  });

  it("CTL-CONFIG-001: S3 snapshot bucket blocks all public access and enforces TLS", () => {
    template.hasResourceProperties("AWS::S3::Bucket", {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      BucketEncryption: {
        ServerSideEncryptionConfiguration: Match.arrayWith([
          Match.objectLike({
            ServerSideEncryptionByDefault: Match.objectLike({
              SSEAlgorithm: "aws:kms",
            }),
          }),
        ]),
      },
    });
    template.hasResourceProperties("AWS::S3::BucketPolicy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: "Deny",
            Condition: { Bool: { "aws:SecureTransport": "false" } },
          }),
        ]),
      },
    });
  });

  it("CMP-001 & CMP-002: provisions Node.js 22 Lambda and HTTPS API Gateway", () => {
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
      Handler: "index.handler",
    });
    template.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      ProtocolType: "HTTP",
    });
  });
});
