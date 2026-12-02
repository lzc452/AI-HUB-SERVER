<#
.SYNOPSIS
  停止 E03 本轮确认归属的本项目宿主进程（API/Worker/mock vLLM）。
.DESCRIPTION
  按监听端口溯源进程链，仅终止链路中本项目启动的 node/cmd/pwsh；
  遇到 DoubaoWork.exe（宿主会话根）即止步，不杀其他项目进程。
  不操作容器、不执行 prune。
.PARAMETER Ports
  目标宿主端口，默认 3001(API) 9464(Worker) 13900(mock vLLM)。
#>
param(
  [int[]]$Ports = @(3001, 9464, 13900)
)

$ErrorActionPreference = "Stop"
$protectedRoots = @("DoubaoWork.exe")

function Get-AncestorChain {
  param([int]$LeafPid)
  $chain = @($LeafPid)
  $current = $LeafPid
  for ($i = 0; $i -lt 12; $i++) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$current" -ErrorAction SilentlyContinue
    if (-not $proc) { break }
    if ($protectedRoots -contains $proc.Name) { break }
    $parent = $proc.ParentProcessId
    if (-not $parent -or $parent -eq 0 -or $parent -eq $current) { break }
    $parentProc = Get-CimInstance Win32_Process -Filter "ProcessId=$parent" -ErrorAction SilentlyContinue
    if (-not $parentProc) { break }
    if ($protectedRoots -contains $parentProc.Name) { break }
    $chain += $parent
    $current = $parent
  }
  return $chain
}

foreach ($port in $Ports) {
  $conn = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if (-not $conn) {
    Write-Host "port $port 无监听进程，跳过。"
    continue
  }
  $leaf = $conn.OwningProcess
  $chain = Get-AncestorChain -LeafPid $leaf
  Write-Host "port $port -> 进程链: $($chain -join ' <- ')"
  foreach ($pidToStop in $chain) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$pidToStop" -ErrorAction SilentlyContinue
    if ($proc) {
      Write-Host "  stop $($proc.ProcessId) $($proc.Name)"
      Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
}

Start-Sleep -Seconds 2
foreach ($port in $Ports) {
  $still = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
  if ($still) { Write-Warning "port $port 仍被 PID $($still.OwningProcess -join ',') 占用" }
  else { Write-Host "port $port 已释放。" }
}
