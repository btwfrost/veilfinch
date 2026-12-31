# Builds the Veilfinch 0.4.10 "Firefox engine" prototype:
#   - downloads the official LibreWolf portable ZIP (verified with the upstream SHA-256),
#     the signed AMO add-on uBlock Origin, and the test dependencies used
#     by scripts/verify-gecko.mjs (geckodriver + two CC0 sample videos)
#   - assembles a Veilfinch folder with a branded launcher (updater + Restart to update),
#     a Firefox/Gecko engine, Veilfinch prefs, a local start-page extension and policies
#   - patches engine branding (icons, brand name, Settings / error-page / about text)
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
    [string]$EngineVersion = "162.0.1-1",
    [string]$AppVersion = "0.4.10",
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

$lwUrl = "https://dl.librewolf.net/librewolf/$EngineVersion/librewolf-$EngineVersion-windows-x86_64-portable.zip"
$lwSha = "3ca1bfc67e3dcc41852f99f8f7886d50e6463981d96574d0c7dce2882d704e2d"
$ublockUrl = "https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi"
$rceditUrl = "https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe"
$geckodriverVersion = "0.36.0"
$geckodriverUrl = "https://github.com/mozilla/geckodriver/releases/download/v$geckodriverVersion/geckodriver-v$geckodriverVersion-win64.zip"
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
$lwZip = Get-Cached $lwUrl "librewolf-$EngineVersion-windows-x86_64-portable.zip"
$actualSha = (Get-FileHash $lwZip -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualSha -ne $lwSha) { throw "LibreWolf ZIP checksum mismatch: $actualSha" }
Write-Host "LibreWolf SHA-256 OK ($actualSha)"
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
& "$env:SystemRoot\System32\tar.exe" -xf $lwZip -C $unpack
if ($LASTEXITCODE -ne 0) { throw "Could not extract LibreWolf ZIP." }
$srcEngine = Join-Path $unpack "librewolf-$EngineVersion\LibreWolf"
if (-not (Test-Path $srcEngine)) { throw "Unexpected LibreWolf archive layout." }
Move-Item $srcEngine $engine

Write-Host "== 3/11 Brand the engine (files, icons, app info, private window, taskbar art)"
Rename-Item (Join-Path $engine "librewolf.exe") "veilfinch-engine.exe"
Remove-Item (Join-Path $engine "librewolf.ico") -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $brand "favicon.ico") (Join-Path $engine "veilfinch.ico") -Force
$exeVersion = "$AppVersion.0"

& $rcedit (Join-Path $engine "veilfinch-engine.exe") `
    --set-icon (Join-Path $brand "favicon.ico") `
    --set-file-version $exeVersion `
    --set-product-version $exeVersion `
    --set-version-string "ProductName" "Veilfinch" `
    --set-version-string "FileDescription" "Veilfinch browser (Firefox 162 / Gecko)" `
    --set-version-string "CompanyName" "Veilfinch" `
    --set-version-string "LegalCopyright" "Engine: LibreWolf / Mozilla Firefox, MPL-2.0. Veilfinch $AppVersion." `
    --set-version-string "InternalName" "veilfinch-engine" `
    --set-version-string "OriginalFilename" "veilfinch-engine.exe"
if ($LASTEXITCODE -ne 0) { throw "rcedit failed." }

# private_browsing.exe opens Private windows directly; give it the Veilfinch icon and name.
& $rcedit (Join-Path $engine "private_browsing.exe") `
    --set-icon (Join-Path $brand "favicon.ico") `
    --set-file-version $exeVersion `
    --set-product-version $exeVersion `
    --set-version-string "ProductName" "Veilfinch" `
    --set-version-string "FileDescription" "Veilfinch Private Window" `
    --set-version-string "CompanyName" "Veilfinch" `
    --set-version-string "LegalCopyright" "Engine: LibreWolf / Mozilla Firefox, MPL-2.0. Veilfinch $AppVersion." `
    --set-version-string "InternalName" "private_browsing" `
    --set-version-string "OriginalFilename" "private_browsing.exe"
if ($LASTEXITCODE -ne 0) { throw "rcedit failed for private_browsing.exe." }

# Helper programs in the engine folder still carried LibreWolf product names and
# descriptions (Task Manager > Details, crash dialogs). Give them Veilfinch metadata;
# only the version resource changes, the code stays the upstream LibreWolf build.
$extraExes = @(
    @("plugin-container.exe", "Veilfinch content process"),
    @("nmhproxy.exe", "Veilfinch notification helper"),
    @("notification-helper.exe", "Veilfinch notification helper"),
    @("desktop-launcher\desktop-launcher.exe", $null),
    @("uninstall\helper.exe", "Veilfinch helper")
)
foreach ($extra in $extraExes) {
    $extraPath = Join-Path $engine $extra[0]
    if (-not (Test-Path $extraPath)) { continue }
    $rceditArgs = @($extraPath, "--set-file-version", $exeVersion, "--set-product-version", $exeVersion,
        "--set-version-string", "ProductName", "Veilfinch",
        "--set-version-string", "CompanyName", "Veilfinch",
        "--set-version-string", "LegalCopyright", "Engine: LibreWolf / Mozilla Firefox, MPL-2.0. Veilfinch $AppVersion.")
    if ($extra[1]) { $rceditArgs += @("--set-version-string", "FileDescription", $extra[1]) }
    & $rcedit @rceditArgs
    if ($LASTEXITCODE -ne 0) { throw "rcedit failed for $($extra[0])." }
}

# application.ini is what the engine reports as its name (restart dialog, task manager,
# crash reports, taskbar groups). It said LibreWolf before.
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
        $xml = [IO.File]::ReadAllText($mp).Replace("#14171a", "#0c1712").Replace("#1c1b22", "#0c1712")
        [IO.File]::WriteAllText($mp, $xml, (New-Object Text.UTF8Encoding($false)))
    }
}
# Windows reads the manifest named after the executable; veilfinch-engine.exe used to be
# librewolf.exe, which is why pinned tiles still showed the LibreWolf name and logo.
$engineManifest = Join-Path $engine "firefox.VisualElementsManifest.xml"
if (Test-Path $engineManifest) {
    Copy-Item $engineManifest (Join-Path $engine "veilfinch-engine.VisualElementsManifest.xml") -Force
}
$launcherManifest = @"
<Application xmlns:xsi='http://www.w3.org/2001/XMLSchema-instance'>
  <VisualElements
      ShowNameOnSquare150x150Logo='on'
      Square150x150Logo='browser\VisualElements\VisualElements_150.png'
      Square70x70Logo='browser\VisualElements\VisualElements_70.png'
      ForegroundText='light'
      BackgroundColor='#0c1712'/>
</Application>
"@
[IO.File]::WriteAllText((Join-Path $engine "veilfinch-engine.VisualElementsManifest.xml"), $launcherManifest, (New-Object Text.UTF8Encoding($false)))

# Services.appinfo.name is compiled into xul.dll by LibreWolf; swap the same-length
# app-name strings so the engine reports Veilfinch (restart dialog, Task Manager).
& python $tools patch-xul $engine
if ($LASTEXITCODE -ne 0) { throw "xul.dll identity patch failed." }

Write-Host "== 4/11 Add Veilfinch preferences and extensions"
# 0.4.7: the LibreWolf base rewrites its site-compatibility, DRM and
# clear-on-exit prefs as user prefs (pref() = set on every start), which stops
# the Settings switches from sticking. Keep the same values as defaults
# (defaultPref) instead, so a choice made in Settings or about:config wins.
$baseCfgPath = Join-Path $engine "librewolf.cfg"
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

$exeSizeMb = [math]::Round((Get-Item (Join-Path $engine "veilfinch-engine.exe")).Length / 1MB, 1)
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
Write-Host "App version $AppVersion, engine $EngineVersion (Firefox 162 / LibreWolf base)."
if (Test-Path $setupOut) { Write-Host ("Installer: " + $setupOut + " (" + [math]::Round((Get-Item $setupOut).Length / 1MB, 1) + " MB)") }
if (Test-Path $zipOut) { Write-Host ("Portable ZIP: " + $zipOut + " (" + [math]::Round((Get-Item $zipOut).Length / 1MB, 1) + " MB)") }
if (Test-Path (Join-Path $StageRoot "payload.zip")) { Write-Host ("Update payload: " + (Join-Path $StageRoot "payload.zip")) }
