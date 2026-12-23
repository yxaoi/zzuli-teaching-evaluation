$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$extensionPath = Join-Path $projectRoot 'extension'
$distPath = Join-Path $projectRoot 'dist'
$archivePath = Join-Path $distPath '郑州轻工业大学-教学评教.zip'

& node (Join-Path $PSScriptRoot 'check.js')
if ($LASTEXITCODE -ne 0) { throw '插件检查未通过，未生成安装包。' }

New-Item -ItemType Directory -Path $distPath -Force | Out-Null
$instructions = @(
  '郑州轻工业大学 教学评教',
  '适用浏览器：Chrome、Edge',
  '',
  '安装',
  '1. 解压压缩包，保留解压后的文件夹。',
  '2. Chrome 打开 chrome://extensions；Edge 打开 edge://extensions。',
  '3. 开启“开发者模式”，点击“加载已解压的扩展程序”，选择 extension 文件夹。',
  '',
  '使用',
  '1. 登录自己的教务系统，刷新页面，进入“提交教学评价表”的课程列表。',
  '2. 打开浏览器右上角的“郑州轻工业大学 教学评教”扩展。',
  '3. 选择 3、5 或 8 秒间隔，点击“开始评教”，自动填写并提交。',
  '',
  '“仅填写”不会提交；运行中可停止。访问频繁时自动等待，请保持教务标签页打开。',
  '',
  '源码：https://github.com/yxaoi/zzuli-teaching-evaluation',
  '开源协议：MIT（见 LICENSE）'
)
$instructionsPath = Join-Path $distPath '使用说明.txt'
[System.IO.File]::WriteAllLines($instructionsPath, $instructions, [System.Text.UTF8Encoding]::new($false))
Compress-Archive -LiteralPath @($extensionPath, $instructionsPath, (Join-Path $projectRoot 'LICENSE')) -DestinationPath $archivePath -Force
Write-Output ('安装包：' + $archivePath)
