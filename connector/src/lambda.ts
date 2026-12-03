import { configure as serverlessExpress } from "@codegenie/serverless-express";
import crypto from "node:crypto";
import { AwsPersistence } from "./aws-persistence.ts";
import { AwsKmsEnvelopeCipher, hashToken, LocalAesGcmCipher, randomToken } from "./crypto.ts";
import { OAuthService } from "./oauth.ts";
import { createConnectorApp } from "./server.ts";
import { MemoryConnectorStore } from "./store.ts";

const region = process.env.AWS_REGION ?? "eu-west-1";
const practiceId = process.env.PRACTICE_ID ?? "pilot-synthetic";
const kmsKeyId = process.env.AWS_KMS_KEY_ID;
const tableName = process.env.AWS_TABLE_NAME;
const snapshotsBucket = process.env.AWS_SNAPSHOTS_BUCKET;
const operatorTokenHash = process.env.OPERATOR_TOKEN_HASH ?? hashToken(randomToken(32));
const pilotEndsAt = process.env.PILOT_ENDS_AT ?? null;

const cipher = kmsKeyId
  ? new AwsKmsEnvelopeCipher({ keyId: kmsKeyId, practiceId, region })
  : new LocalAesGcmCipher(crypto.randomBytes(32), practiceId);

const persistence =
  tableName && snapshotsBucket
    ? new AwsPersistence({ region, tableName, snapshotsBucket, practiceId })
    : null;

const store = new MemoryConnectorStore({
  practiceId,
  cipher,
  operatorTokenHash,
  persistence: persistence ?? undefined,
  pilotEndsAt,
});

const oauth = new OAuthService(store);

let cachedHandler: ReturnType<typeof serverlessExpress> | null = null;
let cachedBaseUrl = "";

export async function handler(event: any, context: any): Promise<any> {
  const domain = event?.requestContext?.domainName;
  const baseUrl = process.env.CONNECTOR_BASE_URL ?? (domain ? `https://${domain}` : "https://localhost");

  if (!cachedHandler || cachedBaseUrl !== baseUrl) {
    cachedBaseUrl = baseUrl;
    const app = createConnectorApp({ baseUrl, store, oauth });
    cachedHandler = serverlessExpress({ app });
  }

  // Hydrate latest practice metadata from DynamoDB before handling request
  await store.hydrateFromAws();
  try {
    return await cachedHandler(event, context);
  } finally {
    await store.flushToAws();
  }
}
