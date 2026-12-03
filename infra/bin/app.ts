import * as cdk from "aws-cdk-lib";
import { PracticeConnectorStack } from "../lib/practice-stack.ts";

const app = new cdk.App();
const practiceId = String(app.node.tryGetContext("practiceId") ?? process.env.PRACTICE_ID ?? "pilot-synthetic");
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = "eu-west-2"; // DEC-001: UK data residency (London)

new PracticeConnectorStack(app, `OpskeepQbd-${practiceId}`, {
  practiceId,
  pilotSyntheticOnly: true,
  env: account ? { account, region } : { region },
});
