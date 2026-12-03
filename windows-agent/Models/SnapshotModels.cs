using System.Text.Json.Serialization;

namespace Opskeep.QbDesktopSync.Models;

public sealed class AgentConfig
{
    public string ConnectorBaseUrl { get; set; } = string.Empty;
    public string? DeviceId { get; set; }
    public int AutoSyncIntervalMinutes { get; set; } = 15;
    public bool Paused { get; set; }
    public List<RegisteredCompanyConfig> ApprovedCompanies { get; set; } = new();
}

public sealed class RegisteredCompanyConfig
{
    public string CompanyId { get; set; } = string.Empty;
    public string CompanyName { get; set; } = string.Empty;
    public string QbwFilePath { get; set; } = string.Empty;
    public string? LastSyncedAtUtc { get; set; }
}

public sealed class SyncUploadRequest
{
    [JsonPropertyName("company_id")]
    public string CompanyId { get; set; } = string.Empty;

    [JsonPropertyName("payload_sha256")]
    public string PayloadSha256 { get; set; } = string.Empty;

    [JsonPropertyName("snapshot_json")]
    public string SnapshotJson { get; set; } = string.Empty;
}

public sealed class CompanySnapshot
{
    [JsonPropertyName("schema_version")]
    public string SchemaVersion { get; set; } = "1.0";

    [JsonPropertyName("company_id")]
    public string CompanyId { get; set; } = string.Empty;

    [JsonPropertyName("company_name")]
    public string CompanyName { get; set; } = string.Empty;

    [JsonPropertyName("qb_version")]
    public string QbVersion { get; set; } = "QuickBooks Premier 2020 Accountant";

    [JsonPropertyName("synced_at")]
    public string SyncedAt { get; set; } = DateTimeOffset.UtcNow.ToString("O");

    [JsonPropertyName("currency")]
    public string Currency { get; set; } = "GBP";

    [JsonPropertyName("accounts")]
    public List<AccountRecord> Accounts { get; set; } = new();

    [JsonPropertyName("customers")]
    public List<CustomerRecord> Customers { get; set; } = new();

    [JsonPropertyName("vendors")]
    public List<VendorRecord> Vendors { get; set; } = new();

    [JsonPropertyName("invoices")]
    public List<InvoiceRecord> Invoices { get; set; } = new();

    [JsonPropertyName("bills")]
    public List<BillRecord> Bills { get; set; } = new();

    [JsonPropertyName("journal_entries")]
    public List<JournalEntryRecord> JournalEntries { get; set; } = new();

    [JsonPropertyName("reports")]
    public List<ReportSnapshot> Reports { get; set; } = new();
}

public sealed class AccountRecord
{
    [JsonPropertyName("list_id")] public string ListId { get; set; } = string.Empty;
    [JsonPropertyName("name")] public string Name { get; set; } = string.Empty;
    [JsonPropertyName("full_name")] public string FullName { get; set; } = string.Empty;
    [JsonPropertyName("account_type")] public string AccountType { get; set; } = string.Empty;
    [JsonPropertyName("account_number")] public string? AccountNumber { get; set; }
    [JsonPropertyName("is_active")] public bool IsActive { get; set; } = true;
    [JsonPropertyName("balance")] public decimal Balance { get; set; }
    [JsonPropertyName("currency")] public string Currency { get; set; } = "GBP";
}

public sealed class CustomerRecord
{
    [JsonPropertyName("list_id")] public string ListId { get; set; } = string.Empty;
    [JsonPropertyName("name")] public string Name { get; set; } = string.Empty;
    [JsonPropertyName("company_name")] public string? CompanyName { get; set; }
    [JsonPropertyName("email")] public string? Email { get; set; }
    [JsonPropertyName("phone")] public string? Phone { get; set; }
    [JsonPropertyName("is_active")] public bool IsActive { get; set; } = true;
    [JsonPropertyName("balance")] public decimal Balance { get; set; }
}

public sealed class VendorRecord
{
    [JsonPropertyName("list_id")] public string ListId { get; set; } = string.Empty;
    [JsonPropertyName("name")] public string Name { get; set; } = string.Empty;
    [JsonPropertyName("company_name")] public string? CompanyName { get; set; }
    [JsonPropertyName("email")] public string? Email { get; set; }
    [JsonPropertyName("phone")] public string? Phone { get; set; }
    [JsonPropertyName("is_active")] public bool IsActive { get; set; } = true;
    [JsonPropertyName("balance")] public decimal Balance { get; set; }
}

public sealed class LineItemRecord
{
    [JsonPropertyName("description")] public string? Description { get; set; }
    [JsonPropertyName("item_name")] public string? ItemName { get; set; }
    [JsonPropertyName("account_name")] public string? AccountName { get; set; }
    [JsonPropertyName("quantity")] public decimal? Quantity { get; set; }
    [JsonPropertyName("rate")] public decimal? Rate { get; set; }
    [JsonPropertyName("amount")] public decimal Amount { get; set; }
}

public sealed class InvoiceRecord
{
    [JsonPropertyName("txn_id")] public string TxnId { get; set; } = string.Empty;
    [JsonPropertyName("ref_number")] public string? RefNumber { get; set; }
    [JsonPropertyName("customer_id")] public string CustomerId { get; set; } = string.Empty;
    [JsonPropertyName("customer_name")] public string CustomerName { get; set; } = string.Empty;
    [JsonPropertyName("txn_date")] public string TxnDate { get; set; } = string.Empty;
    [JsonPropertyName("due_date")] public string? DueDate { get; set; }
    [JsonPropertyName("subtotal")] public decimal Subtotal { get; set; }
    [JsonPropertyName("tax_amount")] public decimal TaxAmount { get; set; }
    [JsonPropertyName("total_amount")] public decimal TotalAmount { get; set; }
    [JsonPropertyName("balance_remaining")] public decimal BalanceRemaining { get; set; }
    [JsonPropertyName("is_paid")] public bool IsPaid { get; set; }
    [JsonPropertyName("memo")] public string? Memo { get; set; }
    [JsonPropertyName("lines")] public List<LineItemRecord> Lines { get; set; } = new();
}

public sealed class BillRecord
{
    [JsonPropertyName("txn_id")] public string TxnId { get; set; } = string.Empty;
    [JsonPropertyName("ref_number")] public string? RefNumber { get; set; }
    [JsonPropertyName("vendor_id")] public string VendorId { get; set; } = string.Empty;
    [JsonPropertyName("vendor_name")] public string VendorName { get; set; } = string.Empty;
    [JsonPropertyName("txn_date")] public string TxnDate { get; set; } = string.Empty;
    [JsonPropertyName("due_date")] public string? DueDate { get; set; }
    [JsonPropertyName("amount_due")] public decimal AmountDue { get; set; }
    [JsonPropertyName("open_amount")] public decimal OpenAmount { get; set; }
    [JsonPropertyName("is_paid")] public bool IsPaid { get; set; }
    [JsonPropertyName("memo")] public string? Memo { get; set; }
    [JsonPropertyName("lines")] public List<LineItemRecord> Lines { get; set; } = new();
}

public sealed class JournalEntryLineRecord
{
    [JsonPropertyName("account_name")] public string AccountName { get; set; } = string.Empty;
    [JsonPropertyName("type")] public string Type { get; set; } = "debit";
    [JsonPropertyName("amount")] public decimal Amount { get; set; }
    [JsonPropertyName("memo")] public string? Memo { get; set; }
    [JsonPropertyName("entity_name")] public string? EntityName { get; set; }
}

public sealed class JournalEntryRecord
{
    [JsonPropertyName("txn_id")] public string TxnId { get; set; } = string.Empty;
    [JsonPropertyName("ref_number")] public string? RefNumber { get; set; }
    [JsonPropertyName("txn_date")] public string TxnDate { get; set; } = string.Empty;
    [JsonPropertyName("memo")] public string? Memo { get; set; }
    [JsonPropertyName("lines")] public List<JournalEntryLineRecord> Lines { get; set; } = new();
}

public sealed class ReportRowRecord
{
    [JsonPropertyName("label")] public string Label { get; set; } = string.Empty;
    [JsonPropertyName("section")] public string? Section { get; set; }
    [JsonPropertyName("values")] public Dictionary<string, object> Values { get; set; } = new();
}

public sealed class ReportSnapshot
{
    [JsonPropertyName("report_type")] public string ReportType { get; set; } = string.Empty;
    [JsonPropertyName("period_label")] public string PeriodLabel { get; set; } = "YTD";
    [JsonPropertyName("from_date")] public string? FromDate { get; set; }
    [JsonPropertyName("to_date")] public string ToDate { get; set; } = string.Empty;
    [JsonPropertyName("currency")] public string Currency { get; set; } = "GBP";
    [JsonPropertyName("rows")] public List<ReportRowRecord> Rows { get; set; } = new();
    [JsonPropertyName("summary")] public Dictionary<string, decimal> Summary { get; set; } = new();
}
