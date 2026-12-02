# E03 启动本轮 API + Worker 宿主进程（仅 ai-hub-local 本项目，不碰其他项目）。
#
# 用法: pwsh scripts/local-evaluation/e03-start-services.ps1 -LogDir <dir>
# 前置: 依赖容器已 healthy；mock vLLM 已在 13900 监听。
# 环境旋钮与 local-stack.ps1 对齐；所有密钥/上游均为本地占位，不读真实 .env。
param(
  [string]$LogDir = "artifacts\local-evaluation\E03\round-A"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$LogPath = if ([System.IO.Path]::IsPathRooted($LogDir)) {
  $LogDir
} else {
  Join-Path $Root $LogDir
}
New-Item -ItemType Directory -Force -Path $LogPath | Out-Null

$env:DATABASE_URL = "postgres://ai_hub:ai_hub_local_only@127.0.0.1:15432/ai_hub"
$env:NODE_ENV = "development"
$env:DEMO_DATA_ENABLED = "true"
$env:COOKIE_SECRET = "ai-hub-local-cookie-secret-change-me"
$env:LOG_LEVEL = "info"
$env:OBJECT_STORAGE_DRIVER = "disk"
$env:STORAGE_DIRECTORY = ".storage/artifacts"
$env:ARTIFACT_UPLOAD_ENABLED = "false"
$env:OUTBOX_POLL_INTERVAL_MS = "1000"
$env:WORKER_METRICS_PORT = "9464"
$env:PUBLIC_ORIGIN = "http://127.0.0.1:18080"
$env:POSTGRES_PORT = "15432"
$env:API_PORT = "3001"
$env:MOCK_VLLM_PORT = $env:MOCK_VLLM_PORT ?? "13900"
$env:LLM_GATEWAY_HMAC_SECRET = $env:LLM_GATEWAY_HMAC_SECRET ?? "ai-hub-local-llm-hmac-secret-replace-me"
$env:LLM_GATEWAY_UPSTREAM_BASE_URL = $env:LLM_GATEWAY_UPSTREAM_BASE_URL ?? "http://127.0.0.1:$($env:MOCK_VLLM_PORT)/v1"

function Wait-Port {
  param([int]$Port, [string]$Name)
  # 冷启动（swc 注册 + Nest 初始化）在高负载下可能超过 60s；给到 150s 就绪预算，
  # 业务断言不在此放松。
  for ($i = 0; $i -lt 75; $i++) {
    Start-Sleep 2
    if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) {
      $pid0 = (Get-NetTCPConnection -State Listen -LocalPort $Port | Select-Object -First 1).OwningProcess
      Write-Host "$Name 启动，PID=$pid0，端口=$Port"
      return $pid0
    }
  }
  throw "$Name 未在 $Port 监听"
}

if (-not (Get-NetTCPConnection -State Listen -LocalPort 3001 -ErrorAction SilentlyContinue)) {
  $apiLog = Join-Path $LogPath "api-host.log"
  Start-Process -FilePath "corepack" -ArgumentList "pnpm@10.34.5","--filter","@ai-hub/api","start" `
    -WorkingDirectory $Root -RedirectStandardOutput $apiLog -RedirectStandardError "$apiLog.err" -WindowStyle Hidden
}
if (-not (Get-NetTCPConnection -State Listen -LocalPort 9464 -ErrorAction SilentlyContinue)) {
  $workerLog = Join-Path $LogPath "worker-host.log"
  Start-Process -FilePath "corepack" -ArgumentList "pnpm@10.34.5","--filter","@ai-hub/worker","start" `
    -WorkingDirectory $Root -RedirectStandardOutput $workerLog -RedirectStandardError "$workerLog.err" -WindowStyle Hidden
}

$apiPid = Wait-Port -Port 3001 -Name "API"
$workerPid = Wait-Port -Port 9464 -Name "Worker"

$processes = @{
  capturedAt = (Get-Date).ToUniversalTime().ToString("o")
  api = @{ pid = $apiPid; port = 3001 }
  worker = @{ pid = $workerPid; port = 9464 }
}
$processes | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $LogPath "services-processes.json") -Encoding utf8
Write-Host "E03 services ready: API=$apiPid Worker=$workerPid"
