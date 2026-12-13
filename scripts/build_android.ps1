param(
    [string]$Gradle,
    [string]$SpeechAssets,
    [switch]$ZipformerTrial,
    [switch]$Offline,
    [ValidatePattern('^[0-9a-fA-F]{64}$')]
    [string]$PublishVerifiedSha256,
    [string]$CloudDemoEmail,
    [guid]$CloudDemoUserId,
    [securestring]$CloudDemoPassword
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$builtApk = Join-Path $root 'android/app/build/outputs/apk/debug/app-debug.apk'
$offlineApk = Join-Path $root 'android/app/build/outputs/offline/EVE.apk'
$releaseApk = Join-Path $root 'android/app/build/outputs/mobile-apk/EVE.apk'

function Write-EveApk([string]$Source, [string]$Destination, [string]$ExpectedSha256) {
    $folder = Split-Path -Parent $Destination
    New-Item -Path $folder -ItemType Directory -Force | Out-Null
    $temporary = Join-Path $folder ('.EVE-' + [guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::Copy($Source, $temporary)
        $hash = (Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash
        if ($ExpectedSha256 -and $hash -ne $ExpectedSha256) {
            throw 'The staged APK does not match the verified SHA-256.'
        }
        if (Test-Path -LiteralPath $Destination) {
            [IO.File]::Replace($temporary, $Destination, [NullString]::Value)
        } else {
            [IO.File]::Move($temporary, $Destination)
        }
        Write-Host "SHA-256: $hash"
        Get-Item -LiteralPath $Destination | Select-Object FullName, Length
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

if ($PublishVerifiedSha256) {
    if ($Gradle -or $SpeechAssets -or $ZipformerTrial -or
        $CloudDemoEmail -or $CloudDemoUserId -or $CloudDemoPassword) {
        throw '-PublishVerifiedSha256 publishes an existing staged APK and cannot be combined with build options.'
    }
    throw 'Manual APK promotion is disabled. Build and validate the Mobile Hybrid APK with this script.'
    return
}

$envFile = Join-Path $root 'frontend/.env.local'
if (Test-Path -LiteralPath $envFile) {
    foreach ($line in [IO.File]::ReadAllLines($envFile)) {
        if ($line -match '^\s*(EVE_SUPABASE_URL|EVE_SUPABASE_PUBLISHABLE_KEY)\s*=\s*(.*?)\s*$') {
            $name = $Matches[1]
            $value = $Matches[2].Trim().Trim('"').Trim("'")
            if (-not [Environment]::GetEnvironmentVariable($name, 'Process')) {
                [Environment]::SetEnvironmentVariable($name, $value, 'Process')
            }
        }
    }
}
$checkCloud = $CloudDemoEmail -or $CloudDemoUserId -or $CloudDemoPassword
if ($Offline) {
    if ($checkCloud) { throw 'Cloud demo checks cannot be combined with -Offline.' }
    $env:EVE_SUPABASE_URL = ''
    $env:EVE_SUPABASE_PUBLISHABLE_KEY = ''
    $supabaseUrl = ''
    $supabaseKey = ''
    $env:VITE_SUPABASE_URL = ''
    $env:VITE_SUPABASE_PUBLISHABLE_KEY = ''
} else {
    $supabaseUrl = $env:EVE_SUPABASE_URL
    $supabaseKey = $env:EVE_SUPABASE_PUBLISHABLE_KEY
    if ($supabaseUrl -cnotmatch '^https://dkxnhbzbyrthrlczbgii\.supabase\.co/?$' -or
        $supabaseKey -cnotmatch '^sb_publishable_[A-Za-z0-9_-]+$') {
        throw 'Mobile Hybrid builds require the configured Supabase project URL and publishable key.'
    }
    $env:VITE_SUPABASE_URL = $supabaseUrl.TrimEnd('/')
    $env:VITE_SUPABASE_PUBLISHABLE_KEY = $supabaseKey
}

if (!$Offline) {
  try {
    $keyCheck = Invoke-WebRequest -UseBasicParsing -Method Get -Uri "$($supabaseUrl.TrimEnd('/'))/auth/v1/settings" -Headers @{ apikey = $supabaseKey } -TimeoutSec 20
    if ([int]$keyCheck.StatusCode -ne 200) { throw 'Unexpected status.' }
  } catch {
    throw 'Supabase project/key validation failed; Mobile Hybrid build stopped.'
  }
}

if ($checkCloud) {
    if (!$CloudDemoEmail -or !$CloudDemoUserId -or $CloudDemoUserId -eq [guid]::Empty) {
        throw 'The optional gateway check requires CloudDemoEmail and CloudDemoUserId.'
    }
    $headers = @{ apikey = $supabaseKey }
    $supabaseUrl = $supabaseUrl.TrimEnd('/')
    $password = if ($CloudDemoPassword) { $CloudDemoPassword } else { Read-Host 'Supabase demo account password' -AsSecureString }
    $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    try {
        $body = @{
            email = $CloudDemoEmail
            password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer)
        } | ConvertTo-Json -Compress
        $session = Invoke-RestMethod -Method Post -Uri "$supabaseUrl/auth/v1/token?grant_type=password" `
            -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 15
    } catch {
        throw 'Supabase demo sign-in failed. Check project access and the demo credentials.'
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
        if (!$CloudDemoPassword) { $password.Dispose() }
        $body = $null
    }
    if ($session.user.id -ne $CloudDemoUserId.ToString() -or !$session.access_token) {
        throw 'Supabase returned an unexpected demo account.'
    }

    $headers.Authorization = "Bearer $($session.access_token)"
    $session = $null
    try {
        $result = Invoke-RestMethod -Method Post -Uri "$supabaseUrl/functions/v1/adult-ai-demo" `
            -Headers $headers -ContentType 'application/json' -Body '{"action":"demo","sample":"banana","locale":"vi"}' `
            -MaximumRedirection 0 -TimeoutSec 20
    } catch {
        $status = $_.Exception.Response.StatusCode
        throw "Hosted adult-ai-demo request failed ($status). Check deployment, allowlist, quota and provider secrets."
    } finally {
        $headers.Remove('Authorization')
    }
    if ($result.status -ne 'ok' -or $result.provider -isnot [string] -or
        $result.provider -cnotmatch '^[a-z0-9][a-z0-9_-]{0,39}$' -or $result.provider -eq 'offline' -or
        $result.text -isnot [string] -or [string]::IsNullOrWhiteSpace($result.text) -or $result.text.Length -gt 240) {
        throw 'Gateway did not return a verified online demo answer.'
    }
    Write-Host "Hosted adult-ai-demo returned an online answer from $($result.provider) at $([DateTime]::UtcNow.ToString('o'))."
}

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
if (!$env:ANDROID_HOME -and $env:ANDROID_SDK_ROOT) { $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT }
if (!$env:JAVA_HOME -or !$env:ANDROID_HOME) {
    $unityEditors = Join-Path $env:ProgramFiles 'Unity/Hub/Editor'
    if (Test-Path -LiteralPath $unityEditors) {
        $androidPlayer = Get-ChildItem -LiteralPath $unityEditors -Directory | Sort-Object LastWriteTime -Descending |
            ForEach-Object { Join-Path $_.FullName 'Editor/Data/PlaybackEngines/AndroidPlayer' } |
            Where-Object {
                (Test-Path -LiteralPath (Join-Path $_ 'OpenJDK/bin/java.exe')) -and
                (Test-Path -LiteralPath (Join-Path $_ 'SDK/platforms/android-36/android.jar'))
            } | Select-Object -First 1
        if ($androidPlayer) {
            if (!$env:JAVA_HOME) { $env:JAVA_HOME = Join-Path $androidPlayer 'OpenJDK' }
            if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $androidPlayer 'SDK' }
        }
    }
}
if (!$env:GRADLE_USER_HOME -and (Test-Path -LiteralPath $tools)) {
    $env:GRADLE_USER_HOME = Join-Path $tools 'gradle-cache'
}
$env:ANDROID_USER_HOME = Join-Path $tools 'android-user'
$debugKeystore = Join-Path $env:ANDROID_USER_HOME 'debug.keystore'
if (!(Test-Path -LiteralPath $debugKeystore)) {
    throw 'The previously verified EVE Android signing keystore is missing; refusing to build.'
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
$buildTools = Get-ChildItem -LiteralPath (Join-Path $env:ANDROID_HOME 'build-tools') -Directory |
  Sort-Object Name -Descending | Select-Object -First 1
if (!$buildTools) { throw 'Android Build Tools are required to validate the APK.' }
$apksigner = Join-Path $buildTools.FullName 'apksigner.bat'
$zipalign = Join-Path $buildTools.FullName 'zipalign.exe'
$aapt = Join-Path $buildTools.FullName 'aapt.exe'
foreach ($tool in @($apksigner, $zipalign, $aapt)) {
  if (!(Test-Path -LiteralPath $tool)) { throw 'Required Android APK validation tools are missing.' }
}
# apksigner can emit JDK warnings on stderr even when verification succeeds.
$signature = (& $apksigner verify --print-certs $builtApk | Out-String)
if ($LASTEXITCODE -ne 0 -or $signature -notmatch '(?im)Signer #1 certificate SHA-256 digest:\s*9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1') {
  throw 'APK signature does not match the versionCode 21 signing certificate.'
}
& $zipalign -c -P 16 -v 4 $builtApk *> $null
if ($LASTEXITCODE -ne 0) { throw 'APK ZIP/native-library alignment validation failed.' }
$badging = (& $aapt dump badging $builtApk 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0 -or $badging -notmatch "package: name='vn\.eve\.language'.*versionCode='26'.*versionName='5\.2\.0'" -or
    $badging -notmatch "sdkVersion:'24'" -or $badging -notmatch "targetSdkVersion:'35'") {
  throw 'APK manifest identity or SDK levels do not match the Mobile release requirements.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($builtApk)
try {
  $entries = @($archive.Entries | ForEach-Object { $_.FullName })
  if (!($entries -match '^lib/arm64-v8a/.+\.so$') -or !($entries -match '^lib/x86_64/.+\.so$')) {
    throw 'APK is missing a required native ABI.'
  }
  $nativeEntries = @($archive.Entries | Where-Object { $_.FullName -match '^lib/.+\.so$' })
  foreach ($nativeEntry in $nativeEntries) {
    $stream = $nativeEntry.Open()
    $memory = New-Object IO.MemoryStream
    try { $stream.CopyTo($memory); $elf = $memory.ToArray() } finally { $stream.Dispose(); $memory.Dispose() }
    if ($elf.Length -lt 64 -or $elf[4] -ne 2 -or $elf[5] -ne 1) {
      throw "Invalid 64-bit little-endian ELF library: $($nativeEntry.FullName)"
    }
    $programOffset = [BitConverter]::ToUInt64($elf, 32)
    $programEntrySize = [BitConverter]::ToUInt16($elf, 54)
    $programCount = [BitConverter]::ToUInt16($elf, 56)
    if ($programOffset + ($programEntrySize * $programCount) -gt $elf.Length) {
      throw "Invalid ELF program header table: $($nativeEntry.FullName)"
    }
    $loadCount = 0
    for ($index = 0; $index -lt $programCount; $index++) {
      $headerOffset = [int]($programOffset + ($index * $programEntrySize))
      if ([BitConverter]::ToUInt32($elf, $headerOffset) -eq 1) {
        $loadCount++
        $fileOffset = [BitConverter]::ToUInt64($elf, $headerOffset + 8)
        $virtualAddress = [BitConverter]::ToUInt64($elf, $headerOffset + 16)
        $alignment = [BitConverter]::ToUInt64($elf, $headerOffset + 48)
        if ($alignment -lt 16384 -or $alignment -eq 0 -or
            ($fileOffset % $alignment) -ne ($virtualAddress % $alignment)) {
          throw "Native ELF PT_LOAD segment is not 16 KB aligned: $($nativeEntry.FullName)"
        }
      }
    }
    if (!$loadCount) { throw "ELF has no PT_LOAD segments: $($nativeEntry.FullName)" }
  }
  if (!$Offline) {
    $dexText = ''
    foreach ($entry in $archive.Entries | Where-Object { $_.FullName -match '^classes\d*\.dex$' }) {
      $reader = New-Object IO.StreamReader($entry.Open())
      try { $dexText += $reader.ReadToEnd() } finally { $reader.Dispose() }
    }
    $webText = ''
    foreach ($entry in $archive.Entries | Where-Object { $_.FullName -like 'assets/web/assets/*.js' }) {
      $reader = New-Object IO.StreamReader($entry.Open())
      try { $webText += $reader.ReadToEnd() } finally { $reader.Dispose() }
    }
    if (!$dexText.Contains($supabaseUrl.TrimEnd('/')) -or !$dexText.Contains($supabaseKey) -or
        !$webText.Contains($supabaseUrl.TrimEnd('/')) -or !$webText.Contains($supabaseKey)) {
      throw 'APK is missing Supabase Cloud configuration in Android or frontend runtime.'
    }
  }
} finally {
  $archive.Dispose()
}
$apk = if ($Offline) { $offlineApk } else { $releaseApk }
Write-EveApk $builtApk $apk
