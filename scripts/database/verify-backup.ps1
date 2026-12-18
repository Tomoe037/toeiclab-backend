#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$File,
    [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ExpectedSha256
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$item = Get-Item -LiteralPath $File
if ($item.Name -ne 'toeic_db.dump' -or $item.Length -lt 1) { throw 'Invalid dump file.' }
$m = Get-Content -LiteralPath "$File.json" -Raw -Encoding ASCII | ConvertFrom-Json
if ($m.source -ne 'toeic_db' -or $m.bytes -ne $item.Length -or $m.tables -lt 1 -or
    $m.uuid -notmatch '^[a-f0-9-]{36}$' -or !$m.version -or $m.objects -lt 0) { throw 'Invalid manifest.' }
$hash = (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash
if ($hash -ne $ExpectedSha256 -or $hash -ne $m.sha256) { throw 'SHA256 mismatch.' }
$m
