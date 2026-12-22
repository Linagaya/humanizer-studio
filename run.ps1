param(
  [string]$BaseUrl = "http://127.0.0.1:30000/v1",
  [string]$Model = "Qwen/Qwen2.5-7B-Instruct",
  [int]$Port = 8765
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$env:SGLANG_BASE_URL = $BaseUrl
$env:SGLANG_MODEL = $Model
$env:HUMANIZER_PORT = [string]$Port

Write-Host "Humanizer Studio: http://127.0.0.1:$Port"
Write-Host "SGLang: $BaseUrl (model: $Model)"
python server.py
