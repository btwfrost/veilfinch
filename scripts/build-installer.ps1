# Builds the single-file Veilfinch installer EXE and the update payload from a staged build:
#   - <StageRoot>\payload.zip                       (app files, no Profiles / updates; also used by the updater)
#   - public\downloads\Veilfinch-Setup-0.4.19.exe   (installer with payload.zip embedded)
#
# Usage (usually called by build-gecko.ps1; can be run alone after a build):
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build-installer.ps1
#
# Requirements: Windows 10/11 x64, Python 3, .NET Framework csc.exe.

param(
    [string]$Version = "0.4.19",
    [string]$StageRoot = (Join-Path $env:TEMP "vf-gecko-build"),
    [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$brand = Join-Path $root "public\brand"
$tools = Join-Path $PSScriptRoot "gecko_tools.py"
$app = Join-Path $StageRoot "Veilfinch"
$payload = Join-Path $StageRoot "payload.zip"
if (-not $OutFile) { $OutFile = Join-Path $root ("public\downloads\Veilfinch-Setup-" + $Version + ".exe") }

foreach ($required in @("Veilfinch.exe", "engine\veilfinch-engine.exe", "engine\firefox.exe", "engine\firefox.exe.sig")) {
    if (-not (Test-Path (Join-Path $app $required))) {
        throw "Stage not found or incomplete at $app ($required missing). Run scripts/build-gecko.ps1 first."
    }
}

Write-Host "== Installer 1/3 Pack payload"
& python $tools zip-payload $app $payload
if ($LASTEXITCODE -ne 0) { throw "Payload packaging failed." }

Write-Host "== Installer 2/3 Compile Veilfinch Setup"
# The installer verifies this checksum before it extracts anything.
$payloadSha = (Get-FileHash $payload -Algorithm SHA256).Hash.ToLowerInvariant()
$shaFile = Join-Path $StageRoot "payload.sha256"
[IO.File]::WriteAllText($shaFile, $payloadSha, (New-Object Text.UTF8Encoding($false)))
$csc = Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "csc.exe (.NET Framework 4.x) not found." }
New-Item -ItemType Directory -Path (Split-Path -Parent $OutFile) -Force | Out-Null
& $csc /nologo /target:winexe /platform:x64 /optimize+ `
    "/win32icon:$(Join-Path $brand 'favicon.ico')" `
    "/win32manifest:$(Join-Path (Join-Path $root 'gecko') 'launcher\app.manifest')" `
    "/out:$OutFile" `
    "/r:System.Windows.Forms.dll" `
    "/r:System.IO.Compression.dll" `
    "/r:System.IO.Compression.FileSystem.dll" `
    "/resource:$payload,payload.zip" `
    "/resource:$shaFile,payload.sha256" `
    (Join-Path (Join-Path $root 'gecko') "installer\VeilfinchSetup.cs")
if ($LASTEXITCODE -ne 0) { throw "Installer compilation failed." }

$sizeMb = [math]::Round((Get-Item $OutFile).Length / 1MB, 1)
Write-Host "== Installer 3/3 Done: $OutFile ($sizeMb MB)"
