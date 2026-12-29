# Builds the Veilfinch Windows prototype as a single self-contained Veilfinch.exe,
# packages it with README-PROTOTYPE.txt as README.txt, and places the ZIP in
# public/downloads so the preview site can serve it.
#
# Usage (from anywhere):
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build-prototype.ps1

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$proj = Join-Path $root "windows\Veilfinch.Browser"
$out = Join-Path $root "windows\publish\win-x64"
$stage = Join-Path $env:TEMP ("veilfinch-prototype-zip-" + [guid]::NewGuid().ToString("N"))
$downloads = Join-Path $root "public\downloads"
$zip = Join-Path $downloads "Veilfinch-Windows-Prototype.zip"

Write-Host "Publishing Veilfinch (Release, win-x64, self-contained single file)..."
dotnet publish $proj -c Release -r win-x64 --self-contained true -o $out --nologo -v minimal
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed." }

if (-not (Test-Path (Join-Path $out "Veilfinch.exe"))) { throw "Veilfinch.exe was not produced." }

New-Item -ItemType Directory -Path $stage -Force | Out-Null
Copy-Item (Join-Path $out "Veilfinch.exe") (Join-Path $stage "Veilfinch.exe")
Copy-Item (Join-Path $root "windows\README-PROTOTYPE.txt") (Join-Path $stage "README.txt")

New-Item -ItemType Directory -Path $downloads -Force | Out-Null
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip -CompressionLevel Optimal
Remove-Item $stage -Recurse -Force

$size = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host "Built $zip ($size MB)"
