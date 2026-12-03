import crypto from "node:crypto";

export type AuditActor = "accountant" | "windows_agent" | "claude_mcp" | "operator" | "system";
export type AuditOutcome = "allowed" | "denied" | "error";

export interface AuditEntry {
  seq: number;
  timestamp: string;
  actor: AuditActor;
  action: string;
  company_id: string | null;
  outcome: AuditOutcome;
  reason_code: string | null;
  prev_hash: string;
  entry_hash: string;
}

const GENESIS_HASH = "0".repeat(64);

/**
 * Tamper-evident hash-chained activity log (CTL-LOG-001).
 * Strictly records metadata only — never financial amounts, memos, or customer/vendor names.
 */
export class AuditLog {
  private readonly entries: AuditEntry[] = [];

  record(input: {
    actor: AuditActor;
    action: string;
    company_id?: string | null;
    outcome: AuditOutcome;
    reason_code?: string | null;
    now?: Date;
  }): AuditEntry {
    const seq = this.entries.length + 1;
    const timestamp = (input.now ?? new Date()).toISOString();
    const prev_hash = this.entries.length === 0 ? GENESIS_HASH : this.entries[this.entries.length - 1]!.entry_hash;
    const company_id = input.company_id ?? null;
    const reason_code = input.reason_code ?? null;

    const payload = JSON.stringify({
      seq,
      timestamp,
      actor: input.actor,
      action: input.action,
      company_id,
      outcome: input.outcome,
      reason_code,
      prev_hash,
    });
    const entry_hash = crypto.createHash("sha256").update(payload, "utf8").digest("hex");

    const entry: AuditEntry = {
      seq,
      timestamp,
      actor: input.actor,
      action: input.action,
      company_id,
      outcome: input.outcome,
      reason_code,
      prev_hash,
      entry_hash,
    };
    this.entries.push(entry);
    return entry;
  }

  list(): readonly AuditEntry[] {
    return this.entries;
  }

  loadEntries(entries: AuditEntry[]): void {
    this.entries.length = 0;
    this.entries.push(...entries);
  }

  verifyChain(): boolean {
    let expectedPrev = GENESIS_HASH;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i]!;
      if (e.seq !== i + 1 || e.prev_hash !== expectedPrev) return false;
      const payload = JSON.stringify({
        seq: e.seq,
        timestamp: e.timestamp,
        actor: e.actor,
        action: e.action,
        company_id: e.company_id,
        outcome: e.outcome,
        reason_code: e.reason_code,
        prev_hash: e.prev_hash,
      });
      const recomputed = crypto.createHash("sha256").update(payload, "utf8").digest("hex");
      if (recomputed !== e.entry_hash) return false;
      expectedPrev = e.entry_hash;
    }
    return true;
  }

  summarize(now = new Date()): {
    last_24h: { allowed: number; denied_or_error: number };
    all_time: { allowed: number; denied_or_error: number };
    last_activity_at: string | null;
  } {
    const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
    let dAllowed = 0;
    let dFailed = 0;
    let aAllowed = 0;
    let aFailed = 0;
    for (const e of this.entries) {
      const isOk = e.outcome === "allowed";
      if (isOk) aAllowed++;
      else aFailed++;
      if (Date.parse(e.timestamp) >= cutoff) {
        if (isOk) dAllowed++;
        else dFailed++;
      }
    }
    return {
      last_24h: { allowed: dAllowed, denied_or_error: dFailed },
      all_time: { allowed: aAllowed, denied_or_error: aFailed },
      last_activity_at: this.entries.length > 0 ? this.entries[this.entries.length - 1]!.timestamp : null,
    };
  }
}
