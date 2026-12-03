using System.Globalization;
using System.Runtime.InteropServices;
using System.Xml.Linq;
using Opskeep.QbDesktopSync.Models;

namespace Opskeep.QbDesktopSync.QuickBooks;

public sealed record OpenCompanyInfo(string CompanyName, string QbwFilePath);

/// <summary>
/// Strictly read-only 32-bit COM client for QuickBooks Premier 2020 Accountant via QBXMLRP2.
/// Zero write/Add/Mod/Del QBXML requests exist in v1 (PG-017, CTL-AUTHZ-001).
/// </summary>
public sealed class QbXmlClient
{
    private const string AppName = "Opskeep QuickBooks Connector (Read-Only)";
    private const string QbXmlVersion = "13.0";

    /// <summary>
    /// Inspects the currently open QuickBooks company file (or a specific .QBW path when QB is closed).
    /// </summary>
    public OpenCompanyInfo InspectCompany(string qbwFilePath = "")
    {
        return ExecuteSession(qbwFilePath, (rp, ticket) =>
        {
            var currentPath = (string)(rp.GetCurrentCompanyFileName(ticket) ?? qbwFilePath);
            XDocument companyXml = SendQbXml((object)rp, ticket, "<CompanyQueryRq />");
            var companyName = companyXml.Descendants("CompanyName").FirstOrDefault()?.Value?.Trim();
            if (string.IsNullOrWhiteSpace(companyName))
            {
                throw new InvalidOperationException("QuickBooks returned an empty company name.");
            }
            return new OpenCompanyInfo(companyName, currentPath);
        });
    }

    /// <summary>
    /// Extracts a complete read-only snapshot for an explicitly approved .QBW company file.
    /// </summary>
    public CompanySnapshot ExtractReadOnlySnapshot(RegisteredCompanyConfig approvedCompany, bool useCurrentlyOpenFile)
    {
        var targetPath = useCurrentlyOpenFile ? "" : approvedCompany.QbwFilePath;
        return ExecuteSession(targetPath, (rp, ticket) =>
        {
            // Safety check: confirm the open/target .QBW matches the explicitly allow-listed file (CTL-AUTHZ-001)
            var activePath = (string)(rp.GetCurrentCompanyFileName(ticket) ?? "");
            if (!string.IsNullOrWhiteSpace(approvedCompany.QbwFilePath) &&
                !string.Equals(Path.GetFullPath(activePath), Path.GetFullPath(approvedCompany.QbwFilePath), StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    $"Safety stop: QuickBooks currently has a different company file open than '{approvedCompany.CompanyName}'.");
            }

            XDocument companyXml = SendQbXml((object)rp, ticket, "<CompanyQueryRq />");
            var liveCompanyName = companyXml.Descendants("CompanyName").FirstOrDefault()?.Value?.Trim() ?? approvedCompany.CompanyName;

            var snapshot = new CompanySnapshot
            {
                CompanyId = approvedCompany.CompanyId,
                CompanyName = liveCompanyName,
                SyncedAt = DateTimeOffset.UtcNow.ToString("O"),
                Accounts = QueryAccounts((object)rp, ticket),
                Customers = QueryCustomers((object)rp, ticket),
                Vendors = QueryVendors((object)rp, ticket),
                Invoices = QueryInvoices((object)rp, ticket),
                Bills = QueryBills((object)rp, ticket),
                JournalEntries = QueryJournalEntries((object)rp, ticket),
                Reports = QueryStandardReports((object)rp, ticket),
            };
            return snapshot;
        });
    }

    private static T ExecuteSession<T>(string qbwFilePath, Func<dynamic, string, T> action)
    {
        var rpType = Type.GetTypeFromProgID("QBXMLRP2.RequestProcessor");
        if (rpType is null)
        {
            throw new InvalidOperationException(
                "QuickBooks Desktop SDK (QBXMLRP2) was not found. Make sure QuickBooks Premier 2020 is installed and this helper is running as 32-bit (x86).");
        }

        dynamic rp = Activator.CreateInstance(rpType)
            ?? throw new InvalidOperationException("Could not start QuickBooks Desktop connection.");

        string? ticket = null;
        var connectionOpen = false;
        try
        {
            rp.OpenConnection2("", AppName, 1); // 1 = localQBD
            connectionOpen = true;
            ticket = (string)rp.BeginSession(qbwFilePath, 2); // 2 = qbFileOpenDoNotCare
            return action(rp, ticket);
        }
        catch (COMException ex)
        {
            throw new InvalidOperationException(TranslateComError(ex), ex);
        }
        finally
        {
            if (ticket is not null)
            {
                try { rp.EndSession(ticket); } catch { /* ignore cleanup */ }
            }
            if (connectionOpen)
            {
                try { rp.CloseConnection(); } catch { /* ignore cleanup */ }
            }
            if (Marshal.IsComObject(rp))
            {
                Marshal.FinalReleaseComObject(rp);
            }
        }
    }

    private static XDocument SendQbXml(object rpObj, string ticket, string innerRequestXml)
    {
        dynamic rp = rpObj;
        var envelope =
            $"<?xml version=\"1.0\" encoding=\"utf-8\"?>" +
            $"<?qbxml version=\"{QbXmlVersion}\"?>" +
            $"<QBXML><QBXMLMsgsRq onError=\"continueOnError\">{innerRequestXml}</QBXMLMsgsRq></QBXML>";

        string responseXml = rp.ProcessRequest(ticket, envelope);
        return XDocument.Parse(responseXml);
    }

    private static List<AccountRecord> QueryAccounts(object rp, string ticket)
    {
        var doc = SendQbXml(rp, ticket, "<AccountQueryRq />");
        return doc.Descendants("AccountRet").Select(el => new AccountRecord
        {
            ListId = Val(el, "ListID"),
            Name = Val(el, "Name"),
            FullName = Val(el, "FullName", Val(el, "Name")),
            AccountType = Val(el, "AccountType", "Other"),
            AccountNumber = Opt(el, "AccountNumber"),
            IsActive = Bool(el, "IsActive", true),
            Balance = Dec(el, "Balance"),
        }).ToList();
    }

    private static List<CustomerRecord> QueryCustomers(object rp, string ticket)
    {
        var doc = SendQbXml(rp, ticket, "<CustomerQueryRq />");
        return doc.Descendants("CustomerRet").Select(el => new CustomerRecord
        {
            ListId = Val(el, "ListID"),
            Name = Val(el, "Name"),
            CompanyName = Opt(el, "CompanyName"),
            Email = Opt(el, "Email"),
            Phone = Opt(el, "Phone"),
            IsActive = Bool(el, "IsActive", true),
            Balance = Dec(el, "Balance"),
        }).ToList();
    }

    private static List<VendorRecord> QueryVendors(object rp, string ticket)
    {
        var doc = SendQbXml(rp, ticket, "<VendorQueryRq />");
        return doc.Descendants("VendorRet").Select(el => new VendorRecord
        {
            ListId = Val(el, "ListID"),
            Name = Val(el, "Name"),
            CompanyName = Opt(el, "CompanyName"),
            Email = Opt(el, "Email"),
            Phone = Opt(el, "Phone"),
            IsActive = Bool(el, "IsActive", true),
            Balance = Dec(el, "Balance"),
        }).ToList();
    }

    private static List<InvoiceRecord> QueryInvoices(object rp, string ticket)
    {
        var doc = SendQbXml(rp, ticket, "<InvoiceQueryRq><IncludeLineItems>true</IncludeLineItems></InvoiceQueryRq>");
        return doc.Descendants("InvoiceRet").Select(el =>
        {
            var balance = Dec(el, "BalanceRemaining");
            var subtotal = Dec(el, "Subtotal");
            var tax = Dec(el, "SalesTaxTotal");
            return new InvoiceRecord
            {
                TxnId = Val(el, "TxnID"),
                RefNumber = Opt(el, "RefNumber"),
                CustomerId = el.Element("CustomerRef")?.Element("ListID")?.Value ?? "unknown",
                CustomerName = el.Element("CustomerRef")?.Element("FullName")?.Value ?? "Unknown Customer",
                TxnDate = Val(el, "TxnDate", DateTime.UtcNow.ToString("yyyy-MM-dd")),
                DueDate = Opt(el, "DueDate"),
                Subtotal = subtotal,
                TaxAmount = tax,
                TotalAmount = subtotal + tax,
                BalanceRemaining = balance,
                IsPaid = Bool(el, "IsPaid", balance <= 0),
                Memo = Opt(el, "Memo"),
                Lines = el.Elements("InvoiceLineRet").Select(l => new LineItemRecord
                {
                    Description = Opt(l, "Desc"),
                    ItemName = l.Element("ItemRef")?.Element("FullName")?.Value,
                    Quantity = OptDec(l, "Quantity"),
                    Rate = OptDec(l, "Rate"),
                    Amount = Dec(l, "Amount"),
                }).ToList(),
            };
        }).ToList();
    }

    private static List<BillRecord> QueryBills(object rp, string ticket)
    {
        var doc = SendQbXml(rp, ticket, "<BillQueryRq><IncludeLineItems>true</IncludeLineItems></BillQueryRq>");
        return doc.Descendants("BillRet").Select(el =>
        {
            var openAmount = Dec(el, "OpenAmount");
            return new BillRecord
            {
                TxnId = Val(el, "TxnID"),
                RefNumber = Opt(el, "RefNumber"),
                VendorId = el.Element("VendorRef")?.Element("ListID")?.Value ?? "unknown",
                VendorName = el.Element("VendorRef")?.Element("FullName")?.Value ?? "Unknown Vendor",
                TxnDate = Val(el, "TxnDate", DateTime.UtcNow.ToString("yyyy-MM-dd")),
                DueDate = Opt(el, "DueDate"),
                AmountDue = Dec(el, "AmountDue"),
                OpenAmount = openAmount,
                IsPaid = Bool(el, "IsPaid", openAmount <= 0),
                Memo = Opt(el, "Memo"),
                Lines = el.Elements("ExpenseLineRet").Select(l => new LineItemRecord
                {
                    Description = Opt(l, "Memo"),
                    AccountName = l.Element("AccountRef")?.Element("FullName")?.Value,
                    Amount = Dec(l, "Amount"),
                }).ToList(),
            };
        }).ToList();
    }

    private static List<JournalEntryRecord> QueryJournalEntries(object rp, string ticket)
    {
        var doc = SendQbXml(rp, ticket, "<JournalEntryQueryRq><IncludeLineItems>true</IncludeLineItems></JournalEntryQueryRq>");
        return doc.Descendants("JournalEntryRet").Select(el =>
        {
            var lines = new List<JournalEntryLineRecord>();
            foreach (var d in el.Elements("JournalDebitLine"))
            {
                lines.Add(new JournalEntryLineRecord
                {
                    AccountName = d.Element("AccountRef")?.Element("FullName")?.Value ?? "Unknown",
                    Type = "debit",
                    Amount = Dec(d, "Amount"),
                    Memo = Opt(d, "Memo"),
                    EntityName = d.Element("EntityRef")?.Element("FullName")?.Value,
                });
            }
            foreach (var c in el.Elements("JournalCreditLine"))
            {
                lines.Add(new JournalEntryLineRecord
                {
                    AccountName = c.Element("AccountRef")?.Element("FullName")?.Value ?? "Unknown",
                    Type = "credit",
                    Amount = Dec(c, "Amount"),
                    Memo = Opt(c, "Memo"),
                    EntityName = c.Element("EntityRef")?.Element("FullName")?.Value,
                });
            }
            return new JournalEntryRecord
            {
                TxnId = Val(el, "TxnID"),
                RefNumber = Opt(el, "RefNumber"),
                TxnDate = Val(el, "TxnDate", DateTime.UtcNow.ToString("yyyy-MM-dd")),
                Memo = Opt(el, "Memo"),
                Lines = lines,
            };
        }).ToList();
    }

    private static List<ReportSnapshot> QueryStandardReports(object rp, string ticket)
    {
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        var ytdStart = $"{DateTime.UtcNow.Year}-01-01";
        var specs = new (string QbType, string TargetType, string Period, bool NeedsFromDate)[]
        {
            ("ProfitAndLossStandard", "profit_and_loss", "YTD", true),
            ("BalanceSheetStandard", "balance_sheet", "AsOfToday", false),
            ("TrialBalance", "trial_balance", "YTD", true),
        };

        var results = new List<ReportSnapshot>();
        foreach (var (qbType, targetType, period, needsFrom) in specs)
        {
            try
            {
                var dateFilter = needsFrom
                    ? $"<ReportPeriod><FromReportDate>{ytdStart}</FromReportDate><ToReportDate>{today}</ToReportDate></ReportPeriod>"
                    : $"<ReportPeriod><ToReportDate>{today}</ToReportDate></ReportPeriod>";
                var xml = SendQbXml(
                    rp,
                    ticket,
                    $"<GeneralSummaryReportQueryRq><GeneralSummaryReportType>{qbType}</GeneralSummaryReportType>{dateFilter}</GeneralSummaryReportQueryRq>");

                var rows = xml.Descendants("DataRow").Select(row =>
                {
                    var cols = row.Elements("ColData").ToList();
                    var label = cols.FirstOrDefault()?.Attribute("value")?.Value ?? "";
                    var values = new Dictionary<string, object>();
                    for (var i = 1; i < cols.Count; i++)
                    {
                        var raw = cols[i].Attribute("value")?.Value ?? "";
                        values[$"col_{i}"] = decimal.TryParse(raw, NumberStyles.Any, CultureInfo.InvariantCulture, out var num)
                            ? num
                            : raw;
                    }
                    return new ReportRowRecord { Label = label, Values = values };
                }).ToList();

                results.Add(new ReportSnapshot
                {
                    ReportType = targetType,
                    PeriodLabel = period,
                    FromDate = needsFrom ? ytdStart : null,
                    ToDate = today,
                    Rows = rows,
                });
            }
            catch
            {
                // Skip individual report if unavailable in this company file; entity data still syncs
            }
        }
        return results;
    }

    private static string TranslateComError(COMException ex)
    {
        var hr = (uint)ex.ErrorCode;
        return hr switch
        {
            0x80040408 => "QuickBooks Premier 2020 is not open. Open your company file in QuickBooks and click Sync now (or close QuickBooks for Sync all).",
            0x80040418 or 0x80040422 => "QuickBooks needs one-time approval. Open your company file as QuickBooks Admin and approve the Opskeep application popup.",
            0x8004041D => "A different QuickBooks company file is currently open. Close it or switch to the approved company file first.",
            _ => "Could not talk to QuickBooks Premier 2020. Check that QuickBooks has no modal dialog open and try again.",
        };
    }

    private static string Val(XElement el, string name, string fallback = "") =>
        el.Element(name)?.Value?.Trim() ?? fallback;

    private static string? Opt(XElement el, string name)
    {
        var v = el.Element(name)?.Value?.Trim();
        return string.IsNullOrWhiteSpace(v) ? null : v;
    }

    private static decimal Dec(XElement el, string name) =>
        decimal.TryParse(el.Element(name)?.Value, NumberStyles.Any, CultureInfo.InvariantCulture, out var d) ? d : 0m;

    private static decimal? OptDec(XElement el, string name) =>
        decimal.TryParse(el.Element(name)?.Value, NumberStyles.Any, CultureInfo.InvariantCulture, out var d) ? d : null;

    private static bool Bool(XElement el, string name, bool fallback) =>
        bool.TryParse(el.Element(name)?.Value, out var b) ? b : fallback;
}
