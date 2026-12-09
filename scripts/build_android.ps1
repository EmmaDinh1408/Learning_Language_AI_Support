param(
    [string]$Gradle,
    [string]$SpeechAssets,
    [switch]$ZipformerTrial
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$tools = Join-Path $root 'backend/models/android-toolchain'
if (!$env:JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $tools 'jdk'))) {
    $jdk = Get-ChildItem (Join-Path $tools 'jdk') -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin/java.exe') } |
        Select-Object -First 1
    if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
}
if (!$env:ANDROID_HOME -and (Test-Path -LiteralPath (Join-Path $tools 'sdk/platforms/android-36'))) {
    $env:ANDROID_HOME = Join-Path $tools 'sdk'
}
if (!$env:GRADLE_USER_HOME -and (Test-Path -LiteralPath $tools)) {
    $env:GRADLE_USER_HOME = Join-Path $tools 'gradle-cache'
}
if (!$env:ANDROID_USER_HOME -and (Test-Path -LiteralPath $tools)) {
    $env:ANDROID_USER_HOME = Join-Path $tools 'android-user'
}
if (!$Gradle) {
    $local = Join-Path $tools 'gradle/gradle-8.14.4/bin/gradle.bat'
    $Gradle = if (Test-Path -LiteralPath $local) { $local } else { 'gradle.bat' }
}
$options = @('--no-daemon', '--console=plain', '--max-workers=2', '-Dorg.gradle.vfs.watch=false',
    '-Dorg.gradle.jvmargs=-Xmx3072m -Dfile.encoding=UTF-8', '-p', (Join-Path $root 'android'))
if ($SpeechAssets) { $options += '-PeveSpeechAssets=' + (Resolve-Path -LiteralPath $SpeechAssets).Path }
if ($ZipformerTrial) { $options += '-PeveZipformerTrial=true' }
$options += ':app:assembleDebug'

Push-Location -LiteralPath (Join-Path $root 'frontend')
try {
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Web build failed.' }
} finally {
    Pop-Location
}
& $Gradle @options
if ($LASTEXITCODE -ne 0) { throw 'Android build failed.' }
$output = Join-Path $root 'dist-apk'
New-Item -Path $output -ItemType Directory -Force | Out-Null
$apk = Join-Path $output $(if ($ZipformerTrial) { 'EVE-zipformer-trial-debug.apk' } else { 'EVE-debug.apk' })
Copy-Item -LiteralPath (Join-Path $root 'android/app/build/outputs/apk/debug/app-debug.apk') -Destination $apk -Force
Get-Item -LiteralPath $apk | Select-Object FullName, Length
