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
New-Item -ItemType Directory -Path 'data' -Force | Out-Null
$running = @()
foreach ($service in @(@{ Port=8001; Module='backend.asr_service:app'; Name='asr'; Health='/health' }, @{ Port=8000; Module='backend.main:app'; Name='web'; Health='/api/bootstrap' })) {
  $alreadyRunning = $false
  try { Invoke-RestMethod -Uri "http://127.0.0.1:$($service.Port)$($service.Health)" -TimeoutSec 2 | Out-Null; $alreadyRunning = $true } catch {}
  if ($alreadyRunning) { Write-Output "$($service.Name) already running on port $($service.Port)."; continue }
  $process = Start-Process -FilePath $pythonPath -ArgumentList @('-m','uvicorn',$service.Module,'--host','127.0.0.1','--port',"$($service.Port)") -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $projectRoot "data\$($service.Name).out.log") -RedirectStandardError (Join-Path $projectRoot "data\$($service.Name).err.log")
  $running += @{ name=$service.Name; pid=$process.Id }
}
$running | ConvertTo-Json | Set-Content -LiteralPath 'data\started-processes.json'
Write-Output 'Open http://127.0.0.1:8000 (first model download can take several minutes).'
Write-Output 'Voice lab: http://127.0.0.1:8000/dev'
