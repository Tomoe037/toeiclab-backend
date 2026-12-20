<#
.SYNOPSIS
  Guided, stop-on-error database rollout for ToeicLab: migrate -> grant first ADMIN -> seed demo -> read-only verify.
  Works for any MySQL 8 / TiDB endpoint (PowerShell 5.1).

.DESCRIPTION
  * Asks host/port/user/database with Read-Host and the password with Read-Host -AsSecureString.
  * The password only lives in this process' environment variables (never written to disk, never printed) and is removed in `finally`.
  * Every write step runs a DRY RUN first and then needs you to TYPE the database name (or admin email) to continue.
  * Stops at the first failing step.
  * Run from anywhere; the script switches to the repository root.

.PARAMETER Stage
  All (default) | Check | Migrate | Admin | Seed | Verify. Use a single stage to resume after a failure.
.PARAMETER SkipBuild
  Reuse an existing build folder (default folder: dist-deploy). The build never touches dist/.
.PARAMETER DryRunOnly
  Never writes: runs checks and dry-runs only, and does not ask for confirmations.
.PARAMETER PasswordFromEnv
  Optional NAME of an environment variable that already holds the password (automation/testing). Otherwise you are prompted.
.PARAMETER BaseUrl
  Optional https://api... URL: Verify also runs curl.exe against <BaseUrl>/health/ready.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\database\deploy-db.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\database\deploy-db.ps1 -Stage Seed
#>
[CmdletBinding()]
param(
  [ValidateSet('All', 'Check', 'Migrate', 'Admin', 'Seed', 'Verify')][string]$Stage = 'All',
  [switch]$SkipBuild,
  [switch]$DryRunOnly,
  [string]$PasswordFromEnv,
  [string]$BaseUrl,
  [string]$DistDir = 'dist-deploy'
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $repo

function Fail([string]$m) { throw "STOP: $m" }
function Step([string]$m) { Write-Host ""; Write-Host "== $m" -ForegroundColor Cyan }
function Run([string]$what, [scriptblock]$cmd) {
  & $cmd
  if ($LASTEXITCODE -ne 0) { Fail "$what failed (exit code $LASTEXITCODE)" }
}
function Confirm-Typed([string]$expected, [string]$what) {
  if ($DryRunOnly) { Write-Host "(DryRunOnly: skipping write of '$what')" -ForegroundColor Yellow; return $false }
  $typed = Read-Host "Type '$expected' to $what (anything else cancels)"
  return ($typed -ceq $expected)
}
function Node-Eval([string]$js) { $js | node - }

$targetEnvNames = 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_SSL', 'DB_SSL_CA', 'DB_SSL_REJECT_UNAUTHORIZED',
  'MIGRATION_TARGET', 'MIGRATION_APPROVED', 'DIST_DIR'
$bstr = [IntPtr]::Zero
try {
  # ---- 1. Inputs (nothing is stored in a file) ----
  Step 'Connection details'
  $dbHost = (Read-Host 'Database host (e.g. gateway01.xxx.prod.aws.tidbcloud.com)').Trim()
  $port = (Read-Host 'Port [3306; TiDB Cloud uses 4000]').Trim(); if (-not $port) { $port = '3306' }
  $user = (Read-Host 'User').Trim()
  $db = (Read-Host 'Database name').Trim()
  if ($dbHost -notmatch '^[A-Za-z0-9.\-]+$') { Fail 'Host has unexpected characters.' }
  if ($port -notmatch '^\d{2,5}$') { Fail 'Port must be a number.' }
  if ($db -notmatch '^[A-Za-z0-9_]+$') { Fail 'Database name must be letters, digits or underscore.' }
  if (-not $user) { Fail 'User is required.' }
  $tls = (Read-Host 'Use TLS? [Y/n] (required by TiDB Cloud and most managed MySQL)').Trim()
  $env:DB_SSL = if ($tls -match '^(n|no)$') { 'false' } else { 'true' }
  if ($env:DB_SSL -eq 'true') {
    $caPath = (Read-Host 'CA certificate file (.pem) - leave empty to use the system trust store').Trim()
    if ($caPath) {
      if (-not (Test-Path -LiteralPath $caPath)) { Fail 'CA file not found.' }
      $env:DB_SSL_CA = (Get-Content -LiteralPath $caPath -Raw).Trim() -replace "\r?\n", '\n'
    }
  }
  if ($PasswordFromEnv -and (Test-Path "Env:$PasswordFromEnv")) {
    $env:DB_PASSWORD = (Get-Item "Env:$PasswordFromEnv").Value
  } else {
    $secure = Read-Host 'Password' -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  }
  if (-not $env:DB_PASSWORD) { Fail 'Empty password.' }
  $env:DB_HOST = $dbHost; $env:DB_PORT = $port; $env:DB_USER = $user; $env:DB_NAME = $db
  $target = "${dbHost}:${port}/${db}"
  $env:MIGRATION_TARGET = $target
  $env:DIST_DIR = $DistDir

  # ---- 2. Build (private folder, never dist/) ----
  if (-not $SkipBuild) {
    Step "Build to $DistDir (does not touch dist/)"
    Run 'build' { npx tsc -p tsconfig.build.json --outDir $DistDir }
  }
  if (-not (Test-Path (Join-Path $DistDir 'database\data-source.js'))) { Fail "Build folder $DistDir is missing; run without -SkipBuild." }
  $ds = "$DistDir/database/data-source.js"

  # ---- 3. Check: connect and show the target ----
  Step 'Check connection (read-only)'
  Node-Eval @'
const m = require('mysql2/promise');
(async () => {
  const ca = process.env.DB_SSL_CA ? process.env.DB_SSL_CA.replace(/\\n/g, '\n') : undefined;
  const c = await m.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME, connectTimeout: 15000,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false', ...(ca ? { ca } : {}) } : undefined });
  const [[r]] = await c.query('SELECT VERSION() v, DATABASE() d');
  let tls = 'n/a';
  try { const [[s]] = await c.query("SHOW STATUS LIKE 'Ssl_cipher'"); tls = s && s.Value ? s.Value : 'no cipher reported'; } catch (e) { /* TiDB: optional */ }
  const [t] = await c.query('SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema = DATABASE()');
  console.log('Connected  : ' + process.env.DB_HOST + ':' + process.env.DB_PORT + ' / database ' + r.d);
  console.log('Server     : ' + r.v);
  console.log('TLS cipher : ' + tls + ' (DB_SSL=' + process.env.DB_SSL + ')');
  console.log('Tables now : ' + t[0].n + (t[0].n === 0 ? ' (empty database)' : ''));
  await c.end();
})().catch((e) => { console.error('Connection failed: ' + String(e.code || e.message).slice(0, 160)); process.exit(1); });
'@
  if ($LASTEXITCODE -ne 0) { Fail 'Cannot connect. Check host/port/user/password, TLS/CA and the IP allow-list.' }
  if ($Stage -eq 'Check') { return }

  # ---- 4. Migrate ----
  if ($Stage -in 'All', 'Migrate') {
    Step "Migrations: dry run for $target"
    $env:MIGRATION_APPROVED = 'deploy'
    Run 'migration:show' { npx typeorm migration:show -d $ds }
    if (Confirm-Typed $db "APPLY the pending [ ] migrations to $target") {
      Step 'Migrations: applying'
      Run 'migration:run' { npx typeorm migration:run -d $ds }
      Run 'migration:show (after)' { npx typeorm migration:show -d $ds }
    } elseif (-not $DryRunOnly) { Fail 'Cancelled before migrating.' }
    Remove-Item Env:MIGRATION_APPROVED -ErrorAction SilentlyContinue
  }

  # ---- 5. First ADMIN ----
  if ($Stage -in 'All', 'Admin') {
    Step 'Grant ADMIN to an EXISTING account (register it on the site first)'
    $email = (Read-Host 'Admin e-mail').Trim().ToLower()
    if ($email -notmatch '^[^\s@]+@[^\s@]+$') { Fail 'Invalid e-mail.' }
    Run 'grant-admin (dry run)' { node scripts/admin/grant-admin.cjs --email $email }
    if (Confirm-Typed $email "grant ADMIN to $email on $target") {
      Run 'grant-admin (execute)' { node scripts/admin/grant-admin.cjs --email $email --execute --confirm $email --target $target }
    } elseif (-not $DryRunOnly) { Fail 'Cancelled before granting ADMIN.' }
  }

  # ---- 6. Seed demo content ----
  if ($Stage -in 'All', 'Seed') {
    Step 'Seed demo content (idempotent; existing items are skipped)'
    if (-not $email) { $email = (Read-Host 'Admin e-mail used as author/audit actor').Trim().ToLower() }
    Run 'seed (dry run)' { node scripts/database/seed-demo-content.cjs --actor-email $email --status published }
    if (Confirm-Typed $db "INSERT the demo content into $target") {
      Run 'seed (execute)' { node scripts/database/seed-demo-content.cjs --actor-email $email --status published --execute --confirm $db --target $target }
    } elseif (-not $DryRunOnly) { Fail 'Cancelled before seeding.' }
  }

  # ---- 7. Read-only verification ----
  if ($Stage -in 'All', 'Verify') {
    Step 'Verify (read-only SQL checks)'
    Node-Eval @'
const m = require('mysql2/promise');
(async () => {
  const ca = process.env.DB_SSL_CA ? process.env.DB_SSL_CA.replace(/\\n/g, '\n') : undefined;
  const c = await m.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME, supportBigNumbers: true, bigNumberStrings: true,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false', ...(ca ? { ca } : {}) } : undefined });
  const q = async (s) => (await c.query(s))[0];
  const bad = [];
  const mig = (await q('SELECT COUNT(*) n FROM toeiclab_migrations'))[0].n;
  console.log('migrations applied      : ' + mig + ' (expected 6)'); if (Number(mig) !== 6) bad.push('migrations');
  const tabs = new Set((await q('SELECT table_name n FROM information_schema.tables WHERE table_schema = DATABASE()')).map((r) => r.n || r.N));
  for (const t of ['users', 'exam_attempts', 'content_items', 'admin_audit_log', 'review_schedules']) if (!tabs.has(t)) bad.push('missing table ' + t);
  console.log('tables                  : ' + tabs.size);
  const admins = (await q("SELECT COUNT(*) n FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'"))[0].n;
  console.log('active ADMIN accounts   : ' + admins); if (Number(admins) < 1) bad.push('no ADMIN');
  for (const r of await q("SELECT type, status, COUNT(*) n FROM content_items GROUP BY type, status ORDER BY type, status")) console.log('content ' + r.type + '/' + r.status + ' : ' + r.n);
  const pub = (await q("SELECT COUNT(*) n FROM content_items WHERE status = 'published'"))[0].n;
  if (Number(pub) < 15) bad.push('demo content not published (expected >= 15 published items)');
  const uq = await q("SELECT COUNT(*) n FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'review_schedules' AND index_name = 'one_pending' AND non_unique = 0");
  if (Number(uq[0].n) < 1) bad.push('unique index one_pending missing');
  await c.end();
  if (bad.length) { console.error('VERIFY FAILED: ' + bad.join('; ')); process.exit(1); }
  console.log('VERIFY OK');
})().catch((e) => { console.error('Verify failed: ' + String(e.code || e.message).slice(0, 160)); process.exit(1); });
'@
    if ($LASTEXITCODE -ne 0) { Fail 'Verification failed.' }
    Write-Host 'Note: the full API suites (verify-*-mysql.cjs) are bound to the local isolated DB (3307) and create test users, so they are NOT run here.'
    if ($BaseUrl) {
      Step "Health: $BaseUrl/health/ready"
      Run 'curl health' { curl.exe -s -i --max-time 30 "$BaseUrl/health/ready" }
    }
  }
  Write-Host ""; Write-Host "DONE ($Stage) on $target" -ForegroundColor Green
}
finally {
  foreach ($n in $targetEnvNames) { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }
  if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
