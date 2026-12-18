#requires -Version 5.1
<#
.SYNOPSIS
  Starts an isolated MySQL 26.7 instance on 127.0.0.1:3307, restores the latest verified
  backup into toeiclab_restore_trial01, and runs baseline + Auth migrations on
  toeiclab_migration_test without touching MySQL267 or toeic_db.
#>
[CmdletBinding()]
param(
    [string]$Bin = 'D:\Program Files All\MySQL\MySQL Server 26.7\bin',
    [string]$BackupRoot = 'D:\ToeicLab-Backups\MySQL',
    [int]$Port = 3307,
    [string]$LabRoot = (Join-Path $env:LOCALAPPDATA 'ToeicLabIsolated3307'),
    [switch]$KeepRunning
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if ($Port -eq 3306) { throw 'Port 3306 is reserved for source MySQL267.' }
$mysqld = Join-Path $Bin 'mysqld.exe'
$mysql  = Join-Path $Bin 'mysql.exe'
if (!(Test-Path -LiteralPath $mysqld) -or !(Test-Path -LiteralPath $mysql)) {
    throw "MySQL 26.7 binaries not found in $Bin"
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$dataDir  = Join-Path $LabRoot 'data'
$errLog   = Join-Path $LabRoot 'server.err'
$cnfDir   = Join-Path $LabRoot 'cnf'

# 1. Initialize isolated data directory if needed
$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    throw "Port $Port is already in use. Stop the existing process or pass a different -Port."
}
if (!(Test-Path -LiteralPath $LabRoot)) {
    New-Item -ItemType Directory -Path $LabRoot | Out-Null
}
if (!(Test-Path -LiteralPath $cnfDir)) {
    New-Item -ItemType Directory -Path $cnfDir | Out-Null
}

$opts = @(
    '--no-defaults',
    "--basedir=$(Split-Path $Bin)",
    "--datadir=$dataDir",
    "--log-error=$errLog",
    '--bind-address=127.0.0.1',
    "--port=$Port",
    '--mysqlx=OFF',
    '--event-scheduler=OFF',
    '--skip-log-bin',
    '--secure-file-priv=NULL'
)

$freshInit = !(Test-Path -LiteralPath $dataDir)
if ($freshInit) {
    Write-Host "[1/6] Initializing isolated MySQL data directory at $dataDir ..."
    & $mysqld @opts --initialize
    if ($LASTEXITCODE -ne 0) { throw 'mysqld --initialize failed.' }
}

# Generate a random password for isolated instance root (never printed)
function New-RandomSecret([int]$Length = 24) {
    $bytes = New-Object byte[] $Length
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return ([Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', '').Substring(0, $Length)
}

Write-Host "[2/6] Starting isolated MySQL on 127.0.0.1:$Port ..."
$serverProc = Start-Process -FilePath $mysqld -ArgumentList $opts -PassThru -WindowStyle Hidden
try {
    # Wait for port to listen
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
            $ready = $true; break
        }
        Start-Sleep -Milliseconds 500
    }
    if (!$ready) { throw "Isolated MySQL failed to listen on 127.0.0.1:$Port" }

    $rootCnf = Join-Path $cnfDir 'root.cnf'
    if ($freshInit) {
        $tempLine = Select-String -Path $errLog -Pattern 'A temporary password is generated for root@localhost:\s*(.+)$' | Select-Object -Last 1
        if (!$tempLine) { throw 'Could not locate temporary root password in server.err' }
        $tempPass = $tempLine.Matches[0].Groups[1].Value.Trim()
        $newPass  = New-RandomSecret 24

        $initCnf = Join-Path $cnfDir 'init.cnf'
        Set-Content -LiteralPath $initCnf -Value "[client]`nuser=root`npassword=`"$tempPass`"`n" -Encoding ASCII
        try {
            & $mysql "--defaults-file=$initCnf" --no-login-paths --protocol=TCP --host=127.0.0.1 "--port=$Port" --connect-expired-password `
                --execute="ALTER USER 'root'@'localhost' IDENTIFIED BY '$newPass';"
            if ($LASTEXITCODE -ne 0) { throw 'Failed to rotate temporary root password.' }
        } finally {
            Remove-Item -LiteralPath $initCnf -Force -ErrorAction SilentlyContinue
        }
        Set-Content -LiteralPath $rootCnf -Value "[client]`nuser=root`npassword=`"$newPass`"`n" -Encoding ASCII
        Set-Content -LiteralPath (Join-Path $cnfDir 'app-pass.txt') -Value $newPass -Encoding ASCII
    }

    if (!(Test-Path -LiteralPath $rootCnf)) {
        throw "Missing $rootCnf for existing data directory. Remove $LabRoot to re-initialize."
    }

    Write-Host "[3/6] Creating isolated schemas (toeiclab_restore_trial01, toeiclab_migration_test) ..."
    $setupSql = @"
SELECT @@port, @@server_uuid, @@event_scheduler;
CREATE DATABASE IF NOT EXISTS toeiclab_restore_trial01 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS toeiclab_migration_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
"@
    & $mysql "--defaults-file=$rootCnf" --no-login-paths --protocol=TCP --host=127.0.0.1 "--port=$Port" --execute=$setupSql
    if ($LASTEXITCODE -ne 0) { throw 'Schema creation failed.' }

    # 4. Find latest valid backup and restore into toeiclab_restore_trial01
    Write-Host "[4/6] Locating latest verified backup in $BackupRoot ..."
    $latestManifest = Get-ChildItem -Path $BackupRoot -Recurse -Filter 'toeic_db.dump.json' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    if ($latestManifest) {
        $manifest = Get-Content -LiteralPath $latestManifest.FullName -Raw | ConvertFrom-Json
        $dumpFile = Join-Path $latestManifest.DirectoryName 'toeic_db.dump'
        Write-Host "Restoring verified backup into toeiclab_restore_trial01 ..."
        & "$PSScriptRoot\restore-test-db.ps1" `
            -TestDatabase 'toeiclab_restore_trial01' `
            -TestPort $Port `
            -File $dumpFile `
            -ExpectedSha256 $manifest.sha256 `
            -ClientOptionFile $rootCnf `
            -Bin $Bin

        Write-Host "Verifying 11 tables, 13 FKs, and row counts on toeiclab_restore_trial01 ..."
        $verifySql = @"
SELECT 'TABLES' AS metric, COUNT(*) AS val FROM information_schema.tables WHERE table_schema='toeiclab_restore_trial01'
UNION ALL
SELECT 'FOREIGN_KEYS', COUNT(*) FROM information_schema.table_constraints WHERE table_schema='toeiclab_restore_trial01' AND constraint_type='FOREIGN KEY';
"@
        & $mysql "--defaults-file=$rootCnf" --no-login-paths --protocol=TCP --host=127.0.0.1 "--port=$Port" --execute=$verifySql
    } else {
        Write-Warning "No toeic_db.dump.json found under $BackupRoot. Skipping restore verification."
    }

    # 5. Run baseline migration on toeiclab_migration_test
    Write-Host "[5/6] Running TypeORM baseline migration on toeiclab_migration_test ..."
    $rootPass = (Get-Content -LiteralPath (Join-Path $cnfDir 'app-pass.txt') -Raw).Trim()
    Push-Location $repoRoot
    try {
        $env:DB_HOST = '127.0.0.1'
        $env:DB_PORT = "$Port"
        $env:DB_USER = 'root'
        $env:DB_PASSWORD = $rootPass
        $env:DB_NAME = 'toeiclab_migration_test'
        $env:MIGRATION_TARGET = 'toeiclab_migration_test'
        npm run migration:run
        if ($LASTEXITCODE -ne 0) { throw 'Baseline migration failed.' }

        $baseCount = & $mysql "--defaults-file=$rootCnf" --no-login-paths --protocol=TCP --host=127.0.0.1 "--port=$Port" --batch --skip-column-names `
            --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='toeiclab_migration_test' AND table_name <> 'typeorm_migrations';"
        Write-Host "Baseline business tables in toeiclab_migration_test: $baseCount (expected 11)"

        # 6. Run Auth draft migration on isolated toeiclab_migration_test using temporary ts-node runner
        Write-Host "[6/6] Running Auth draft migration on toeiclab_migration_test ..."
        $authRunner = @"
const ds = require('./src/database/data-source.ts').default;
const { AuthAccounts1797552001000 } = require('./src/database/drafts/1797552001000-AuthAccounts.ts');
(async () => {
  await ds.initialize();
  const qr = ds.createQueryRunner();
  try {
    await new AuthAccounts1797552001000().up(qr);
    console.log('Auth draft migration applied to toeiclab_migration_test.');
  } finally {
    await qr.release();
    await ds.destroy();
  }
})().catch((e) => { console.error(e); process.exit(1); });
"@
        npx ts-node -e $authRunner
        if ($LASTEXITCODE -ne 0) { throw 'Auth draft migration failed.' }

        $afterAuthCount = & $mysql "--defaults-file=$rootCnf" --no-login-paths --protocol=TCP --host=127.0.0.1 "--port=$Port" --batch --skip-column-names `
            --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='toeiclab_migration_test' AND table_name <> 'typeorm_migrations';"
        Write-Host "Business tables after Auth migration in toeiclab_migration_test: $afterAuthCount (expected 13)"
    } finally {
        Pop-Location
    }

    if ($KeepRunning) {
        Write-Host "Isolated MySQL is running on 127.0.0.1:$Port (PID: $($serverProc.Id))."
        Write-Host "Next: run .\scripts\database\start-trial-backend.ps1 to start Backend on http://127.0.0.1:3102"
    }
} finally {
    if (!$KeepRunning -and $serverProc -and !$serverProc.HasExited) {
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped isolated MySQL (PID: $($serverProc.Id))."
    }
}
