using Opskeep.QbDesktopSync.Sync;
using Opskeep.QbDesktopSync.UI;

namespace Opskeep.QbDesktopSync;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        var appDataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Opskeep",
            "QbDesktopSyncAgent");
        var coordinator = new SyncCoordinator(appDataDir);
        Application.Run(new TrayForm(coordinator));
    }
}
