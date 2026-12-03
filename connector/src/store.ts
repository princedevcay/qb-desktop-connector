import { AuditLog, type AuditEntry } from "./audit.ts";
import type { AwsPersistence } from "./aws-persistence.ts";
import { hashToken, randomToken, type EncryptedBlob, type SnapshotCipher } from "./crypto.ts";
import { CompanySnapshotSchema, type CompanySnapshot, type Permissions } from "./schemas.ts";

export interface RegisteredCompany {
  company_id: string;
  company_name: string;
  registered_at: string;
  last_synced_at: string | null;
  last_payload_sha256: string | null;
}

export interface StoredEncryptedSnapshot {
  company_id: string;
  data_as_of: string;
  payload_sha256: string;
  blob: EncryptedBlob;
}

export interface PairingCodeRecord {
  code_hash: string;
  expires_at_ms: number;
  used: boolean;
}

export interface DeviceCredentialRecord {
  device_id: string;
  device_label: string;
  token_hash: string;
  paired_at: string;
  last_heartbeat_at: string | null;
  revoked: boolean;
}

export interface OAuthAuthCodeRecord {
  code_hash: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  expires_at_ms: number;
  used: boolean;
}

export interface OAuthTokenRecord {
  access_token_hash: string;
  refresh_token_hash: string;
  client_id: string;
  access_expires_at_ms: number;
  refresh_expires_at_ms: number;
  revoked: boolean;
}

export interface SetupLinkRecord {
  token_hash: string;
  expires_at_ms: number;
  used: boolean;
}

export interface ConsoleSessionRecord {
  session_hash: string;
  csrf_token: string;
  created_at: string;
  expires_at_ms: number;
  revoked: boolean;
}

export interface StoredPasskey {
  id: string;
  public_key_b64: string;
  counter: number;
  transports?: string[];
  registered_at: string;
}

export interface WebAuthnChallengeRecord {
  challenge: string;
  purpose: "register" | "authenticate";
  setup_token_hash?: string;
  expires_at_ms: number;
  used: boolean;
}

export class MemoryConnectorStore {
  readonly practiceId: string;
  readonly cipher: SnapshotCipher;
  readonly audit: AuditLog;

  paused = false;
  pausedAt: string | null = null;
  pilotEndsAt: string | null = null;
  pilotEndedWiped = false;
  passkey: StoredPasskey | null = null;
  permissions: Permissions;
  operatorTokenHash: string;
  lastClaudeSignInAt: string | null = null;

  private readonly companies = new Map<string, RegisteredCompany>();
  private readonly snapshots = new Map<string, StoredEncryptedSnapshot>();
  private readonly pairingCodes = new Map<string, PairingCodeRecord>();
  private readonly devices = new Map<string, DeviceCredentialRecord>();
  private readonly authCodes = new Map<string, OAuthAuthCodeRecord>();
  private readonly oauthTokens = new Map<string, OAuthTokenRecord>();
  private readonly setupLinks = new Map<string, SetupLinkRecord>();
  private readonly consoleSessions = new Map<string, ConsoleSessionRecord>();
  private readonly webauthnChallenges = new Map<string, WebAuthnChallengeRecord>();
  private readonly persistence?: AwsPersistence;
  private dirty = false;
  private lastFlushedAuditLen = 0;
  disclosureAcceptedAt: string | null = null;

  constructor(opts: {
    practiceId: string;
    cipher: SnapshotCipher;
    operatorTokenHash: string;
    permissions?: Permissions;
    persistence?: AwsPersistence;
    pilotEndsAt?: string | null;
  }) {
    this.practiceId = opts.practiceId;
    this.cipher = opts.cipher;
    this.operatorTokenHash = opts.operatorTokenHash;
    this.persistence = opts.persistence;
    this.pilotEndsAt = opts.pilotEndsAt ?? null;
    this.permissions = opts.permissions ?? {
      reports: true,
      invoices_customers: true,
      bills_vendors: false,
      accounts_gl: false,
    };
    this.audit = new AuditLog();
  }

  async hydrateFromAws(): Promise<void> {
    if (!this.persistence) return;
    const saved = await this.persistence.loadPracticeState<{
      paused: boolean;
      pausedAt: string | null;
      pilotEndsAt?: string | null;
      pilotEndedWiped?: boolean;
      passkey?: StoredPasskey | null;
      permissions: Permissions;
      lastClaudeSignInAt: string | null;
      disclosureAcceptedAt: string | null;
      companies: [string, RegisteredCompany][];
      pairingCodes: [string, PairingCodeRecord][];
      devices: [string, DeviceCredentialRecord][];
      authCodes: [string, OAuthAuthCodeRecord][];
      oauthTokens: [string, OAuthTokenRecord][];
      setupLinks: [string, SetupLinkRecord][];
      consoleSessions: [string, ConsoleSessionRecord][];
      webauthnChallenges?: [string, WebAuthnChallengeRecord][];
      auditEntries: AuditEntry[];
    }>();
    if (!saved) return;
    this.paused = saved.paused;
    this.pausedAt = saved.pausedAt;
    if (saved.pilotEndsAt && !this.pilotEndsAt) this.pilotEndsAt = saved.pilotEndsAt;
    this.pilotEndedWiped = saved.pilotEndedWiped ?? false;
    this.passkey = saved.passkey ?? null;
    this.permissions = saved.permissions;
    this.lastClaudeSignInAt = saved.lastClaudeSignInAt;
    this.disclosureAcceptedAt = saved.disclosureAcceptedAt;
    this.companies.clear();
    for (const [k, v] of saved.companies) this.companies.set(k, v);
    this.pairingCodes.clear();
    for (const [k, v] of saved.pairingCodes) this.pairingCodes.set(k, v);
    this.devices.clear();
    for (const [k, v] of saved.devices) this.devices.set(k, v);
    this.authCodes.clear();
    for (const [k, v] of saved.authCodes) this.authCodes.set(k, v);
    this.oauthTokens.clear();
    for (const [k, v] of saved.oauthTokens) this.oauthTokens.set(k, v);
    this.setupLinks.clear();
    for (const [k, v] of saved.setupLinks) this.setupLinks.set(k, v);
    this.consoleSessions.clear();
    for (const [k, v] of saved.consoleSessions) this.consoleSessions.set(k, v);
    this.webauthnChallenges.clear();
    for (const [k, v] of saved.webauthnChallenges ?? []) this.webauthnChallenges.set(k, v);
    this.audit.loadEntries(saved.auditEntries ?? []);
    this.lastFlushedAuditLen = this.audit.list().length;
    this.dirty = false;
  }

  async flushToAws(): Promise<void> {
    if (!this.persistence) return;
    if (!this.dirty && this.audit.list().length === this.lastFlushedAuditLen) return;
    await this.persistence.savePracticeState({
      paused: this.paused,
      pausedAt: this.pausedAt,
      pilotEndsAt: this.pilotEndsAt,
      pilotEndedWiped: this.pilotEndedWiped,
      passkey: this.passkey,
      permissions: this.permissions,
      lastClaudeSignInAt: this.lastClaudeSignInAt,
      disclosureAcceptedAt: this.disclosureAcceptedAt,
      companies: [...this.companies.entries()],
      pairingCodes: [...this.pairingCodes.entries()],
      devices: [...this.devices.entries()],
      authCodes: [...this.authCodes.entries()],
      oauthTokens: [...this.oauthTokens.entries()],
      setupLinks: [...this.setupLinks.entries()],
      consoleSessions: [...this.consoleSessions.entries()],
      webauthnChallenges: [...this.webauthnChallenges.entries()],
      auditEntries: [...this.audit.list()],
    });
    this.lastFlushedAuditLen = this.audit.list().length;
    this.dirty = false;
  }

  // --- 14-day Pilot Expiry & Automatic Wipe (CHG-002, CTL-DATA-001) ---

  isPilotEnded(now = new Date()): boolean {
    if (this.pilotEndedWiped) return true;
    if (!this.pilotEndsAt) return false;
    return now.getTime() >= Date.parse(this.pilotEndsAt);
  }

  async enforcePilotExpiry(now = new Date()): Promise<boolean> {
    if (!this.isPilotEnded(now)) return false;
    if (this.pilotEndedWiped) return true;
    this.pilotEndedWiped = true;
    this.paused = true;
    this.pausedAt = now.toISOString();
    for (const tok of this.oauthTokens.values()) tok.revoked = true;
    for (const dev of this.devices.values()) dev.revoked = true;
    for (const sess of this.consoleSessions.values()) sess.revoked = true;
    for (const link of this.setupLinks.values()) link.used = true;
    for (const code of this.pairingCodes.values()) code.used = true;
    const companyIds = [...this.companies.keys()];
    this.snapshots.clear();
    if (this.persistence) {
      for (const cid of companyIds) {
        await this.persistence.deleteEncryptedSnapshot(cid);
      }
    }
    this.dirty = true;
    this.audit.record({ actor: "system", action: "pilot.expired_and_wiped", outcome: "allowed", now });
    return true;
  }

  // --- WebAuthn Passkey Challenge & Credential Store (CTL-AUTH-001) ---

  saveWebAuthnChallenge(
    challenge: string,
    purpose: "register" | "authenticate",
    setupToken?: string,
    now = new Date(),
  ): string {
    const id = randomToken(16);
    this.webauthnChallenges.set(id, {
      challenge,
      purpose,
      setup_token_hash: setupToken ? hashToken(setupToken) : undefined,
      expires_at_ms: now.getTime() + 5 * 60 * 1000,
      used: false,
    });
    this.dirty = true;
    return id;
  }

  consumeWebAuthnChallenge(id: string, purpose: "register" | "authenticate", now = new Date()): WebAuthnChallengeRecord | null {
    const rec = this.webauthnChallenges.get(id);
    if (!rec || rec.used || rec.purpose !== purpose || now.getTime() > rec.expires_at_ms) return null;
    rec.used = true;
    this.dirty = true;
    return rec;
  }

  savePasskey(passkey: StoredPasskey, now = new Date()): void {
    this.passkey = passkey;
    this.dirty = true;
    this.audit.record({ actor: "accountant", action: "passkey.registered", outcome: "allowed", now });
  }

  updatePasskeyCounter(newCounter: number): void {
    if (this.passkey) {
      this.passkey.counter = newCounter;
      this.dirty = true;
    }
  }

  // --- Company allow-list (PG-006, CTL-AUTHZ-001) ---

  registerCompany(company_id: string, company_name: string, now = new Date()): RegisteredCompany {
    const existing = this.companies.get(company_id);
    const rec: RegisteredCompany = {
      company_id,
      company_name,
      registered_at: existing?.registered_at ?? now.toISOString(),
      last_synced_at: existing?.last_synced_at ?? null,
      last_payload_sha256: existing?.last_payload_sha256 ?? null,
    };
    this.companies.set(company_id, rec);
    this.dirty = true;
    this.audit.record({
      actor: "accountant",
      action: "company.register",
      company_id,
      outcome: "allowed",
      now,
    });
    return rec;
  }

  getCompany(company_id: string): RegisteredCompany | undefined {
    return this.companies.get(company_id);
  }

  listCompanies(): RegisteredCompany[] {
    return [...this.companies.values()];
  }

  /**
   * Removes a company from the allow-list and wipes its encrypted snapshot immediately (CTL-DATA-001).
   */
  deleteCompany(company_id: string, now = new Date()): boolean {
    const existed = this.companies.delete(company_id);
    this.snapshots.delete(company_id);
    this.dirty = true;
    if (existed && this.persistence) {
      void this.persistence.deleteEncryptedSnapshot(company_id);
    }
    this.audit.record({
      actor: "accountant",
      action: "company.delete_and_wipe",
      company_id,
      outcome: existed ? "allowed" : "denied",
      reason_code: existed ? null : "not_found",
      now,
    });
    return existed;
  }

  // --- Encrypted snapshots (CTL-CRYPTO-001) ---

  async saveSnapshot(snapshot: CompanySnapshot, payloadSha256: string, now = new Date()): Promise<void> {
    const company = this.companies.get(snapshot.company_id);
    if (!company) {
      throw new Error("Company is not registered in the allow-list");
    }
    const blob = await this.cipher.encrypt(snapshot.company_id, JSON.stringify(snapshot));
    const storedObj: StoredEncryptedSnapshot = {
      company_id: snapshot.company_id,
      data_as_of: snapshot.synced_at,
      payload_sha256: payloadSha256,
      blob,
    };
    this.snapshots.set(snapshot.company_id, storedObj);
    if (this.persistence) {
      await this.persistence.putEncryptedSnapshot(storedObj);
    }
    company.last_synced_at = snapshot.synced_at;
    company.last_payload_sha256 = payloadSha256;
    company.company_name = snapshot.company_name;
    this.dirty = true;
    this.audit.record({
      actor: "windows_agent",
      action: "sync.upload",
      company_id: snapshot.company_id,
      outcome: "allowed",
      now,
    });
  }

  getRawEncryptedSnapshot(company_id: string): StoredEncryptedSnapshot | undefined {
    return this.snapshots.get(company_id);
  }

  async loadSnapshot(company_id: string): Promise<{ snapshot: CompanySnapshot; data_as_of: string } | null> {
    if (!this.companies.has(company_id)) return null;
    let stored = this.snapshots.get(company_id);
    if (!stored && this.persistence) {
      const fromS3 = await this.persistence.getEncryptedSnapshot(company_id);
      if (fromS3) {
        this.snapshots.set(company_id, fromS3);
        stored = fromS3;
      }
    }
    if (!stored) return null;
    const plaintext = await this.cipher.decrypt(company_id, stored.blob);
    const parsed = CompanySnapshotSchema.parse(JSON.parse(plaintext));
    if (parsed.company_id !== company_id) {
      throw new Error("Decrypted snapshot company_id mismatch");
    }
    return { snapshot: parsed, data_as_of: stored.data_as_of };
  }

  // --- Windows agent pairing & credentials (CTL-AUTH-002) ---

  createPairingCode(ttlMs = 10 * 60 * 1000, now = new Date()): { pairing_code: string; expires_at: string } {
    const code = randomToken(18);
    const code_hash = hashToken(code);
    const expires_at_ms = now.getTime() + ttlMs;
    this.pairingCodes.set(code_hash, { code_hash, expires_at_ms, used: false });
    this.audit.record({ actor: "accountant", action: "agent.pairing_code_created", outcome: "allowed", now });
    return { pairing_code: code, expires_at: new Date(expires_at_ms).toISOString() };
  }

  redeemPairingCode(pairingCode: string, deviceLabel: string, now = new Date()): { device_id: string; device_token: string } | null {
    const code_hash = hashToken(pairingCode);
    const rec = this.pairingCodes.get(code_hash);
    if (!rec || rec.used || now.getTime() > rec.expires_at_ms) {
      this.audit.record({ actor: "windows_agent", action: "agent.pair", outcome: "denied", reason_code: "invalid_or_expired_code", now });
      return null;
    }
    rec.used = true;
    const device_id = `dev_${randomToken(8)}`;
    const device_token = `qbd_agent_${randomToken(32)}`;
    const token_hash = hashToken(device_token);
    this.devices.set(token_hash, {
      device_id,
      device_label: deviceLabel,
      token_hash,
      paired_at: now.toISOString(),
      last_heartbeat_at: now.toISOString(),
      revoked: false,
    });
    this.audit.record({ actor: "windows_agent", action: "agent.pair", outcome: "allowed", now });
    return { device_id, device_token };
  }

  authenticateAgentToken(token: string, now = new Date()): DeviceCredentialRecord | null {
    if (this.paused) return null;
    const rec = this.devices.get(hashToken(token));
    if (!rec || rec.revoked) return null;
    rec.last_heartbeat_at = now.toISOString();
    return rec;
  }

  getLastLaptopHeartbeat(): string | null {
    let latest: string | null = null;
    for (const d of this.devices.values()) {
      if (!d.revoked && d.last_heartbeat_at && (!latest || d.last_heartbeat_at > latest)) {
        latest = d.last_heartbeat_at;
      }
    }
    return latest;
  }

  // --- OAuth 2.1 + PKCE tokens (CTL-AUTH-001, CTL-SESS-001) ---

  saveAuthCode(record: OAuthAuthCodeRecord): void {
    this.authCodes.set(record.code_hash, record);
  }

  consumeAuthCode(rawCode: string, now = new Date()): OAuthAuthCodeRecord | null {
    const rec = this.authCodes.get(hashToken(rawCode));
    if (!rec || rec.used || now.getTime() > rec.expires_at_ms) return null;
    rec.used = true;
    return rec;
  }

  saveOAuthToken(record: OAuthTokenRecord, now = new Date()): void {
    this.oauthTokens.set(record.access_token_hash, record);
    this.lastClaudeSignInAt = now.toISOString();
  }

  authenticateClaudeToken(rawToken: string, now = new Date()): OAuthTokenRecord | null {
    if (this.paused) return null;
    const rec = this.oauthTokens.get(hashToken(rawToken));
    if (!rec || rec.revoked || now.getTime() > rec.access_expires_at_ms) return null;
    return rec;
  }

  rotateRefreshToken(rawRefreshToken: string, now = new Date()): OAuthTokenRecord | null {
    if (this.paused) return null;
    const targetHash = hashToken(rawRefreshToken);
    for (const rec of this.oauthTokens.values()) {
      if (rec.refresh_token_hash === targetHash && !rec.revoked && now.getTime() <= rec.refresh_expires_at_ms) {
        rec.revoked = true;
        return rec;
      }
    }
    return null;
  }

  // --- Practice Console setup links & sessions (CTL-AUTH-001, CTL-SESS-001, CTL-FE-001) ---

  createSetupLink(ttlMs = 24 * 60 * 60 * 1000, now = new Date()): { setup_token: string; expires_at: string } {
    const setup_token = `qbd_setup_${randomToken(24)}`;
    const token_hash = hashToken(setup_token);
    const expires_at_ms = now.getTime() + ttlMs;
    this.setupLinks.set(token_hash, { token_hash, expires_at_ms, used: false });
    this.audit.record({ actor: "operator", action: "setup.link_created", outcome: "allowed", now });
    return { setup_token, expires_at: new Date(expires_at_ms).toISOString() };
  }

  isSetupLinkValid(rawToken: string, now = new Date()): boolean {
    const rec = this.setupLinks.get(hashToken(rawToken));
    return Boolean(rec && !rec.used && now.getTime() <= rec.expires_at_ms);
  }

  completeSetup(rawToken: string, now = new Date()): { session_token: string; csrf_token: string } | null {
    const rec = this.setupLinks.get(hashToken(rawToken));
    if (!rec || rec.used || now.getTime() > rec.expires_at_ms) {
      this.audit.record({ actor: "accountant", action: "setup.complete", outcome: "denied", reason_code: "invalid_or_used_setup_link", now });
      return null;
    }
    rec.used = true;
    this.disclosureAcceptedAt = now.toISOString();
    this.audit.record({ actor: "accountant", action: "setup.complete", outcome: "allowed", now });
    return this.createConsoleSession(now);
  }

  createConsoleSession(now = new Date(), ttlMs = 8 * 60 * 60 * 1000): { session_token: string; csrf_token: string } {
    const session_token = `qbd_sess_${randomToken(32)}`;
    const csrf_token = randomToken(24);
    const session_hash = hashToken(session_token);
    this.consoleSessions.set(session_hash, {
      session_hash,
      csrf_token,
      created_at: now.toISOString(),
      expires_at_ms: now.getTime() + ttlMs,
      revoked: false,
    });
    return { session_token, csrf_token };
  }

  authenticateConsoleSession(rawSessionToken: string, now = new Date()): ConsoleSessionRecord | null {
    const rec = this.consoleSessions.get(hashToken(rawSessionToken));
    if (!rec || rec.revoked || now.getTime() > rec.expires_at_ms) return null;
    return rec;
  }

  updatePermissions(next: Permissions, now = new Date()): Permissions {
    this.permissions = { ...next };
    this.audit.record({ actor: "accountant", action: "permissions.update", outcome: "allowed", now });
    return this.permissions;
  }

  // --- Emergency Pause Kill-Switch (CTL-REC-001, CTL-SESS-001) ---

  pause(actor: "accountant" | "operator", now = new Date()): void {
    this.paused = true;
    this.pausedAt = now.toISOString();
    for (const tok of this.oauthTokens.values()) tok.revoked = true;
    for (const dev of this.devices.values()) dev.revoked = true;
    for (const code of this.pairingCodes.values()) code.used = true;
    this.audit.record({ actor, action: "connector.pause_and_revoke_all", outcome: "allowed", now });
  }
}
