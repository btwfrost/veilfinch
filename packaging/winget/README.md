# winget manifests (not submitted yet)

These files describe Veilfinch 0.4.14 for the Windows Package Manager catalog
(`winget install Veilfinch.Veilfinch`). They are **not yet in the winget
catalog**: submitting them means opening a pull request to
`microsoft/winget-pkgs` from a GitHub account with 2FA, and the winget
validation bot must pass it.

To submit:

1. Fork `microsoft/winget-pkgs`.
2. Copy this folder to `manifests/v/Veilfinch/Veilfinch/0.4.14/` (the three
   `.yaml` files).
3. Optionally run `winget validate --manifest <folder>` and
   `winget install --manifest <folder>` on Windows.
4. Open a pull request titled `New package: Veilfinch.Veilfinch version 0.4.14`.

The installer points at the portable ZIP `Veilfinch-Portable.zip` on the
GitHub release `v0.4.14`; `InstallerSha256` is its SHA-256 (upper case, as
winget expects). Release assets use the fixed names `Veilfinch-Setup.exe`,
`Veilfinch-Portable.zip` and `Veilfinch-Update.zip` (the version is in the
tag, not the asset name). Update the version, URL and hash for each release.

The Scoop bucket works today without a submission: see `bucket/veilfinch.json`
in the repository root.
