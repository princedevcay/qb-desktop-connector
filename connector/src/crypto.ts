import crypto from "node:crypto";
import { DecryptCommand, GenerateDataKeyCommand, KMSClient } from "@aws-sdk/client-kms";

export interface EncryptedBlob {
  alg: "AES-256-GCM";
  iv_b64: string;
  tag_b64: string;
  ciphertext_b64: string;
  encrypted_data_key_b64?: string;
}

export interface SnapshotCipher {
  encrypt(companyId: string, plaintextUtf8: string): Promise<EncryptedBlob>;
  decrypt(companyId: string, blob: EncryptedBlob): Promise<string>;
}

function buildAad(practiceId: string, companyId: string): Buffer {
  return Buffer.from(`qb-desktop-connector:v1:${practiceId}:${companyId}`, "utf8");
}

/**
 * Local AES-256-GCM cipher with per-company AAD binding (for dev/tests).
 * Moving ciphertext to a different company_id context fails authentication (CTL-CRYPTO-001).
 */
export class LocalAesGcmCipher implements SnapshotCipher {
  private readonly key: Buffer;
  private readonly practiceId: string;

  constructor(key32Bytes: Buffer, practiceId = "pilot-local") {
    if (key32Bytes.length !== 32) {
      throw new Error("LocalAesGcmCipher requires a 32-byte key");
    }
    this.key = Buffer.from(key32Bytes);
    this.practiceId = practiceId;
  }

  async encrypt(companyId: string, plaintextUtf8: string): Promise<EncryptedBlob> {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(buildAad(this.practiceId, companyId));
    const encrypted = Buffer.concat([cipher.update(plaintextUtf8, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      alg: "AES-256-GCM",
      iv_b64: iv.toString("base64"),
      tag_b64: tag.toString("base64"),
      ciphertext_b64: encrypted.toString("base64"),
    };
  }

  async decrypt(companyId: string, blob: EncryptedBlob): Promise<string> {
    if (blob.alg !== "AES-256-GCM") {
      throw new Error("Unsupported cipher algorithm");
    }
    const iv = Buffer.from(blob.iv_b64, "base64");
    const tag = Buffer.from(blob.tag_b64, "base64");
    const ciphertext = Buffer.from(blob.ciphertext_b64, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.key, iv);
    decipher.setAAD(buildAad(this.practiceId, companyId));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString("utf8");
  }
}

/**
 * AWS KMS envelope encryption (eu-west-2 per DEC-001, CTL-CRYPTO-001).
 * Uses KMS EncryptionContext + AES-256-GCM AAD both bound to practice_id + company_id.
 */
export class AwsKmsEnvelopeCipher implements SnapshotCipher {
  private readonly kms: KMSClient;
  private readonly keyId: string;
  private readonly practiceId: string;

  constructor(opts: { keyId: string; practiceId: string; region?: string }) {
    this.kms = new KMSClient({ region: opts.region ?? "eu-west-2" });
    this.keyId = opts.keyId;
    this.practiceId = opts.practiceId;
  }

  async encrypt(companyId: string, plaintextUtf8: string): Promise<EncryptedBlob> {
    const { Plaintext, CiphertextBlob } = await this.kms.send(
      new GenerateDataKeyCommand({
        KeyId: this.keyId,
        KeySpec: "AES_256",
        EncryptionContext: {
          practice_id: this.practiceId,
          company_id: companyId,
        },
      }),
    );
    if (!Plaintext || !CiphertextBlob) {
      throw new Error("KMS failed to generate data key");
    }
    const dataKey = Buffer.from(Plaintext);
    try {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", dataKey, iv);
      cipher.setAAD(buildAad(this.practiceId, companyId));
      const encrypted = Buffer.concat([cipher.update(plaintextUtf8, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return {
        alg: "AES-256-GCM",
        iv_b64: iv.toString("base64"),
        tag_b64: tag.toString("base64"),
        ciphertext_b64: encrypted.toString("base64"),
        encrypted_data_key_b64: Buffer.from(CiphertextBlob).toString("base64"),
      };
    } finally {
      dataKey.fill(0);
    }
  }

  async decrypt(companyId: string, blob: EncryptedBlob): Promise<string> {
    if (blob.alg !== "AES-256-GCM" || !blob.encrypted_data_key_b64) {
      throw new Error("Invalid KMS encrypted snapshot");
    }
    const { Plaintext } = await this.kms.send(
      new DecryptCommand({
        KeyId: this.keyId,
        CiphertextBlob: Buffer.from(blob.encrypted_data_key_b64, "base64"),
        EncryptionContext: {
          practice_id: this.practiceId,
          company_id: companyId,
        },
      }),
    );
    if (!Plaintext) {
      throw new Error("KMS failed to decrypt data key");
    }
    const dataKey = Buffer.from(Plaintext);
    try {
      const iv = Buffer.from(blob.iv_b64, "base64");
      const tag = Buffer.from(blob.tag_b64, "base64");
      const ciphertext = Buffer.from(blob.ciphertext_b64, "base64");
      const decipher = crypto.createDecipheriv("aes-256-gcm", dataKey, iv);
      decipher.setAAD(buildAad(this.practiceId, companyId));
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return plaintext.toString("utf8");
    } finally {
      dataKey.fill(0);
    }
  }
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyTokenHash(token: string, expectedHexHash: string): boolean {
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(expectedHexHash, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sha256Hex(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  const computed = crypto.createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(expectedChallenge, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
