# Start Chungkhoan247 (production build) and share it through a Cloudflare Quick Tunnel.
# Usage:  powershell -ExecutionPolicy Bypass -File E:\bot\bot_2\vnstock-web\start-public.ps1 [-Build]
# The public https://*.trycloudflare.com link is printed below. Press Ctrl+C to stop both.
param([switch]$Build)

$ErrorActionPreference = "Stop"
$app = $PSScriptRoot
$cloudflared = "E:\tools\cloudflared\cloudflared.exe"
$port = 3210

Set-Location $app
if ($Build -or -not (Test-Path "$app\.next\BUILD_ID")) { npm run build }

Write-Host "Starting web server on http://localhost:$port ..."
$server = Start-Process -FilePath "npm.cmd" -ArgumentList "start" -WorkingDirectory $app -PassThru -NoNewWindow
try {
  for ($i = 0; $i -lt 60; $i++) {
    try { Invoke-WebRequest "http://localhost:$port/api/scan" -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch { Start-Sleep -Seconds 1 }
  }
  Write-Host "Opening Cloudflare tunnel (look for the https://....trycloudflare.com line) ..."
  & $cloudflared tunnel --no-autoupdate --url "http://localhost:$port"
} finally {
  Write-Host "Stopping web server ..."
  taskkill /PID $server.Id /T /F | Out-Null
}
