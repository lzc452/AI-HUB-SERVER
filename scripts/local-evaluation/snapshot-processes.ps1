# 快照本项目 API(3001) / Worker(9464) 宿主进程链，写入指定 JSON。
# 用法: pwsh scripts/local-evaluation/snapshot-processes.ps1 -OutFile artifacts\local-evaluation\T03\api-old-processes.json
param(
  [Parameter(Mandatory = $true)][string]$OutFile
)

function Get-Chain {
  param([string]$Label, [int]$Port)
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if (-not $conn) { return @() }
  $result = @()
  $cur = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
  while ($cur) {
    $result += [pscustomobject]@{
      stage       = $Label
      pid         = $cur.ProcessId
      ppid        = $cur.ParentProcessId
      name        = $cur.Name
      commandLine = $cur.CommandLine
    }
    $cur = Get-CimInstance Win32_Process -Filter "ProcessId=$($cur.ParentProcessId)" -ErrorAction SilentlyContinue
  }
  return $result
}

$all = @(Get-Chain -Label "api" -Port 3001) + @(Get-Chain -Label "worker" -Port 9464)
$all | ConvertTo-Json -Depth 4 | Set-Content -Path $OutFile -Encoding utf8
$all | ForEach-Object { "{0} pid={1} ppid={2} name={3}" -f $_.stage, $_.pid, $_.ppid, $_.name }
