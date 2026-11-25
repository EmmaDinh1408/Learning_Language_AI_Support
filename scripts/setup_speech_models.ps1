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
  }
)

foreach ($model in $models) {
  $destination = Join-Path $modelRoot $model.Name
  if (Test-Path -LiteralPath $destination) {
    Write-Output "Already installed: $($model.Name)"
    continue
  }

  $archive = Join-Path $modelRoot "$($model.Name).zip"
  try {
    Write-Output "Downloading $($model.Name)..."
    Invoke-WebRequest -Uri $model.Url -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $modelRoot -Force
  }
  finally {
    if (Test-Path -LiteralPath $archive) {
      Remove-Item -LiteralPath $archive
    }
  }
}

Write-Output "Offline Vietnamese and English speech models are ready."
