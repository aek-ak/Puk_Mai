param(
  [Parameter(Mandatory=$true)]
  [ValidateSet('web', 'asr')]
  [string]$Service
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
$serviceModule = if ($Service -eq 'asr') { 'backend.asr_service:app' } else { 'backend.main:app' }
$servicePort = if ($Service -eq 'asr') { 8001 } else { 8000 }
$Host.UI.RawUI.WindowTitle = "Pukmai | $($Service.ToUpper()) :$servicePort | Ctrl+C to stop"
Write-Host "Pukmai $($Service.ToUpper()) - http://127.0.0.1:$servicePort" -ForegroundColor Green
Write-Host 'Press Ctrl+C in this window to stop this service.'
Write-Host 'To stop both services: powershell -File .\scripts\stop.ps1'
Write-Host ''
& $pythonPath -m uvicorn $serviceModule --host 127.0.0.1 --port $servicePort --workers 1
