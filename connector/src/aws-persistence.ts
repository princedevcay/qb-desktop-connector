import { DeleteItemCommand, DynamoDBClient, GetItemCommand, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { StoredEncryptedSnapshot } from "./store.ts";

export interface AwsBackingOptions {
  region: string;
  tableName: string;
  snapshotsBucket: string;
  practiceId: string;
}

/**
 * Persists practice metadata in KMS-encrypted DynamoDB and encrypted company snapshots in S3 (CMP-004, CTL-CRYPTO-001).
 */
export class AwsPersistence {
  private readonly ddb: DynamoDBClient;
  private readonly s3: S3Client;
  private readonly tableName: string;
  private readonly bucket: string;
  private readonly practiceId: string;

  constructor(opts: AwsBackingOptions) {
    this.ddb = new DynamoDBClient({ region: opts.region });
    this.s3 = new S3Client({ region: opts.region });
    this.tableName = opts.tableName;
    this.bucket = opts.snapshotsBucket;
    this.practiceId = opts.practiceId;
  }

  async loadPracticeState<T>(): Promise<T | null> {
    const res = await this.ddb.send(
      new GetItemCommand({
        TableName: this.tableName,
        Key: { pk: { S: `PRACTICE#${this.practiceId}` }, sk: { S: "STATE" } },
        ConsistentRead: true,
      }),
    );
    const raw = res.Item?.state_json?.S;
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async savePracticeState(state: unknown): Promise<void> {
    await this.ddb.send(
      new PutItemCommand({
        TableName: this.tableName,
        Item: {
          pk: { S: `PRACTICE#${this.practiceId}` },
          sk: { S: "STATE" },
          state_json: { S: JSON.stringify(state) },
          updated_at: { S: new Date().toISOString() },
        },
      }),
    );
  }

  async putEncryptedSnapshot(snapshot: StoredEncryptedSnapshot): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: `snapshots/${this.practiceId}/${snapshot.company_id}.enc.json`,
        Body: JSON.stringify(snapshot),
        ContentType: "application/json",
      }),
    );
  }

  async getEncryptedSnapshot(companyId: string): Promise<StoredEncryptedSnapshot | null> {
    try {
      const res = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: `snapshots/${this.practiceId}/${companyId}.enc.json`,
        }),
      );
      const body = await res.Body?.transformToString("utf8");
      return body ? (JSON.parse(body) as StoredEncryptedSnapshot) : null;
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      if (name === "NoSuchKey" || name === "NotFound") return null;
      throw err;
    }
  }

  async deleteEncryptedSnapshot(companyId: string): Promise<void> {
    await this.s3.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: `snapshots/${this.practiceId}/${companyId}.enc.json`,
      }),
    );
  }

  async clearPracticeState(): Promise<void> {
    await this.ddb.send(
      new DeleteItemCommand({
        TableName: this.tableName,
        Key: { pk: { S: `PRACTICE#${this.practiceId}` }, sk: { S: "STATE" } },
      }),
    );
  }
}
