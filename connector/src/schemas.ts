import { z } from "zod";

export const MAX_PAGE_SIZE = 100;
export const MAX_SYNC_PAYLOAD_BYTES = 25 * 1024 * 1024; // 25 MB compressed/JSON ceiling (CTL-API-001, CTL-FILE-001)
export const STALE_THRESHOLD_MINUTES = 24 * 60; // 24 hours default stale indicator

export const PermissionGroupSchema = z.enum([
  "reports",
  "invoices_customers",
  "bills_vendors",
  "accounts_gl",
]);
export type PermissionGroup = z.infer<typeof PermissionGroupSchema>;

export const PermissionsSchema = z.object({
  reports: z.boolean().default(true),
  invoices_customers: z.boolean().default(true),
  bills_vendors: z.boolean().default(false),
  accounts_gl: z.boolean().default(false),
});
export type Permissions = z.infer<typeof PermissionsSchema>;

export const CompanyIdSchema = z
  .string()
  .min(3)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, "company_id must be alphanumeric, dash, or underscore");

export const AccountRecordSchema = z.object({
  list_id: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  full_name: z.string().min(1).max(300),
  account_type: z.string().min(1).max(80),
  account_number: z.string().max(40).optional(),
  is_active: z.boolean().default(true),
  balance: z.number(),
  currency: z.string().max(10).default("GBP"),
});

export const CustomerRecordSchema = z.object({
  list_id: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  company_name: z.string().max(200).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(60).optional(),
  is_active: z.boolean().default(true),
  balance: z.number(),
  total_balance: z.number().optional(),
});

export const VendorRecordSchema = z.object({
  list_id: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  company_name: z.string().max(200).optional(),
  email: z.string().max(200).optional(),
  phone: z.string().max(60).optional(),
  is_active: z.boolean().default(true),
  balance: z.number(),
});

export const LineItemSchema = z.object({
  description: z.string().max(1000).optional(),
  item_name: z.string().max(200).optional(),
  account_name: z.string().max(200).optional(),
  quantity: z.number().optional(),
  rate: z.number().optional(),
  amount: z.number(),
});

export const InvoiceRecordSchema = z.object({
  txn_id: z.string().min(1).max(64),
  ref_number: z.string().max(64).optional(),
  customer_id: z.string().min(1).max(64),
  customer_name: z.string().min(1).max(200),
  txn_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  subtotal: z.number(),
  tax_amount: z.number().default(0),
  total_amount: z.number(),
  balance_remaining: z.number(),
  is_paid: z.boolean(),
  memo: z.string().max(2000).optional(),
  lines: z.array(LineItemSchema).max(500).default([]),
});

export const BillRecordSchema = z.object({
  txn_id: z.string().min(1).max(64),
  ref_number: z.string().max(64).optional(),
  vendor_id: z.string().min(1).max(64),
  vendor_name: z.string().min(1).max(200),
  txn_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  amount_due: z.number(),
  open_amount: z.number(),
  is_paid: z.boolean(),
  memo: z.string().max(2000).optional(),
  lines: z.array(LineItemSchema).max(500).default([]),
});

export const JournalEntryLineSchema = z.object({
  account_name: z.string().min(1).max(200),
  type: z.enum(["debit", "credit"]),
  amount: z.number(),
  memo: z.string().max(1000).optional(),
  entity_name: z.string().max(200).optional(),
});

export const JournalEntryRecordSchema = z.object({
  txn_id: z.string().min(1).max(64),
  ref_number: z.string().max(64).optional(),
  txn_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  memo: z.string().max(2000).optional(),
  lines: z.array(JournalEntryLineSchema).max(500).default([]),
});

export const ReportRowSchema = z.object({
  label: z.string().max(300),
  section: z.string().max(200).optional(),
  values: z.record(z.string().max(80), z.union([z.number(), z.string().max(200)])),
});

export const ReportSnapshotSchema = z.object({
  report_type: z.enum([
    "profit_and_loss",
    "balance_sheet",
    "general_ledger",
    "ar_aging",
    "ap_aging",
    "trial_balance",
  ]),
  period_label: z.string().min(1).max(80),
  from_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().max(10).default("GBP"),
  rows: z.array(ReportRowSchema).max(5000),
  summary: z.record(z.string().max(80), z.number()).default({}),
});

export const CompanySnapshotSchema = z.object({
  schema_version: z.literal("1.0"),
  company_id: CompanyIdSchema,
  company_name: z.string().min(1).max(200),
  qb_version: z.string().max(80).default("QuickBooks Premier 2020 Accountant"),
  synced_at: z.string().datetime({ offset: true }),
  currency: z.string().max(10).default("GBP"),
  accounts: z.array(AccountRecordSchema).max(10000).default([]),
  customers: z.array(CustomerRecordSchema).max(50000).default([]),
  vendors: z.array(VendorRecordSchema).max(50000).default([]),
  invoices: z.array(InvoiceRecordSchema).max(100000).default([]),
  bills: z.array(BillRecordSchema).max(100000).default([]),
  journal_entries: z.array(JournalEntryRecordSchema).max(50000).default([]),
  reports: z.array(ReportSnapshotSchema).max(50).default([]),
});
export type CompanySnapshot = z.infer<typeof CompanySnapshotSchema>;

export const SyncUploadRequestSchema = z.object({
  company_id: CompanyIdSchema,
  payload_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  snapshot_json: z.string().min(2).max(MAX_SYNC_PAYLOAD_BYTES),
});
export type SyncUploadRequest = z.infer<typeof SyncUploadRequestSchema>;
