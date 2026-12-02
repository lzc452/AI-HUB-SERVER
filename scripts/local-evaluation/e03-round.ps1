<#
.SYNOPSIS
  E03 单轮：专用空环境安装/初始化/启动/full 评测（Round A 或 B）。

.DESCRIPTION
  仅操作 ai-hub-local 专用资源：
  - 停止本项目 API/Worker/mock 宿主进程（e03-stop-host.ps1，不碰其他项目）；
  - compose down -v 清理本项目容器/网络/归属卷（不删镜像、不全局 prune）；
  - 三仓按 lockfile 冻结重装（SERVER/PLATFORM pnpm frozen，PORTAL npm ci）；
  - 空库迁移 + 当日锚点 seed:local + 自检；
  - 起 mock vLLM / API / Worker / 网关，健康探活；
  - evaluate:local --mode full，run-id E03-round-<Round>。

  不读取真实 .env；不触碰 abacus-web/deploy/pentagi/pgvector/pgexporter 等其他项目。
  产物写入 artifacts/local-evaluation/E03/round-<Round>/。

.PARAMETER Round
  A 或 B。
.PARAMETER SkipInstall
  跳过 node_modules 删除与依赖重装（仅调试用；正式两轮必须保持默认执行安装）。
#>
param(
  [Parameter(Mandatory = $true)][ValidateSet("A", "B")][string]$Round,
  # 从隔离副本运行时，可将证据写回原 SERVER 的 E03 目录。
  [string]$EvidenceRoot,
  [switch]$SkipInstall,
  # 默认不递归删除 node_modules：冻结安装（pnpm --frozen-lockfile / npm ci）
  # 由包管理器按 lockfile 收敛依赖；仅在需要强制干净安装时显式开启。
  [switch]$PurgeNodeModules
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$ServerRoot = $Root
$WorkspaceRoot = Split-Path $ServerRoot -Parent
$PortalRoot = Join-Path $WorkspaceRoot "AI-HUB-PORTAL"
$PlatformRoot = Join-Path $WorkspaceRoot "AI-HUB-PLATFORM"
$Plugin = "C:\Program Files\Rancher Desktop\resources\resources\win32\docker-cli-plugins\docker-compose.exe"
$OutBase = if ($EvidenceRoot) {
  $EvidenceRoot
} else {
  Join-Path $Root "artifacts\local-evaluation\E03"
}
$Dir = Join-Path $OutBase "round-$Round"
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
# 工具沙箱的 C 盘临时目录曾出现 ENOSPC；本轮临时文件和 npm 日志固定在 D 盘证据目录。
$RuntimeTemp = Join-Path $Dir "runtime-temp"
$NpmCache = Join-Path $Dir "npm-cache"
New-Item -ItemType Directory -Force -Path $RuntimeTemp, $NpmCache | Out-Null
$env:TEMP = $RuntimeTemp
$env:TMP = $RuntimeTemp
$env:npm_config_cache = $NpmCache

$env:POSTGRES_PORT = "15432"
# 宿主 3900/3903 被 ai-hub-platform-garage 占用（归属其他项目，禁止改动）；
# 3904/3905 在 Rancher host-switch 上出现注册残留、S3 转发超时；本项目 Garage
# 映射到独立空闲宿主端口 3910(S3)/3911(admin)，D02 S3 探针经 GARAGE_ENDPOINT
# 直连本栈。
$env:GARAGE_S3_PORT = "3910"
$env:GARAGE_ADMIN_PORT = "3911"
$env:GARAGE_ENDPOINT = "http://127.0.0.1:3910"
$env:BASE_URL = "http://127.0.0.1:18080"
$env:DATABASE_URL = "postgres://ai_hub:ai_hub_local_only@127.0.0.1:15432/ai_hub"
$env:NODE_ENV = "development"
$env:DEMO_DATA_ENABLED = "true"
$env:COOKIE_SECRET = "ai-hub-local-cookie-secret-change-me"
$env:MOCK_VLLM_PORT = "13900"
$env:LLM_GATEWAY_HMAC_SECRET = "ai-hub-local-llm-hmac-secret-replace-me"
$env:LLM_GATEWAY_UPSTREAM_BASE_URL = "http://127.0.0.1:13900/v1"

function Compose([string[]]$ArgsList) {
  # Rancher backend 偶发 "timed out dialing Hyper-V socket"，对幂等的
  # up/down 步骤做有界重试（3 次、间隔 5s）；非后端类失败同样在末次抛出。
  $maxAttempts = 3
  for ($attempt = 1; $attempt -le $maxAttempts; $attempt += 1) {
    & $Plugin -H npipe:////./pipe/docker_engine -p ai-hub-local `
      -f (Join-Path $ServerRoot "compose.yaml") `
      -f (Join-Path $ServerRoot "compose.dev.yaml") `
      -f (Join-Path $ServerRoot "compose.local-gateway.yaml") @ArgsList
    if ($LASTEXITCODE -eq 0) { return }
    if ($attempt -eq $maxAttempts) {
      throw "compose $($ArgsList -join ' ') failed after $maxAttempts attempts"
    }
    Start-Sleep -Seconds 5
    Write-Host "[compose retry $attempt/$($maxAttempts - 1)] $($ArgsList -join ' ')"
  }
}

function Log($text) {
  $line = "[$(Get-Date -Format o)] $text"
  Write-Host $line
  Add-Content -Path (Join-Path $Dir "orchestrator.log") -Value $line -Encoding utf8
}

# Windows 上 Remove-Item -Recurse 删 pnpm 长路径/硬链接树极慢，且对目录 junction
# 存在递归进 target 的风险；改用 cmd rmdir /s /q（junction 只删链接不删目标）。
function Remove-Nm([string]$path) {
  if (Test-Path $path) {
    cmd /c rmdir /s /q "`"$path`"" | Out-Null
  }
}

# 1) 清理前只读清单
Log "inventory: before cleanup"
node (Join-Path $PSScriptRoot "e03-inventory.mjs") (Join-Path $Dir "inventory-before-cleanup.json")

# 2) 停止本项目宿主进程
Log "stop owned host processes"
pwsh -NoProfile -File (Join-Path $PSScriptRoot "e03-stop-host.ps1")

# 3) 清理本项目容器/网络/归属卷
Log "compose down -v (ai-hub-local only)"
Compose @("down", "-v", "--remove-orphans")

# 4) 清理后只读清单
Log "inventory: after cleanup"
node (Join-Path $PSScriptRoot "e03-inventory.mjs") (Join-Path $Dir "inventory-after-cleanup.json")

# 5) 三仓依赖安装（按 lockfile 冻结）
if (-not $SkipInstall) {
  if ($PurgeNodeModules) {
    Log "remove node_modules (SERVER/PLATFORM) [optional purge]"
    foreach ($nm in @(
      "node_modules", "apps\api\node_modules", "apps\worker\node_modules",
      "packages\config\node_modules", "packages\contracts\node_modules",
      "packages\database\node_modules", "packages\server\node_modules",
      "packages\testing\node_modules"
    )) {
      Remove-Nm (Join-Path $ServerRoot $nm)
    }
    Remove-Nm (Join-Path $PlatformRoot "node_modules")
  } else {
    Log "node_modules 保留；由 frozen-lockfile / npm ci 按 lockfile 收敛"
  }

  Push-Location $ServerRoot
  try {
    Log "install SERVER pnpm --frozen-lockfile"
    corepack pnpm@10.34.5 install --frozen-lockfile 2>&1 |
      Tee-Object (Join-Path $Dir "install-server.log")
    if ($LASTEXITCODE -ne 0) { throw "SERVER install failed" }

    # pnpm hoisted 布局只在各依赖包内链 workspace 包，root package.json 未声明
    # @ai-hub/* 依赖时不会在 root node_modules 建 junction；root 脚本
    # （seed/migrate/check 经 tsx）解析 @ai-hub/database 需要 root 链接。
    $workspaceLinks = @(
      @("config", "packages/config"),
      @("contracts", "packages/contracts"),
      @("database", "packages/database"),
      @("server", "packages/server"),
      @("testing", "packages/testing")
    )
    $wm = Join-Path $ServerRoot "node_modules/@ai-hub"
    New-Item -ItemType Directory -Force -Path $wm | Out-Null
    foreach ($pair in $workspaceLinks) {
      $link = Join-Path $wm $pair[0]
      if (-not (Test-Path $link)) {
        New-Item -ItemType Junction -Path $link -Target (Join-Path $ServerRoot $pair[1]) | Out-Null
      }
    }
  } finally { Pop-Location }

  Push-Location $PlatformRoot
  try {
    Log "install PLATFORM pnpm --frozen-lockfile"
    corepack pnpm@10.34.5 install --frozen-lockfile --ignore-workspace 2>&1 |
      Tee-Object (Join-Path $Dir "install-platform.log")
    if ($LASTEXITCODE -ne 0) { throw "PLATFORM install failed" }
  } finally { Pop-Location }

  Push-Location $PortalRoot
  try {
    Log "install PORTAL npm ci"
    npm ci 2>&1 | Tee-Object (Join-Path $Dir "install-portal.log")
    if ($LASTEXITCODE -ne 0) { throw "PORTAL install failed" }
  } finally { Pop-Location }
} else {
  Log "SkipInstall=true，跳过依赖重装"
}

# 6) 起依赖容器
Log "compose up deps --wait"
Compose @("up", "-d", "--wait", "postgres", "garage", "clamav")

# 7) 空库迁移 + 当日锚点 seed + 自检
Log "seed:local (migrate + accounts + dataset + check)"
Push-Location $ServerRoot
try {
  corepack pnpm@10.34.5 seed:local 2>&1 | Tee-Object (Join-Path $Dir "seed.log")
  if ($LASTEXITCODE -ne 0) { throw "seed:local failed" }
} finally { Pop-Location }

# 8) 种子计数快照
Log "db counts snapshot (seed)"
node (Join-Path $PSScriptRoot "e03-db-counts.mjs") (Join-Path $Dir "db-counts-seed.json")

# 9) mock vLLM 后台进程
$mockCapture = Join-Path $Dir "mock-vllm-capture.json"
$env:MOCK_VLLM_CAPTURE = $mockCapture
if (-not (Get-NetTCPConnection -State Listen -LocalPort 13900 -ErrorAction SilentlyContinue)) {
  Log "start mock vLLM :13900"
  Start-Process -FilePath "node" `
    -ArgumentList (Join-Path $PSScriptRoot "d02-mock-vllm.mjs") `
    -WorkingDirectory $ServerRoot `
    -RedirectStandardOutput (Join-Path $Dir "mock-vllm.log") `
    -RedirectStandardError (Join-Path $Dir "mock-vllm.err") `
    -WindowStyle Hidden
  Start-Sleep 2
}

# 10) API + Worker
Log "start API/Worker services"
pwsh -NoProfile -File (Join-Path $PSScriptRoot "e03-start-services.ps1") -LogDir (Join-Path $Dir "services")

# 11) 网关
Log "compose up gateway --wait"
Compose @("up", "-d", "--wait", "gateway")

# 12) 健康探活
$health = @("$(Get-Date -Format o)")
foreach ($u in @("/healthz", "/internal/health/live", "/internal/health/ready")) {
  try {
    $r = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:18080$u" -TimeoutSec 8
    $health += "GET 18080$u -> $($r.StatusCode)"
  } catch {
    $health += "GET 18080$u -> ERR $($_.Exception.Message)"
  }
}
try {
  $m = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:9464/internal/metrics" -TimeoutSec 8
  $health += "GET 9464/internal/metrics -> $($m.StatusCode)"
} catch { $health += "metrics ERR $($_.Exception.Message)" }
try {
  $v = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:13900/v1/models" -TimeoutSec 8
  $health += "GET 13900/v1/models -> $($v.StatusCode)"
} catch { $health += "mock ERR $($_.Exception.Message)" }
$health | Set-Content (Join-Path $Dir "health.log") -Encoding utf8
$health | ForEach-Object { Log $_ }

# 13) full 评测
Log "evaluate:local full run-id E03-round-$Round"
Push-Location $ServerRoot
try {
  node (Join-Path $Root "scripts\evaluate-local.mjs") `
    --mode full --base-url "http://127.0.0.1:18080" `
    --run-id "E03-round-$Round" --out $OutBase `
    2>&1 | Tee-Object (Join-Path $Dir "evaluate.log")
  $evalExit = $LASTEXITCODE
} finally { Pop-Location }
Log "evaluate exit=$evalExit"

# 14) 评测后计数与清单
node (Join-Path $PSScriptRoot "e03-db-counts.mjs") (Join-Path $Dir "db-counts-after.json")
node (Join-Path $PSScriptRoot "e03-inventory.mjs") (Join-Path $Dir "inventory-after-eval.json")

exit $evalExit
