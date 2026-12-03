# Opskeep QuickBooks Sync Helper (32-bit Windows Tray Agent)

Lightweight **32-bit (`x86`)** Windows system-tray utility that connects locally to **QuickBooks Premier 2020 Accountant** via Intuit's local QuickBooks Desktop SDK (`QBXMLRP2`) and uploads SHA-256-verified, **read-only** JSON snapshots to the practice's private AWS `eu-west-2` MCP connector.

## Security guarantees (v0.1.0)
- **Strictly read-only:** Contains zero QBXML `Add`, `Mod`, or `Del` requests (`PG-017`).
- **32-bit (`x86`) target:** Matches QuickBooks Premier 2020 Accountant's 32-bit COM server (`QBXMLRP2.RequestProcessor`).
- **Explicit `.QBW` allow-list:** Never syncs an unregistered company file; verifies the active `.QBW` path before extracting any records (`CTL-AUTHZ-001`).
- **DPAPI credential protection:** Stores the paired device token encrypted with Windows DPAPI (`CurrentUser` scope, `CTL-AUTH-002`).
- **Outbound TLS only:** Zero open inbound ports on the laptop (`TB-003`). Raw `.QBW` files never leave the laptop (`CTL-FILE-001`).

## Build & SHA-256 checksum (Windows or CI, `DEC-002`)

```powershell
dotnet publish QbDesktopSyncAgent.csproj -c Release -r win-x86 --self-contained true -p:PublishSingleFile=true -o .\dist\win-x86
Get-FileHash .\dist\win-x86\OpskeepQbSyncAgent.exe -Algorithm SHA256
```

> **Pilot distribution note (`DEC-002`):** For the synthetic-only pilot, the 32-bit executable is distributed with its verified SHA-256 checksum. Windows SmartScreen may show an unrecognized-app prompt on first launch; Authenticode code signing is required before wider multi-practice rollout.

## One-time QuickBooks Premier 2020 Accountant setup
1. Open the approved synthetic/test `.QBW` company file as **QuickBooks Admin**.
2. Launch `OpskeepQbSyncAgent.exe`, click **Pair laptop…**, and paste the 10-minute pairing code from Practice Console.
3. Click **Add open .QBW**, enter the matching Company ID, and approve the standard QuickBooks **Application Certificate** popup (*"Yes, whenever this QuickBooks company file is open"* — or *"Yes, always; allow access even if QuickBooks is not running"* to enable **Sync all** when QuickBooks is closed).
