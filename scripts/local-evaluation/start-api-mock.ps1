# 以本地 mock 网关配置启动本项目 API 宿主进程（仅 ai-hub-local，不触碰其他项目）。
#
# 用途：D02/T03 联调时给 API 注入本地占位 HMAC 与本地 mock vLLM 上游地址。
# 不读取真实 .env；所有密钥均为本地占位值，可被同名环境变量覆盖。
# Worker 不由本脚本重启；既有 Worker 进程保持不变。
#
# 用法:
#   pwsh scripts/local-evaluation/start-api-mock.ps1
#   $env:LLM_GATEWAY_UPSTREAM_BASE_URL="http://127.0.0.1:13900/v1"
#   pwsh scripts/local-evaluation/start-api-mock.ps1
param(
  [string]$LogDir = "artifacts\local-evaluation\D02"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
New-Item -ItemType Directory -Force -Path (Join-Path $Root $LogDir) | Out-Null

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
# gateway nginx 固定回源 3001（infra/gateway/nginx.gateway.conf），宿主 API 必须监听 3001。
$env:API_PORT = "3001"

# 本地 mock 旋钮（占位；生产须由密钥管理注入，不读真实 .env）。
$env:MOCK_VLLM_PORT = $env:MOCK_VLLM_PORT ?? "13900"
$env:LLM_GATEWAY_HMAC_SECRET = $env:LLM_GATEWAY_HMAC_SECRET ?? "ai-hub-local-llm-hmac-secret-replace-me"
$env:LLM_GATEWAY_UPSTREAM_BASE_URL = $env:LLM_GATEWAY_UPSTREAM_BASE_URL ?? "http://127.0.0.1:$($env:MOCK_VLLM_PORT)/v1"

if (Get-NetTCPConnection -State Listen -LocalPort 3001 -ErrorAction SilentlyContinue) {
  Write-Host "3001 已被占用：如需注入 mock 环境，请先停止本项目旧 API 进程再执行本脚本。"
  exit 1
}

$log = Join-Path $Root $LogDir "api-host-mock.log"
Start-Process -FilePath "corepack" -ArgumentList "pnpm@10.34.5","--filter","@ai-hub/api","start" `
  -WorkingDirectory $Root -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep 2
  if (Get-NetTCPConnection -State Listen -LocalPort 3001 -ErrorAction SilentlyContinue) { $ready = $true; break }
}
if (-not $ready) { throw "API 未在 3001 监听，见 $log" }

$pid0 = (Get-NetTCPConnection -State Listen -LocalPort 3001 | Select-Object -First 1).OwningProcess
Write-Host "API(mock) 启动，PID=$pid0，日志=$log"

& pwsh -File (Join-Path $PSScriptRoot "snapshot-processes.ps1") -OutFile (Join-Path $Root $LogDir "api-mock-processes.json")
