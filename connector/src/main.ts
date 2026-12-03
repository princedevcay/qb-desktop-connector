import crypto from "node:crypto";
import { AwsKmsEnvelopeCipher, hashToken, LocalAesGcmCipher, randomToken } from "./crypto.ts";
import { OAuthService } from "./oauth.ts";
import { createConnectorApp } from "./server.ts";
import { MemoryConnectorStore } from "./store.ts";

const port = Number(process.env.PORT ?? 8787);
const baseUrl = process.env.CONNECTOR_BASE_URL ?? `http://127.0.0.1:${port}`;
const practiceId = process.env.PRACTICE_ID ?? "pilot-local";

const cipher = process.env.AWS_KMS_KEY_ID
  ? new AwsKmsEnvelopeCipher({
      keyId: process.env.AWS_KMS_KEY_ID,
      practiceId,
      region: process.env.AWS_REGION ?? "eu-west-1",
    })
  : new LocalAesGcmCipher(crypto.randomBytes(32), practiceId);

const operatorTokenHash = process.env.OPERATOR_TOKEN_HASH ?? hashToken(randomToken(32));

const store = new MemoryConnectorStore({
  practiceId,
  cipher,
  operatorTokenHash,
});
const oauth = new OAuthService(store);
const app = createConnectorApp({ baseUrl, store, oauth });

app.listen(port, "127.0.0.1", () => {
  console.log(`QuickBooks Desktop Connector listening on http://127.0.0.1:${port} (practice=${practiceId})`);
});
