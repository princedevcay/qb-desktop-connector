import * as cdk from "aws-cdk-lib";
import { PracticeConnectorStack } from "../lib/practice-stack.ts";

const app = new cdk.App();
const practiceId = String(app.node.tryGetContext("practiceId") ?? process.env.PRACTICE_ID ?? "pilot-synthetic");
const pilotEndsAt = app.node.tryGetContext("pilotEndsAt") ?? process.env.PILOT_ENDS_AT;
const operatorTokenHash = app.node.tryGetContext("operatorTokenHash") ?? process.env.OPERATOR_TOKEN_HASH;
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = "eu-west-1"; // DEC-001 / CHG-001: AWS Ireland (allowed by Org SCP & bootstrapped)

new PracticeConnectorStack(app, `OpskeepQbd-${practiceId}`, {
  practiceId,
  pilotSyntheticOnly: practiceId === "pilot-synthetic",
  pilotEndsAt: pilotEndsAt ? String(pilotEndsAt) : undefined,
  operatorTokenHash: operatorTokenHash ? String(operatorTokenHash) : undefined,
  env: account ? { account, region } : { region },
});
