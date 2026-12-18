#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('\Atoeiclab_restore_[a-z0-9_]{1,40}\z')][string]$TestDatabase,
    [Parameter(Mandatory)][ValidateRange(1,65535)][int]$TestPort,
    [Parameter(Mandatory)][string]$File,
    [Parameter(Mandatory)][string]$ExpectedSha256,
    [ValidatePattern('\A[A-Za-z]:\\[A-Za-z0-9_\\.-]+\.cnf\z')][string]$ClientOptionFile,
    [string]$Bin = 'D:\Program Files All\MySQL\MySQL Server 26.7\bin'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($TestDatabase -eq 'toeic_db' -or $TestPort -eq 3306) { throw 'Source target forbidden.' }
$client = Join-Path $Bin 'mysql.exe'
$connection = @('--no-defaults','--login-path=toeiclab-restore')
if ($ClientOptionFile) {
    $connection = @("--defaults-file=$ClientOptionFile",'--no-login-paths')
}
$connection += @('--protocol=TCP','--host=127.0.0.1',"--port=$TestPort",'--default-character-set=utf8mb4',"--database=$TestDatabase",'--local-infile=0','--skip-commands','--binary-mode')
$probe = @'
SELECT DATABASE(), @@server_uuid, VERSION(), @@event_scheduler,
       (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()),
       (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE()) +
       (SELECT COUNT(*) FROM information_schema.events WHERE event_schema=DATABASE()) +
       (SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='toeic_db')
'@
$path = (Get-Item -LiteralPath $File).FullName
$stream = [IO.File]::Open($path,'Open','Read','Read')
try {
    $m = & "$PSScriptRoot\verify-backup.ps1" -File $path -ExpectedSha256 $ExpectedSha256
    if ($m.objects -ne 0) { throw 'Programmable objects require manual isolation and DEFINER review.' }
    # Additional screening for our own trusted single-schema dumps, not a SQL sandbox.
    $creates = 0
    $complete = $false
    foreach ($line in [IO.File]::ReadLines($path, [Text.Encoding]::UTF8)) {
        if ($line -match '^\s*(?:/\*!\d+\s*)?(USE\s|(?:CREATE|ALTER|DROP)\s+(DATABASE|SCHEMA)\s|DROP\s|TRUNCATE\s|DELETE\s|SOURCE\s)|`?toeic_db`?\s*\.') {
            throw 'Unexpected database directive or qualified source reference.'
        }
        if ($line -match '^CREATE TABLE ') { $creates++ }
        if ($line -match '^-- Dump completed') { $complete = $true }
    }
    if (!$complete -or $creates -ne $m.tables) { throw 'Incomplete single-schema dump.' }
    $info = & $client @connection --batch --skip-column-names "--execute=$probe" 2>$null
    if ($LASTEXITCODE -ne 0 -or !$info) { throw 'Test target check failed.' }
    $db,$uuid,$version,$scheduler,$tables,$other = $info -split '\s+'
    if ($db -cne $TestDatabase -or !$uuid -or $uuid -eq $m.uuid -or $version -ne $m.version -or
        $scheduler -notin @('OFF','DISABLED') -or $tables -ne '0' -or $other -ne '0') { throw 'Expected an empty, isolated, version-matched test server with scheduler off.' }

    # Only constrained ASCII arguments. Never pipe SQL through PowerShell text conversion.
    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo.FileName = $client
    $proc.StartInfo.Arguments = $connection -join ' '
    $proc.StartInfo.UseShellExecute = $false
    $proc.StartInfo.RedirectStandardInput = $true
    $proc.StartInfo.RedirectStandardError = $true
    $proc.StartInfo.RedirectStandardOutput = $true
    try {
        if (!$proc.Start()) { throw 'Client startup failed.' }
        $proc.BeginErrorReadLine()
        $proc.BeginOutputReadLine()
        try { $stream.CopyTo($proc.StandardInput.BaseStream) }
        finally { $proc.StandardInput.Close(); $proc.WaitForExit() }
        if ($proc.ExitCode -ne 0) { throw 'Restore failed. Quarantine the test instance.' }
    } finally { $proc.Dispose() }
    $count = & $client @connection --batch --skip-column-names '--execute=SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()' 2>$null
    if ($LASTEXITCODE -ne 0 -or $count -ne [string]$m.tables) { throw 'Restored table count mismatch.' }
    Write-Output "Imported $count tables. Validate schema and aggregate counts separately."
} finally { $stream.Dispose() }
