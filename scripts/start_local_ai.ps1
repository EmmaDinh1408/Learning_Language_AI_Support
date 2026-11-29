param(
    [string]$ServerPath,
    [string]$ModelPath,
    [ValidateRange(1024, 65535)][int]$Port = 18183
)

$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$models = Join-Path $repository 'backend/models/eve-benchmark'
if (!$ServerPath) {
    $server = Get-ChildItem -LiteralPath $models -Recurse -Filter 'llama-server.exe' -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($server) { $ServerPath = $server.FullName }
}
if (!$ModelPath) { $ModelPath = Join-Path $models 'Qwen3.5-2B-Q4_K_M.gguf' }
if (!$ServerPath -or !(Test-Path -LiteralPath $ServerPath -PathType Leaf)) { throw 'Set -ServerPath to llama-server.exe.' }
if (!(Test-Path -LiteralPath $ModelPath -PathType Leaf)) { throw 'Set -ModelPath to the Qwen GGUF file.' }
$ServerPath = (Resolve-Path -LiteralPath $ServerPath).Path
$ModelPath = (Resolve-Path -LiteralPath $ModelPath).Path
& $ServerPath --host 127.0.0.1 --port $Port -m $ModelPath -c 3072 --parallel 1 --reasoning off --alias eve-local
exit $LASTEXITCODE
