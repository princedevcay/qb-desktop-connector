import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { AwsPersistence } from "../src/aws-persistence.ts";
import { AwsKmsEnvelopeCipher, hashToken, randomToken } from "../src/crypto.ts";
import { CompanyIdSchema } from "../src/schemas.ts";
import { MemoryConnectorStore } from "../src/store.ts";

const region = process.env.AWS_REGION ?? "eu-west-1";
const stackName = process.env.STACK_NAME ?? "OpskeepQbd-pilot-synthetic";
const practiceId = process.env.PRACTICE_ID ?? "pilot-synthetic";

function getStackOutputs(): Record<string, string> {
  const raw = execFileSync(
    "aws",
    [
      "cloudformation",
      "describe-stacks",
      "--region",
      region,
      "--stack-name",
      stackName,
      "--query",
      "Stacks[0].Outputs",
      "--output",
      "json",
    ],
    { encoding: "utf8" },
  );
  const items = JSON.parse(raw) as Array<{ OutputKey: string; OutputValue: string }>;
  const map: Record<string, string> = {};
  for (const item of items) map[item.OutputKey] = item.OutputValue;
  return map;
}

async function main() {
  const [cmd, arg1, arg2] = process.argv.slice(2);
  if (!cmd || !["setup-link", "add-company", "info"].includes(cmd)) {
    console.error("Usage:");
    console.error("  npm run configure:pilot -- info");
    console.error("  npm run configure:pilot -- setup-link");
    console.error("  npm run configure:pilot -- add-company <company_id> \"<Company Name>\"");
    process.exit(1);
  }

  const out = getStackOutputs();
  const baseUrl = out.ConnectorHttpsUrl;
  const tableName = out.PracticeMetadataTableName;
  const bucket = out.EncryptedSnapshotsBucketName;
  const kmsKeyArn = out.PracticeKmsKeyArn;
  if (!baseUrl || !tableName || !bucket || !kmsKeyArn) {
    throw new Error(`Missing expected CloudFormation outputs on stack ${stackName}`);
  }

  if (cmd === "info") {
    console.log(`Practice Console:  ${baseUrl}/`);
    console.log(`Claude MCP URL:    ${baseUrl}/mcp`);
    console.log(`DynamoDB Table:    ${tableName}`);
    console.log(`Snapshots Bucket:  ${bucket}`);
    console.log(`KMS Key ARN:       ${kmsKeyArn}`);
    console.log(`Windows Agent DL:  gh run download --repo princedevcay/qb-desktop-connector -n windows-agent-win-x86`);
    return;
  }

  const persistence = new AwsPersistence({ region, tableName, snapshotsBucket: bucket, practiceId });
  const cipher = new AwsKmsEnvelopeCipher({ keyId: kmsKeyArn, practiceId, region });
  const store = new MemoryConnectorStore({
    practiceId,
    cipher,
    operatorTokenHash: hashToken(randomToken(32)),
    persistence,
  });
  await store.hydrateFromAws();

  if (cmd === "setup-link") {
    const { setup_token, expires_at } = store.createSetupLink(24 * 60 * 60 * 1000);
    await store.flushToAws();
    console.log(`One-time setup link (expires ${expires_at}):`);
    console.log(`${baseUrl}/setup/${setup_token}`);
    return;
  }

  if (cmd === "add-company") {
    if (!arg1 || !arg2) {
      throw new Error('Usage: npm run configure:pilot -- add-company <company_id> "<Company Name>"');
    }
    const companyId = CompanyIdSchema.parse(arg1);
    const rec = store.registerCompany(companyId, arg2);
    await store.flushToAws();
    console.log(`Registered allow-listed company: ${rec.company_id} (${rec.company_name})`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
