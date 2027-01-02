# Builds Veilfinch 0.4.20 on the official Firefox ESR engine:
#   - downloads the official Firefox ESR installer (verified SHA-256), the signed AMO
#     add-on uBlock Origin, rcedit (brands the engine copy) and the test dependencies
#     used by scripts/verify-gecko.mjs (geckodriver + two CC0 sample videos)
#   - assembles a Veilfinch folder with a branded launcher (updater + Restart to update),
#     the unmodified Firefox ESR engine (keeps Mozilla VMP signatures for Widevine),
#     Veilfinch prefs, a local start-page extension and policies
#   - copies firefox.exe to veilfinch-engine.exe and brands the copy (bird icon,
#     Veilfinch name and version info) with rcedit, so Windows Task Manager shows
#     Veilfinch. The original signed firefox.exe and its .sig stay byte-identical for
#     the Widevine VMP check (Netflix); the .sig files are never edited.
#   - patches engine UI branding (icons, Settings / error-page / about text)
#   - builds the single-file installer EXE (payload.zip + Veilfinch-Setup-<version>.exe)
#     and the portable ZIP
#
# Usage (from anywhere):
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build-gecko.ps1
#   -SkipZip / -SkipInstaller skip the large output files (stage stays in %TEMP%\vf-gecko-build)
#
# Requirements: Windows 10/11 x64, Python 3, .NET Framework csc.exe (built into Windows),
# internet access for the first run (downloads are cached in %TEMP%\vf-gecko-cache).

param(
    [string]$EngineVersion = "153.9.0esr",
    [string]$AppVersion = "0.4.20",
    [string]$CacheDir = (Join-Path $env:TEMP "vf-gecko-cache"),
    [string]$StageRoot = (Join-Path $env:TEMP "vf-gecko-build"),
    [switch]$SkipZip,
    [switch]$SkipInstaller
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$gecko = Join-Path $root "gecko"
$brand = Join-Path $root "public\brand"
$downloads = Join-Path $root "public\downloads"
$zipOut = Join-Path $downloads ("Veilfinch-Portable-" + $AppVersion + ".zip")
$setupOut = Join-Path $downloads ("Veilfinch-Setup-" + $AppVersion + ".exe")
$tools = Join-Path $PSScriptRoot "gecko_tools.py"

$firefoxSetupUrl = "https://archive.mozilla.org/pub/firefox/releases/$EngineVersion/win64/en-US/Firefox%20Setup%20$EngineVersion.exe"
$firefoxSha = "7d63bd167a5bd61fb3a2b3ce2e49f56c6f56a1a28472bb4284d63bfbefa002c0"
$ublockUrl = "https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi"
$geckodriverVersion = "0.36.0"
$geckodriverUrl = "https://github.com/mozilla/geckodriver/releases/download/v$geckodriverVersion/geckodriver-v$geckodriverVersion-win64.zip"
$rceditVersion = "2.0.0"
$rceditUrl = "https://github.com/electron/rcedit/releases/download/v$rceditVersion/rcedit-x64.exe"
$mediaBase = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos"

New-Item -ItemType Directory -Path $CacheDir -Force | Out-Null
New-Item -ItemType Directory -Path $downloads -Force | Out-Null

function Get-Cached([string]$Url, [string]$Name) {
    $path = Join-Path $CacheDir $Name
    if (-not (Test-Path $path)) {
        Write-Host "Downloading $Name ..."
        & curl.exe -sS -L -m 900 -o $path $Url
        if ($LASTEXITCODE -ne 0) { throw "Download failed: $Url" }
    }
    return $path
}

Write-Host "== 1/11 Downloads (cached in $CacheDir)"
$firefoxSetup = Get-Cached $firefoxSetupUrl "firefox-$EngineVersion-setup.exe"
$actualSha = (Get-FileHash $firefoxSetup -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualSha -ne $firefoxSha) { throw "Firefox ESR installer checksum mismatch: $actualSha" }
Write-Host "Firefox ESR SHA-256 OK ($actualSha)"
$ublockXpi = Get-Cached $ublockUrl "ublock-origin.xpi"
$rcedit = Get-Cached $rceditUrl "rcedit-x64.exe"

# Test dependencies for scripts/verify-gecko.mjs (not part of the distribution).
$geckodriver = Join-Path $CacheDir "geckodriver.exe"
if (-not (Test-Path $geckodriver)) {
    $gdZip = Get-Cached $geckodriverUrl "geckodriver-v$geckodriverVersion-win64.zip"
    $gdTmp = Join-Path $CacheDir "_geckodriver_unpack"
    if (Test-Path $gdTmp) { Remove-Item $gdTmp -Recurse -Force }
    New-Item -ItemType Directory -Path $gdTmp -Force | Out-Null
    & "$env:SystemRoot\System32\tar.exe" -xf $gdZip -C $gdTmp
    if ($LASTEXITCODE -ne 0) { throw "Could not extract geckodriver." }
    Move-Item (Join-Path $gdTmp "geckodriver.exe") $geckodriver -Force
    Remove-Item $gdTmp -Recurse -Force
    Write-Host "Cached geckodriver $geckodriverVersion"
}
[void](Get-Cached "$mediaBase/flower.mp4" "flower.mp4")
[void](Get-Cached "$mediaBase/flower.webm" "flower.webm")

Write-Host "== 2/11 Unpack engine"
if (Test-Path $StageRoot) { Remove-Item $StageRoot -Recurse -Force }
$unpack = Join-Path $StageRoot "_unpack"
$app = Join-Path $StageRoot "Veilfinch"
$engine = Join-Path $app "engine"
New-Item -ItemType Directory -Path $unpack -Force | Out-Null
New-Item -ItemType Directory -Path $app -Force | Out-Null
& "$env:SystemRoot\System32\tar.exe" -xf $firefoxSetup -C $unpack
if ($LASTEXITCODE -ne 0) { throw "Could not extract Firefox ESR setup." }
$srcEngine = Join-Path $unpack "core"
if (-not (Test-Path $srcEngine)) { throw "Unexpected Firefox ESR archive layout." }
Move-Item $srcEngine $engine

Write-Host "== 3/11 Brand the engine UI (files, app info, taskbar art; signed binaries unchanged)"
Copy-Item (Join-Path $brand "favicon.ico") (Join-Path $engine "veilfinch.ico") -Force

# 0.4.16: Windows Task Manager takes the process name and icon from the running
# executable's resources. Copy the signed Mozilla firefox.exe to veilfinch-engine.exe
# and stamp the copy with the Veilfinch bird icon, name and version info (rcedit).
# The launcher runs the copy. The original firefox.exe and firefox.exe.sig stay
# byte-identical in engine\ because Firefox's Widevine VMP check (Netflix) reads them.
$brandedExe = Join-Path $engine "veilfinch-engine.exe"
Copy-Item (Join-Path $engine "firefox.exe") $brandedExe -Force
& $rcedit $brandedExe `
    --set-icon (Join-Path $brand "favicon.ico") `
    --set-file-version ("${AppVersion}.0") `
    --set-product-version $AppVersion `
    --set-version-string "CompanyName" "Veilfinch prototype" `
    --set-version-string "FileDescription" "Veilfinch" `
    --set-version-string "InternalName" "veilfinch-engine" `
    --set-version-string "LegalCopyright" "Veilfinch prototype. Engine: Firefox ESR $EngineVersion by Mozilla, MPL-2.0." `
    --set-version-string "OriginalFilename" "veilfinch-engine.exe" `
    --set-version-string "ProductName" "Veilfinch" `
    --set-version-string "Comments" "Veilfinch browser (Firefox ESR engine)"
if ($LASTEXITCODE -ne 0) { throw "rcedit could not brand veilfinch-engine.exe." }

# application.ini is what the launcher reads for the engine version; patch the name
# fields for our profile store. Do not edit firefox.exe, xul.dll or plugin-container.exe:
# their Mozilla VMP signatures (.sig files) are required for Netflix / Widevine.
$appIniPath = Join-Path $engine "application.ini"
$appIni = [IO.File]::ReadAllText($appIniPath)
foreach ($pair in @(@("Vendor", "Veilfinch"), @("Name", "Veilfinch"), @("RemotingName", "veilfinch"), @("Profile", "veilfinch"))) {
    $key = $pair[0]; $val = $pair[1]
    if ($appIni -match "(?m)^$key=.*$") {
        $appIni = [regex]::Replace($appIni, "(?m)^$key=.*$", "$key=$val")
    } else {
        $appIni = [regex]::Replace($appIni, "(?m)^\[App\]\r?$", "[App]`r`n$key=$val")
    }
}
[IO.File]::WriteAllText($appIniPath, $appIni, (New-Object Text.UTF8Encoding($false)))

# Start menu / taskbar / pinned tile art (Windows VisualElements = square logos).
$visSrc = Join-Path $gecko "overlay\visual"
$visDst = Join-Path $engine "browser\VisualElements"
New-Item -ItemType Directory -Path $visDst -Force | Out-Null
foreach ($f in @("VisualElements_150.png", "VisualElements_70.png", "PrivateBrowsing_150.png", "PrivateBrowsing_70.png")) {
    Copy-Item (Join-Path $visSrc $f) (Join-Path $visDst $f) -Force
}
foreach ($manifest in @("firefox.VisualElementsManifest.xml", "private_browsing.VisualElementsManifest.xml")) {
    $mp = Join-Path $engine $manifest
    if (Test-Path $mp) {
        $xml = [IO.File]::ReadAllText($mp).Replace("#14171a", "#0c1712").Replace("#1c1b22", "#0c1712").Replace("#20123a", "#0c1712")
        [IO.File]::WriteAllText($mp, $xml, (New-Object Text.UTF8Encoding($false)))
    }
}
# Windows looks for <exe name>.VisualElementsManifest.xml for Start tile art.
Copy-Item (Join-Path $engine "firefox.VisualElementsManifest.xml") (Join-Path $engine "veilfinch-engine.VisualElementsManifest.xml") -Force
Write-Host "== 4/11 Add Veilfinch preferences and extensions"
# The hardened preference base comes from LibreWolf settings (saved as
# gecko/overlay/veilfinch-base.cfg) and works as a Firefox autoconfig file.
# Keep site-compatibility, DRM and clear-on-exit prefs as defaults (defaultPref)
# so a choice made in Settings or about:config wins.
$baseCfgPath = Join-Path $engine "veilfinch.cfg"
Copy-Item (Join-Path $gecko "overlay\veilfinch-base.cfg") $baseCfgPath -Force
$userChoicePrefs = @(
  'browser\.contentblocking\.category', 'privacy\.history\.custom',
  'privacy\.sanitize\.sanitizeOnShutdown', 'privacy\.clearOnShutdown_v2\.\w+',
  'network\.cookie\.lifetimePolicy', 'librewolf\.webgl\.prompt',
  'network\.http\.referer\.XOriginTrimmingPolicy', 'beacon\.enabled',
  'network\.http\.prompt-temp-redirect', 'network\.auth\.subresource-http-auth-allow',
  'media\.eme\.enabled', 'media\.gmp-widevinecdm\.enabled',
  'media\.gmp-manager\.updateEnabled', 'media\.eme\.require-app-approval',
  'media\.hardware-video-decoding\.enabled',
  'browser\.sessionstore\.resume_from_crash'
)
$baseCfg = [IO.File]::ReadAllText($baseCfgPath)
$baseCfg = [regex]::Replace($baseCfg, '(?m)^pref\("(' + ($userChoicePrefs -join '|') + ')",', 'defaultPref("$1",')
[IO.File]::WriteAllText($baseCfgPath, $baseCfg, (New-Object Text.UTF8Encoding($false)))
Add-Content -Path $baseCfgPath -Value (Get-Content (Join-Path $gecko "overlay\veilfinch.cfg") -Raw -Encoding UTF8) -Encoding UTF8
$prefDir = Join-Path $engine "defaults\pref"
New-Item -ItemType Directory -Path $prefDir -Force | Out-Null
Copy-Item (Join-Path $gecko "overlay\local-settings.js") (Join-Path $prefDir "local-settings.js") -Force

$extDir = Join-Path $engine "distribution\veilfinch\extensions"
New-Item -ItemType Directory -Path $extDir -Force | Out-Null
Copy-Item $ublockXpi (Join-Path $extDir "ublock-origin.xpi") -Force
& python $tools pack-xpi (Join-Path $gecko "extension") (Join-Path $extDir "veilfinch-start.xpi")
if ($LASTEXITCODE -ne 0) { throw "Could not pack the Veilfinch start page extension." }

$policiesTemplate = Join-Path $engine "distribution\policies.template.json"
Copy-Item (Join-Path $gecko "overlay\policies.template.json") $policiesTemplate -Force
$chromeDir = Join-Path $engine "distribution\veilfinch\chrome"
New-Item -ItemType Directory -Path $chromeDir -Force | Out-Null
Copy-Item (Join-Path $gecko "overlay\userChrome.css") (Join-Path $chromeDir "userChrome.css") -Force
# Pre-resolve policies.json for the build folder (the launcher rewrites it at run time).
$policyJson = Get-Content $policiesTemplate -Raw -Encoding UTF8
$policyJson = $policyJson.Replace("__VF_UBLOCK__", ([Uri](Join-Path $extDir "ublock-origin.xpi")).AbsoluteUri)
$policyJson = $policyJson.Replace("__VF_START__", ([Uri](Join-Path $extDir "veilfinch-start.xpi")).AbsoluteUri)
[IO.File]::WriteAllText((Join-Path $engine "distribution\policies.json"), $policyJson, (New-Object Text.UTF8Encoding($false)))

Write-Host "== 5/11 Patch engine branding (browser + toolkit omni.ja)"
& python $tools patch-omni (Join-Path $engine "browser\omni.ja") $brand (Join-Path $gecko "overlay") (Join-Path $engine "omni.ja")
if ($LASTEXITCODE -ne 0) { throw "Branding patch failed." }

Write-Host "== 6/11 Compile the Veilfinch launcher (updater + Restart to update)"
$csc = Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "csc.exe (.NET Framework 4.x) not found." }
& $csc /nologo /target:winexe /platform:x64 /optimize+ `
    "/win32icon:$(Join-Path $brand 'favicon.ico')" `
    "/win32manifest:$(Join-Path $gecko 'launcher\app.manifest')" `
    "/out:$(Join-Path $app 'Veilfinch.exe')" `
    "/r:System.Windows.Forms.dll" `
    "/r:System.Drawing.dll" `
    "/r:System.IO.Compression.dll" `
    "/r:System.IO.Compression.FileSystem.dll" `
    (Join-Path $gecko "launcher\VeilfinchLauncher.cs")
if ($LASTEXITCODE -ne 0) { throw "Launcher compilation failed." }

Write-Host "== 7/11 Docs and notices"
Copy-Item (Join-Path $gecko "overlay\README.txt") (Join-Path $app "README.txt") -Force
Copy-Item (Join-Path $gecko "overlay\LICENSE-NOTICES.txt") (Join-Path $app "LICENSE-NOTICES.txt") -Force
New-Item -ItemType Directory -Path (Join-Path $app "Profiles\Default") -Force | Out-Null

Write-Host "== 8/11 Clean up staging helpers"
Remove-Item $unpack -Recurse -Force

$exeSizeMb = [math]::Round((Get-Item $brandedExe).Length / 1MB, 1)
$launcherSizeKb = [math]::Round((Get-Item (Join-Path $app "Veilfinch.exe")).Length / 1KB, 1)
Write-Host "Staged at $app (engine exe $exeSizeMb MB, launcher $launcherSizeKb KB)"

if (-not $SkipInstaller) {
    Write-Host "== 9/11 Single-file installer (.exe) + update payload"
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "build-installer.ps1") -Version $AppVersion -StageRoot $StageRoot -OutFile $setupOut
    if ($LASTEXITCODE -ne 0) { throw "Installer build failed." }
} else {
    Write-Host "== 9/11 Skipped installer (-SkipInstaller)"
}

if (-not $SkipZip) {
    Write-Host "== 10/11 Portable ZIP"
    & python $tools zip-dist $StageRoot $zipOut "Veilfinch"
    if ($LASTEXITCODE -ne 0) { throw "ZIP packaging failed." }
    Write-Host "Built $zipOut"
} else {
    Write-Host "== 10/11 Skipped ZIP (-SkipZip)"
}

Write-Host "== 11/11 Build summary"
Write-Host "App version $AppVersion, engine Firefox ESR $EngineVersion (signed Mozilla binaries unmodified; branded copy veilfinch-engine.exe)."
if (Test-Path $setupOut) { Write-Host ("Installer: " + $setupOut + " (" + [math]::Round((Get-Item $setupOut).Length / 1MB, 1) + " MB)") }
if (Test-Path $zipOut) { Write-Host ("Portable ZIP: " + $zipOut + " (" + [math]::Round((Get-Item $zipOut).Length / 1MB, 1) + " MB)") }
if (Test-Path (Join-Path $StageRoot "payload.zip")) { Write-Host ("Update payload: " + (Join-Path $StageRoot "payload.zip")) }
