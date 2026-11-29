$ErrorActionPreference = "Stop"

$modelDirectory = Join-Path $PSScriptRoot "..\backend\models\piper"
New-Item -ItemType Directory -Force -Path $modelDirectory | Out-Null
$curl = Get-Command curl.exe -ErrorAction SilentlyContinue
if (-not $curl) {
  throw "curl.exe is required to download the local Vietnamese voice model."
}

$modelName = "vi_VN-vais1000-medium.onnx"
$revision = "e929968c3761f1c281875787685a745863db838d"
$baseUrl = "https://huggingface.co/rhasspy/piper-voices/resolve/$revision/vi/vi_VN/vais1000/medium"
$files = @(
  @{ Name = $modelName; Url = "$baseUrl/$modelName" },
  @{ Name = "$modelName.json"; Url = "$baseUrl/$modelName.json" }
)

foreach ($file in $files) {
  $destination = Join-Path $modelDirectory $file.Name
  if ((Test-Path -LiteralPath $destination) -and (Get-Item -LiteralPath $destination).Length -gt 0) {
    Write-Output "Already installed: $($file.Name)"
    continue
  }

  $temporaryFile = "$destination.download"
  try {
    Write-Output "Downloading $($file.Name)..."
    & $curl.Source --fail --location --retry 5 --retry-all-errors --retry-delay 2 --connect-timeout 30 --output $temporaryFile $file.Url
    if ($LASTEXITCODE -ne 0) {
      throw "Download failed for $($file.Name) with curl exit code $LASTEXITCODE."
    }
    if ((Get-Item -LiteralPath $temporaryFile).Length -eq 0) {
      throw "Downloaded file is empty: $($file.Name)"
    }
    Move-Item -LiteralPath $temporaryFile -Destination $destination -Force
  }
  finally {
    if (Test-Path -LiteralPath $temporaryFile) {
      Remove-Item -LiteralPath $temporaryFile
    }
  }
}

Write-Output "Offline Vietnamese EVE voice is ready."
