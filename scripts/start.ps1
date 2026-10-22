param(
  [switch]$Background,
  [switch]$Restart
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $pythonPath)) { throw 'Install the Python environment first. See README.md.' }
if (!(Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
if (!(Test-Path -LiteralPath 'dist\index.html')) {
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
}
if ($Restart) {
  & (Join-Path $PSScriptRoot 'stop.ps1')
}
New-Item -ItemType Directory -Path 'data' -Force | Out-Null
$running = @()
$hostedAsr = [bool](Select-String -LiteralPath '.env' -Pattern '^\s*ASR_PROVIDER\s*=\s*hosted\s*$' -Quiet)
foreach ($service in @(@{ Port=8001; Module='backend.asr_service:app'; Name='asr'; Health='/health' }, @{ Port=8000; Module='backend.main:app'; Name='web'; Health='/api/auth/config' })) {
  if ($hostedAsr -and $service.Name -eq 'asr') { Write-Output 'Hosted Isan ASR selected; local model worker is not started.'; continue }
  $alreadyRunning = $false
  try { Invoke-RestMethod -Uri "http://127.0.0.1:$($service.Port)$($service.Health)" -TimeoutSec 2 | Out-Null; $alreadyRunning = $true } catch {}
  if ($alreadyRunning) { Write-Output "$($service.Name) already running. Use -Restart to move it into new consoles."; continue }
  if ($Background) {
    $process = Start-Process -FilePath $pythonPath -ArgumentList @('-m','uvicorn',$service.Module,'--host','127.0.0.1','--port',"$($service.Port)",'--workers','1') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $projectRoot "data\$($service.Name).out.log") -RedirectStandardError (Join-Path $projectRoot "data\$($service.Name).err.log")
  } else {
    $shellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $runnerPath = Join-Path $PSScriptRoot 'run-service.ps1'
    $process = Start-Process -FilePath $shellPath -ArgumentList @('-NoExit','-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + $runnerPath + '"'),'-Service',$service.Name) -WorkingDirectory $projectRoot -WindowStyle Normal -PassThru
  }
  $running += @{ name=$service.Name; pid=$process.Id; background=[bool]$Background }
}
if ($running.Count -gt 0) {
  $running | ConvertTo-Json | Set-Content -LiteralPath 'data\started-processes.json'
}
Write-Output 'Open http://127.0.0.1:8000 (first model download can take several minutes).'
Write-Output 'Voice lab: http://127.0.0.1:8000/dev'
Write-Output 'Stop a foreground service with Ctrl+C in its console.'
Write-Output 'Stop all project services: powershell -File .\scripts\stop.ps1'
