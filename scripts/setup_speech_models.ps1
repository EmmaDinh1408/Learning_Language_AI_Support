$ErrorActionPreference = "Stop"

$modelRoot = Join-Path $PSScriptRoot "..\backend\models"
New-Item -ItemType Directory -Force -Path $modelRoot | Out-Null

$models = @(
  @{
    Name = "vosk-model-small-vn-0.4"
    Url = "https://alphacephei.com/vosk/models/vosk-model-small-vn-0.4.zip"
  },
  @{
    Name = "vosk-model-small-en-us-0.15"
    Url = "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip"
  },
  @{
    Name = "sherpa-onnx-zipformer-vi-30M-int8-2026-02-09"
    Url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-zipformer-vi-30M-int8-2026-02-09.tar.bz2"
    Files = @("encoder.int8.onnx", "decoder.onnx", "joiner.int8.onnx", "tokens.txt")
  }
)

foreach ($model in $models) {
  $destination = Join-Path $modelRoot $model.Name
  $requiredPaths = if ($model.Files) {
    $model.Files | ForEach-Object { Join-Path $destination $_ }
  } else {
    $destination
  }
  $missingPaths = $requiredPaths | Where-Object { -not (Test-Path -LiteralPath $_) }
  if (-not $missingPaths) {
    Write-Output "Already installed: $($model.Name)"
    continue
  }

  $extension = if ($model.Files) { "tar.bz2" } else { "zip" }
  $archive = Join-Path $modelRoot "$($model.Name).$extension"
  try {
    Write-Output "Downloading $($model.Name)..."
    if ($model.Files) {
      curl.exe --fail --location --retry 3 --output $archive $model.Url
      if ($LASTEXITCODE -ne 0) { throw "Download failed for $($model.Name)." }
      $members = $model.Files | ForEach-Object { "$($model.Name)/$_" }
      tar.exe -xf $archive -C $modelRoot @members
      if ($LASTEXITCODE -ne 0) { throw "Extraction failed for $($model.Name)." }
    } else {
      Invoke-WebRequest -Uri $model.Url -OutFile $archive
      Expand-Archive -LiteralPath $archive -DestinationPath $modelRoot -Force
    }
  }
  finally {
    if (Test-Path -LiteralPath $archive) {
      Remove-Item -LiteralPath $archive
    }
  }
}

Write-Output "Offline Vietnamese and English speech models are ready."
