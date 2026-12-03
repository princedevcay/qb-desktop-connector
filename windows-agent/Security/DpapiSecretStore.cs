using System.Security.Cryptography;
using System.Text;

namespace Opskeep.QbDesktopSync.Security;

/// <summary>
/// Stores the paired device token encrypted with Windows DPAPI (CurrentUser scope, CTL-AUTH-002).
/// Plaintext credentials are never written to disk.
/// </summary>
public sealed class DpapiSecretStore
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("opskeep-qb-desktop-sync:v1");
    private readonly string _tokenPath;

    public DpapiSecretStore(string appDataDir)
    {
        Directory.CreateDirectory(appDataDir);
        _tokenPath = Path.Combine(appDataDir, "device.token.dpapi");
    }

    public void SaveDeviceToken(string token)
    {
        var raw = Encoding.UTF8.GetBytes(token);
        var protectedBytes = ProtectedData.Protect(raw, Entropy, DataProtectionScope.CurrentUser);
        File.WriteAllBytes(_tokenPath, protectedBytes);
    }

    public string? LoadDeviceToken()
    {
        if (!File.Exists(_tokenPath)) return null;
        var protectedBytes = File.ReadAllBytes(_tokenPath);
        var raw = ProtectedData.Unprotect(protectedBytes, Entropy, DataProtectionScope.CurrentUser);
        return Encoding.UTF8.GetString(raw);
    }

    public void DeleteDeviceToken()
    {
        if (File.Exists(_tokenPath))
        {
            File.Delete(_tokenPath);
        }
    }
}
