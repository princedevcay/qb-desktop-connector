using Opskeep.QbDesktopSync.Sync;

namespace Opskeep.QbDesktopSync.UI;

/// <summary>
/// Minimal native Windows tray window (PG-015):
/// paired status, approved .QBW files with last-sync times, Add open .QBW, Sync now / Sync all, and Pause toggle.
/// </summary>
public sealed class TrayForm : Form
{
    private readonly SyncCoordinator _sync;
    private readonly NotifyIcon _trayIcon;
    private readonly System.Windows.Forms.Timer _autoSyncTimer;
    private readonly Label _statusLabel;
    private readonly ListView _companyList;
    private readonly Button _syncOpenBtn;
    private readonly Button _syncAllBtn;
    private readonly Button _addOpenBtn;
    private readonly Button _pairBtn;
    private readonly Button _pauseBtn;

    public TrayForm(SyncCoordinator sync)
    {
        _sync = sync;
        Text = "Opskeep QuickBooks Sync Helper (32-bit Read-Only)";
        Width = 460;
        Height = 440;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;

        _statusLabel = new Label
        {
            Dock = DockStyle.Top,
            Height = 46,
            Padding = new Padding(12, 10, 12, 4),
            Text = "Ready.",
        };

        _companyList = new ListView
        {
            Dock = DockStyle.Fill,
            View = View.Details,
            FullRowSelect = true,
            GridLines = true,
        };
        _companyList.Columns.Add("Approved Client (.QBW)", 210);
        _companyList.Columns.Add("Company ID", 100);
        _companyList.Columns.Add("Last Synced", 120);

        var btnPanel = new FlowLayoutPanel
        {
            Dock = DockStyle.Bottom,
            Height = 96,
            Padding = new Padding(10),
            FlowDirection = FlowDirection.LeftToRight,
        };

        _syncOpenBtn = new Button { Text = "Sync open file", Width = 130, Height = 34 };
        _syncAllBtn = new Button { Text = "Sync all (QB closed)", Width = 145, Height = 34 };
        _addOpenBtn = new Button { Text = "Add open .QBW", Width = 130, Height = 34 };
        _pairBtn = new Button { Text = "Pair laptop…", Width = 130, Height = 34 };
        _pauseBtn = new Button { Text = "Pause sync", Width = 130, Height = 34 };

        _syncOpenBtn.Click += async (_, _) => await RunActionAsync(() => _sync.SyncCurrentlyOpenIfApprovedAsync());
        _syncAllBtn.Click += async (_, _) => await RunActionAsync(() => _sync.SyncAllApprovedAsync());
        _addOpenBtn.Click += async (_, _) => await HandleAddOpenCompanyAsync();
        _pairBtn.Click += async (_, _) => await HandlePairAsync();
        _pauseBtn.Click += (_, _) =>
        {
            _sync.SetPaused(!_sync.Config.Paused);
            RefreshUi();
        };

        btnPanel.Controls.AddRange(new Control[] { _syncOpenBtn, _syncAllBtn, _addOpenBtn, _pairBtn, _pauseBtn });
        Controls.Add(_companyList);
        Controls.Add(_statusLabel);
        Controls.Add(btnPanel);

        _trayIcon = new NotifyIcon
        {
            Text = "Opskeep QuickBooks Sync Helper",
            Icon = SystemIcons.Application,
            Visible = true,
        };
        _trayIcon.DoubleClick += (_, _) => { Show(); WindowState = FormWindowState.Normal; Activate(); };

        // Auto-sync open approved .QBW every 15 minutes (PG-018)
        _autoSyncTimer = new System.Windows.Forms.Timer
        {
            Interval = Math.Max(5, _sync.Config.AutoSyncIntervalMinutes) * 60 * 1000,
        };
        _autoSyncTimer.Tick += async (_, _) =>
        {
            if (!_sync.Config.Paused && _sync.IsPaired)
            {
                await RunActionAsync(() => _sync.SyncCurrentlyOpenIfApprovedAsync());
            }
        };
        _autoSyncTimer.Start();

        FormClosing += (_, e) =>
        {
            if (e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Hide();
            }
        };

        RefreshUi();
    }

    private async Task RunActionAsync(Func<Task<string>> work)
    {
        ToggleButtons(false);
        _statusLabel.Text = "Working…";
        try
        {
            var msg = await work();
            _statusLabel.Text = msg;
        }
        catch (Exception ex)
        {
            _statusLabel.Text = ex.Message;
        }
        finally
        {
            ToggleButtons(true);
            RefreshUi();
        }
    }

    private async Task HandleAddOpenCompanyAsync()
    {
        if (!_sync.IsPaired)
        {
            MessageBox.Show("Please click 'Pair laptop…' first.", "Not paired yet", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        QuickBooks.OpenCompanyInfo openInfo;
        try
        {
            openInfo = _sync.InspectCurrentlyOpenCompany();
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "Could not read QuickBooks", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        var confirm = MessageBox.Show(
            $"Approve '{openInfo.CompanyName}' for Claude read-only access and sync now?\n\nFile: {openInfo.QbwFilePath}",
            "Approve client file",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Question);
        if (confirm != DialogResult.Yes) return;

        await RunActionAsync(async () =>
        {
            var added = await _sync.ApproveAndSyncOpenCompanyAsync(openInfo);
            return $"Approved & synced '{added.CompanyName}' at {DateTime.Now:HH:mm}.";
        });
    }

    private async Task HandlePairAsync()
    {
        var url = Prompt("Pair Laptop", "Enter your private Connector URL (https://…):", _sync.Config.ConnectorBaseUrl);
        if (string.IsNullOrWhiteSpace(url)) return;
        var code = Prompt("Pair Laptop", "Enter the 10-minute pairing code from Practice Console:");
        if (string.IsNullOrWhiteSpace(code)) return;

        await RunActionAsync(async () =>
        {
            await _sync.PairAsync(url, code);
            return "Laptop paired securely (credentials stored with Windows DPAPI).";
        });
    }

    private void ToggleButtons(bool enabled)
    {
        _syncOpenBtn.Enabled = enabled;
        _syncAllBtn.Enabled = enabled;
        _addOpenBtn.Enabled = enabled;
        _pairBtn.Enabled = enabled;
        _pauseBtn.Enabled = enabled;
    }

    private void RefreshUi()
    {
        _pauseBtn.Text = _sync.Config.Paused ? "Resume sync" : "Pause sync";
        if (!_sync.IsPaired)
        {
            _statusLabel.Text = "Not paired yet. Click 'Pair laptop…' with a 10-minute code from Practice Console.";
        }
        else if (_sync.Config.Paused)
        {
            _statusLabel.Text = "Paused. No QuickBooks files are being synced.";
        }

        _companyList.Items.Clear();
        foreach (var c in _sync.Config.ApprovedCompanies)
        {
            var item = new ListViewItem(c.CompanyName);
            item.SubItems.Add(c.CompanyId);
            item.SubItems.Add(string.IsNullOrWhiteSpace(c.LastSyncedAtUtc) ? "Not synced yet" : c.LastSyncedAtUtc);
            _companyList.Items.Add(item);
        }
    }

    private static string? Prompt(string title, string message, string initial = "")
    {
        using var form = new Form { Width = 400, Height = 160, Text = title, FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.CenterParent };
        var lbl = new Label { Left = 14, Top = 14, Width = 360, Text = message };
        var box = new TextBox { Left = 14, Top = 42, Width = 356, Text = initial };
        var ok = new Button { Text = "OK", Left = 200, Width = 80, Top = 80, DialogResult = DialogResult.OK };
        var cancel = new Button { Text = "Cancel", Left = 290, Width = 80, Top = 80, DialogResult = DialogResult.Cancel };
        form.Controls.AddRange(new Control[] { lbl, box, ok, cancel });
        form.AcceptButton = ok;
        form.CancelButton = cancel;
        return form.ShowDialog() == DialogResult.OK ? box.Text : null;
    }
}
