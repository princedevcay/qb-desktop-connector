using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Opskeep.QbDesktopSync.Models;
using Opskeep.QbDesktopSync.QuickBooks;
using Opskeep.QbDesktopSync.Security;

namespace Opskeep.QbDesktopSync.Sync;

public sealed class SyncCoordinator
{
    private readonly string _configPath;
    private readonly DpapiSecretStore _secrets;
    private readonly QbXmlClient _qb;
    private readonly HttpClient _http;
    public AgentConfig Config { get; private set; }

    public SyncCoordinator(string appDataDir)
    {
        Directory.CreateDirectory(appDataDir);
        _configPath = Path.Combine(appDataDir, "agent-config.json");
        _secrets = new DpapiSecretStore(appDataDir);
        _qb = new QbXmlClient();
        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
        Config = LoadConfig();
    }

    public bool IsPaired => !string.IsNullOrWhiteSpace(Config.ConnectorBaseUrl) && _secrets.LoadDeviceToken() is not null;

    public async Task PairAsync(string connectorBaseUrl, string pairingCode)
    {
        var baseUrl = connectorBaseUrl.Trim().TrimEnd('/');
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && !uri.IsLoopback))
        {
            throw new InvalidOperationException("Connector address must use HTTPS.");
        }

        var response = await _http.PostAsJsonAsync($"{baseUrl}/sync/pair", new
        {
            pairing_code = pairingCode.Trim(),
            device_label = Environment.MachineName,
        });

        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException("Pairing code was rejected or expired. Generate a fresh 10-minute code in Practice Console.");
        }

        var payload = await response.Content.ReadFromJsonAsync<JsonElement>();
        var deviceId = payload.GetProperty("device_id").GetString()!;
        var deviceToken = payload.GetProperty("device_token").GetString()!;

        _secrets.SaveDeviceToken(deviceToken);
        Config.ConnectorBaseUrl = baseUrl;
        Config.DeviceId = deviceId;
        Config.Paused = false;
        SaveConfig();
    }

    public OpenCompanyInfo InspectCurrentlyOpenCompany() => _qb.InspectCompany("");

    public async Task<RegisteredCompanyConfig> ApproveAndSyncOpenCompanyAsync(OpenCompanyInfo info)
    {
        if (Config.Paused) throw new InvalidOperationException("Sync is paused. Resume sync first.");
        var token = _secrets.LoadDeviceToken() ?? throw new InvalidOperationException("Laptop is not paired yet. Click 'Pair laptop…' first.");

        var companyId = BuildCompanyId(info.CompanyName, info.QbwFilePath);

        using var regReq = new HttpRequestMessage(HttpMethod.Post, $"{Config.ConnectorBaseUrl}/sync/register-company");
        regReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        regReq.Content = JsonContent.Create(new { company_id = companyId, company_name = info.CompanyName });
        using var regRes = await _http.SendAsync(regReq);
        if (!regRes.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"Could not register '{info.CompanyName}' with your connector (HTTP {(int)regRes.StatusCode}).");
        }

        var existing = Config.ApprovedCompanies.FirstOrDefault(c =>
            string.Equals(c.CompanyId, companyId, StringComparison.OrdinalIgnoreCase));

        RegisteredCompanyConfig entry;
        if (existing is not null)
        {
            existing.CompanyName = info.CompanyName;
            existing.QbwFilePath = info.QbwFilePath;
            entry = existing;
        }
        else
        {
            entry = new RegisteredCompanyConfig
            {
                CompanyId = companyId,
                CompanyName = info.CompanyName,
                QbwFilePath = info.QbwFilePath,
            };
            Config.ApprovedCompanies.Add(entry);
        }
        SaveConfig();

        await ExtractAndUploadAsync(entry, token, useCurrentlyOpenFile: true);
        return entry;
    }

    private static string BuildCompanyId(string companyName, string qbwFilePath)
    {
        var sb = new StringBuilder();
        foreach (var ch in companyName.ToLowerInvariant())
        {
            if (char.IsAsciiLetterOrDigit(ch)) sb.Append(ch);
            else if (sb.Length > 0 && sb[^1] != '_') sb.Append('_');
            if (sb.Length >= 28) break;
        }
        var slug = sb.ToString().Trim('_');
        if (slug.Length < 3) slug = "client";
        var suffix = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Path.GetFullPath(qbwFilePath).ToLowerInvariant()))).ToLowerInvariant()[..6];
        return $"{slug}_{suffix}";
    }

    /// <summary>
    /// Auto-syncs whichever approved .QBW file is currently open in QuickBooks (PG-018).
    /// Silently skips unregistered .QBW files (CTL-AUTHZ-001).
    /// </summary>
    public async Task<string> SyncCurrentlyOpenIfApprovedAsync()
    {
        if (Config.Paused) return "Sync is paused.";
        var token = _secrets.LoadDeviceToken();
        if (token is null) return "Laptop is not paired yet.";

        OpenCompanyInfo openInfo;
        try
        {
            openInfo = _qb.InspectCompany("");
        }
        catch (Exception ex)
        {
            return ex.Message;
        }

        var approved = Config.ApprovedCompanies.FirstOrDefault(c =>
            string.Equals(Path.GetFullPath(c.QbwFilePath), Path.GetFullPath(openInfo.QbwFilePath), StringComparison.OrdinalIgnoreCase));

        if (approved is null)
        {
            return $"Skipped '{openInfo.CompanyName}' because it is not in your approved allow-list.";
        }

        await ExtractAndUploadAsync(approved, token, useCurrentlyOpenFile: true);
        return $"Synced {approved.CompanyName} at {DateTime.Now:HH:mm}.";
    }

    /// <summary>
    /// Manual 'Sync all' batch mode: cycles through every approved .QBW file when QuickBooks is closed (PG-018).
    /// </summary>
    public async Task<string> SyncAllApprovedAsync()
    {
        if (Config.Paused) return "Sync is paused.";
        var token = _secrets.LoadDeviceToken();
        if (token is null) return "Laptop is not paired yet.";
        if (Config.ApprovedCompanies.Count == 0) return "No approved client .QBW files registered yet.";

        var okCount = 0;
        var errors = new List<string>();
        foreach (var company in Config.ApprovedCompanies)
        {
            try
            {
                await ExtractAndUploadAsync(company, token, useCurrentlyOpenFile: false);
                okCount++;
            }
            catch (Exception ex)
            {
                errors.Add($"{company.CompanyName}: {ex.Message}");
            }
        }

        return errors.Count == 0
            ? $"Synced all {okCount} approved client file(s) at {DateTime.Now:HH:mm}."
            : $"Synced {okCount}/{Config.ApprovedCompanies.Count}. Issues: {string.Join(" | ", errors)}";
    }

    public void SetPaused(bool paused)
    {
        Config.Paused = paused;
        SaveConfig();
    }

    private async Task ExtractAndUploadAsync(RegisteredCompanyConfig company, string deviceToken, bool useCurrentlyOpenFile)
    {
        var snapshot = _qb.ExtractReadOnlySnapshot(company, useCurrentlyOpenFile);
        var snapshotJson = JsonSerializer.Serialize(snapshot);
        var sha256 = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(snapshotJson))).ToLowerInvariant();

        using var req = new HttpRequestMessage(HttpMethod.Post, $"{Config.ConnectorBaseUrl}/sync/upload");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", deviceToken);
        req.Content = JsonContent.Create(new SyncUploadRequest
        {
            CompanyId = company.CompanyId,
            PayloadSha256 = sha256,
            SnapshotJson = snapshotJson,
        });

        using var res = await _http.SendAsync(req);
        if (!res.IsSuccessStatusCode)
        {
            var status = (int)res.StatusCode;
            throw status switch
            {
                401 => new InvalidOperationException("Laptop access was paused or revoked. Pair again when ready."),
                403 => new InvalidOperationException("Company file is not in the cloud allow-list."),
                _ => new InvalidOperationException($"Cloud upload failed (HTTP {status})."),
            };
        }

        company.LastSyncedAtUtc = snapshot.SyncedAt;
        SaveConfig();
    }

    private AgentConfig LoadConfig()
    {
        if (!File.Exists(_configPath)) return new AgentConfig();
        return JsonSerializer.Deserialize<AgentConfig>(File.ReadAllText(_configPath)) ?? new AgentConfig();
    }

    private void SaveConfig()
    {
        File.WriteAllText(_configPath, JsonSerializer.Serialize(Config, new JsonSerializerOptions { WriteIndented = true }));
    }
}
