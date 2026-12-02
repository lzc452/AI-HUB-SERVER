<#
.SYNOPSIS
  ai-hub-local 统一本地栈启动与健康验收脚本（L01）。

.DESCRIPTION
  按阶段拉起专用本地栈：依赖容器（postgres/garage/clamav）→ 迁移与 demo seed →
  API/Worker 宿主进程 → 前端静态产物 → 网关容器 → 健康检查。
  仅使用 ai-hub-local 专用资源；不执行生产迁移、不读取真实密钥、不触碰其他项目容器。

.PARAMETER Phase
  要执行的阶段，默认全部：deps, db, services, frontend, gateway, health。

.PARAMETER GatewayPort
  网关宿主回环端口，默认 18080（8080 被 deploy 项目 keycloak 占用，禁止触碰）。
  环境变量 GATEWAY_HOST_PORT 优先。

.PARAMETER RebuildFrontend
  强制重新构建 Portal / Console 静态产物；默认产物存在即跳过。

.PARAMETER SkipDbSeed
  跳过 demo seed（仅迁移）；默认执行 seed:local 并 check:local 自检。

.EXAMPLE
  pwsh scripts/local-stack.ps1
  pwsh scripts/local-stack.ps1 -Phase gateway,health
  GATEWAY_HOST_PORT=18080 pwsh scripts/local-stack.ps1
#>

param(
  [string]$PhaseCsv = "deps,db,services,frontend,gateway,health",
  [string]$GatewayPort = $env:GATEWAY_HOST_PORT ?? "18080",
  [switch]$RebuildFrontend,
  [switch]$SkipDbSeed
)

$ErrorActionPreference = "Stop"
$Phase = $PhaseCsv -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ }
$Root = Split-Path -Parent $PSScriptRoot
$PortalRoot = "D:\workspace\AI-HUB-PORTAL"
$PlatformRoot = "D:\workspace\AI-HUB-PLATFORM"
$Evidence = Join-Path $Root "artifacts\local-evaluation\L01"
New-Item -ItemType Directory -Force -Path $Evidence | Out-Null

$Compose = "C:\Program Files\Rancher Desktop\resources\resources\win32\docker-cli-plugins\docker-compose.exe"
# dev 覆盖层提供 15432/3900 等宿主端口映射；缺它会重建容器并丢掉端口映射。
$ComposeArgs = @(
  "-H", "npipe:////./pipe/docker_engine",
  "-p", "ai-hub-local",
  "-f", "compose.yaml",
  "-f", "compose.dev.yaml",
  "-f", "compose.local-gateway.yaml"
)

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
$env:GATEWAY_HOST_PORT = $GatewayPort
# CSRF Origin 校验必须对齐网关宿主入口：浏览器 Origin 由页面 URL 派生，
# 缺省回落 https://localhost 会令本地 http 联调的会话写操作 403
# CSRF_ORIGIN_REQUIRED。随网关端口参数生成，不写死 18080。
$env:PUBLIC_ORIGIN = "http://127.0.0.1:$GatewayPort"
# gateway nginx 固定回源宿主 3001；config 默认 3000，这里固定对齐。
$env:API_PORT = "3001"
# 宿主 5432 被其他项目占用（S04 既定口径），本栈固定映射到 15432。
$env:POSTGRES_PORT = "15432"

# 本地模型网关 mock 旋钮（D02/T03 复现用，仅本地占位）：
# - 未配 LLM_GATEWAY_UPSTREAM_BASE_URL 时，/v1 返回 503 gateway_not_configured；
# - 本地联调指向 127.0.0.1:MOCK_VLLM_PORT 的 mock vLLM
#   （node scripts/local-evaluation/d02-mock-vllm.mjs）；
# - HMAC 为本地占位值（≥32 字符），生产必须由密钥管理注入，脚本不读取真实 .env。
# - 注意：services 阶段复用已在运行的 API 进程；改动以下变量后需先停止本项目
#   API 宿主进程再重新启动，新环境变量才会生效。
$env:MOCK_VLLM_PORT = $env:MOCK_VLLM_PORT ?? "13900"
$env:LLM_GATEWAY_HMAC_SECRET = $env:LLM_GATEWAY_HMAC_SECRET ?? "ai-hub-local-llm-hmac-secret-replace-me"
$env:LLM_GATEWAY_UPSTREAM_BASE_URL = $env:LLM_GATEWAY_UPSTREAM_BASE_URL ?? "http://127.0.0.1:$($env:MOCK_VLLM_PORT)/v1"

function Invoke-Compose {
  param([string[]]$Service)
  & $Compose @ComposeArgs up -d --wait @Service
  if ($LASTEXITCODE -ne 0) { throw "compose up failed: $($Service -join ', ')" }
}

function Test-Port {
  param([int]$Port)
  return [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

function Get-PortPid {
  param([int]$Port)
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) { return $conn.OwningProcess }
  return $null
}

if ($Phase -contains "deps") {
  Write-Host "== [deps] postgres / garage / clamav =="
  Invoke-Compose @("postgres", "garage", "clamav")
}

if ($Phase -contains "db") {
  Write-Host "== [db] migrate + demo seed =="
  Push-Location $Root
  try {
    & corepack pnpm@10.34.5 migrate
    if ($LASTEXITCODE -ne 0) { throw "migrate failed" }
    if (-not $SkipDbSeed) {
      & corepack pnpm@10.34.5 seed:local
      if ($LASTEXITCODE -ne 0) { throw "seed:local failed" }
      & corepack pnpm@10.34.5 check:local
      if ($LASTEXITCODE -ne 0) { throw "check:local failed" }
    }
  } finally { Pop-Location }
}

if ($Phase -contains "services") {
  Write-Host "== [services] API 3001 / Worker 9464（仅复用或启动本项目进程） =="
  if (Test-Port 3001) {
    Write-Host "API 已在运行，PID=$(Get-PortPid 3001)，复用现有进程，不重启。"
  } else {
    $log = Join-Path $Evidence "api-host.log"
    Start-Process -FilePath "corepack" -ArgumentList "pnpm@10.34.5","--filter","@ai-hub/api","start" `
      -WorkingDirectory $Root -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) { Start-Sleep 2; if (Test-Port 3001) { $ready = $true; break } }
    if (-not $ready) { throw "API 未在 3001 监听，见 $log" }
    Write-Host "API 启动，PID=$(Get-PortPid 3001)。"
  }
  if (Test-Port 9464) {
    Write-Host "Worker 已在运行，PID=$(Get-PortPid 9464)，复用现有进程，不重启。"
  } else {
    $log = Join-Path $Evidence "worker-host.log"
    Start-Process -FilePath "corepack" -ArgumentList "pnpm@10.34.5","--filter","@ai-hub/worker","start" `
      -WorkingDirectory $Root -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) { Start-Sleep 2; if (Test-Port 9464) { $ready = $true; break } }
    if (-not $ready) { throw "Worker 未在 9464 监听，见 $log" }
    Write-Host "Worker 启动，PID=$(Get-PortPid 9464)。"
  }
}

if ($Phase -contains "frontend") {
  Write-Host "== [frontend] Portal / Console 静态产物 =="
  $PortalIndex = Join-Path $PortalRoot "dist\client\index.html"
  if ($RebuildFrontend -or -not (Test-Path $PortalIndex)) {
    Push-Location $PortalRoot
    try { & npm run build } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "Portal build failed" }
  } else { Write-Host "Portal 产物已存在，跳过构建。" }

  $ConsoleIndex = Join-Path $PlatformRoot "dist\index.html"
  if ($RebuildFrontend -or -not (Test-Path $ConsoleIndex)) {
    Push-Location $PlatformRoot
    try { & node node_modules\vite\bin\vite.js build } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "Console build failed" }
  } else { Write-Host "Console 产物已存在，跳过构建。" }
}

if ($Phase -contains "gateway") {
  Write-Host "== [gateway] nginx 统一网关 =="
  Invoke-Compose @("gateway")
}

if ($Phase -contains "health") {
  Write-Host "== [health] 网关与后端健康验收 =="
  $base = "http://127.0.0.1:$GatewayPort"
  $checks = @(
    @{ Name = "gateway-healthz"; Url = "$base/healthz" },
    @{ Name = "api-live"; Url = "$base/internal/health/live" },
    @{ Name = "api-ready"; Url = "$base/internal/health/ready" },
    @{ Name = "portal-home"; Url = "$base/internal/portal/home" }
  )
  foreach ($c in $checks) {
    $ok = $false
    for ($i = 0; $i -lt 20; $i++) {
      try {
        $r = Invoke-WebRequest -Uri $c.Url -UseBasicParsing -TimeoutSec 5
        if ($r.StatusCode -eq 200) { $ok = $true; break }
      } catch { Start-Sleep 2 }
    }
    if (-not $ok) { throw "健康检查失败: $($c.Name) $($c.Url)" }
    Write-Host "PASS $($c.Name) $($c.Url)"
  }
  Write-Host "统一栈就绪: $base"
}
