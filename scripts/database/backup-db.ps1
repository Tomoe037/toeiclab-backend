#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$ClientOptionFile,
    [string]$Bin = 'D:\Program Files All\MySQL\MySQL Server 26.7\bin'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = 'D:\ToeicLab-Backups\MySQL'
$client = Join-Path $Bin 'mysql.exe'
$dump = Join-Path $Bin 'mysqldump.exe'
$connection = @('--no-defaults','--login-path=toeiclab-backup')
if ($ClientOptionFile) {
    $connection = @("--defaults-file=$((Get-Item -LiteralPath $ClientOptionFile).FullName)",'--no-login-paths')
}
$connection += @('--protocol=TCP','--host=127.0.0.1','--port=3306','--default-character-set=utf8mb4')
$query = @'
SELECT @@server_uuid, VERSION(), COUNT(*),
       SUM(IF(ENGINE='InnoDB',1,0)),
       (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE()) +
       (SELECT COUNT(*) FROM information_schema.events WHERE event_schema=DATABASE()) +
       (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE())
FROM information_schema.tables WHERE table_schema=DATABASE()
'@
try { $info = & $client @connection --batch --skip-column-names --database=toeic_db "--execute=$query" 2>$null }
catch { throw 'Source metadata check failed. Verify the client profile and access.' }
if ($LASTEXITCODE -ne 0 -or !$info) { throw 'Source metadata check failed.' }
$uuid,$version,$tables,$innodb,$objects = $info -split '\s+'
if (!$tables -or [int]$tables -lt 1 -or $tables -ne $innodb) { throw 'Expected InnoDB base tables only.' }
if (!(Test-Path -LiteralPath $root -PathType Container)) { throw 'Prepare the protected external backup directory first.' }
$folder = Join-Path $root ('toeic_db_' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffffffZ') + '_' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $folder -ErrorAction Stop | Out-Null
$file = Join-Path $folder 'toeic_db.dump'
$options = @('--single-transaction','--quick','--skip-lock-tables','--skip-add-locks','--skip-disable-keys',
    '--no-tablespaces','--set-gtid-purged=OFF','--hex-blob','--no-create-db','--skip-add-drop-table',
    '--routines','--triggers','--events',"--result-file=$file",'toeic_db')
# MySQL 26.7 exports server masking policies by default. This is an application schema backup.
if ($version -like '26.7.*') { $options = @('--skip-masking-policies') + $options }
try { & $dump @connection @options 2>$null }
catch {
    if ($_.Exception.Message -match 'routine|EVENT|TRIGGER') { throw 'Insufficient access to programmable objects.' }
    throw 'Native dump failed. Quarantine incomplete directory.'
}
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $file -PathType Leaf)) { throw 'Dump failed. Quarantine incomplete directory.' }
$size = (Get-Item -LiteralPath $file).Length
if ($size -eq 0) { throw 'Empty dump.' }
$hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
$manifest = @{source='toeic_db'; uuid=$uuid; version=$version; tables=[int]$tables; objects=[int]$objects; bytes=$size; sha256=$hash}
$manifest | ConvertTo-Json | Out-File -LiteralPath "$file.json" -Encoding ascii -NoClobber
[pscustomobject]@{File=$file; SHA256=$hash; Tables=$tables; Bytes=$size}
