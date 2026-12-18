#requires -Version 5.1
<#
.SYNOPSIS
  Starts the ToeicLab trial backend on http://127.0.0.1:3102 against the isolated MySQL
  instance on 127.0.0.1:3307 (toeiclab_migration_test) with AUTH_MODE=session and
  AUTH_ORIGIN=https://localhost:3001. Does not modify .env or write secrets to repo.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Fixed target, dedicated trial_app and UUID check in the shared launcher.
Push-Location (Join-Path $PSScriptRoot '..\..')
try {
    node scripts/database/trial-backend.cjs
    if ($LASTEXITCODE -ne 0) { throw 'Trial backend failed to start.' }
} finally {
    Pop-Location
}
