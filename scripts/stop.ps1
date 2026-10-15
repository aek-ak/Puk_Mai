param(
  [ValidateSet('all', 'web', 'asr')]
  [string]$Service = 'all'
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $pythonPath)) { throw 'Project Python environment was not found.' }
& $pythonPath (Join-Path $PSScriptRoot 'service_control.py') stop --service $Service
if ($LASTEXITCODE -ne 0) { throw 'Services did not stop. Check the service consoles.' }
