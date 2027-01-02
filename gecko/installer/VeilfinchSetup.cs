using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("Veilfinch Setup")]
[assembly: AssemblyDescription("Veilfinch installer")]
[assembly: AssemblyProduct("Veilfinch")]
[assembly: AssemblyCompany("Veilfinch prototype")]
[assembly: AssemblyFileVersion("0.4.20.0")]
[assembly: AssemblyVersion("0.4.20.0")]

namespace VeilfinchSetup
{
    internal sealed class IntegrityException : Exception
    {
        public IntegrityException(string message) : base(message) { }
    }

    // Single-file installer for Veilfinch. The whole browser folder is embedded in
    // this EXE as "payload.zip" with its SHA-256 in "payload.sha256". Running it
    // verifies the payload before anything is extracted, extracts to a temporary
    // folder, checks the target folder (no running Veilfinch, no locked files that
    // would be overwritten), copies the files to %LOCALAPPDATA%\Veilfinch (or
    // --dir <folder>), creates Desktop and Start menu shortcuts, and starts
    // Veilfinch. Existing Profiles and updates folders are kept.
    //
    // Silent use (tests, scripted installs):
    //   Veilfinch-Setup-0.4.20.exe --silent --dir <folder> --no-launch
    // Integrity check only (no files written outside a temporary folder):
    //   Veilfinch-Setup-0.4.20.exe --self-check
    // Exit codes: 0 success, 3 integrity check failed, 1 other failure.
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            bool silent = false;
            bool noLaunch = false;
            bool selfCheck = false;
            string dir = null;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase)) silent = true;
                else if (string.Equals(a, "--no-launch", StringComparison.OrdinalIgnoreCase)) noLaunch = true;
                else if (string.Equals(a, "--self-check", StringComparison.OrdinalIgnoreCase)) selfCheck = true;
                else if (string.Equals(a, "--dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) dir = args[++i];
            }

            if (selfCheck) return RunSelfCheck();

            if (string.IsNullOrEmpty(dir))
            {
                dir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Veilfinch");
            }
            dir = Path.GetFullPath(dir);

            if (!silent)
            {
                DialogResult answer = MessageBox.Show(
                    "Install Veilfinch 0.4.20 to:\n\n" + dir +
                    "\n\nBookmarks, saved passwords and settings already in that folder are kept. " +
                    "The installer is unsigned, so Windows may ask you to confirm.",
                    "Veilfinch Setup",
                    MessageBoxButtons.OKCancel,
                    MessageBoxIcon.Information);
                if (answer != DialogResult.OK) return 1;
            }

            try
            {
                string tmp = Path.Combine(Path.GetTempPath(), "vf-setup-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(tmp);
                try
                {
                    string payloadCopy = Path.Combine(tmp, "payload.zip");
                    CopyEmbeddedPayload(payloadCopy);
                    VerifyPayloadHash(payloadCopy);
                    string filesDir = Path.Combine(tmp, "files");
                    ExtractPayloadSafely(payloadCopy, filesDir);
                    foreach (string required in new string[] { "Veilfinch.exe", "engine\\veilfinch-engine.exe", "engine\\firefox.exe", "engine\\firefox.exe.sig" })
                    {
                        if (!File.Exists(Path.Combine(filesDir, required)))
                        {
                            throw new IntegrityException("The installer payload is incomplete: " + required + " is missing.");
                        }
                    }
                    if (!File.Exists(Path.Combine(filesDir, "Veilfinch.exe")))
                    {
                        throw new IntegrityException("The installer payload does not contain Veilfinch.exe.");
                    }

                    // Nothing in the target folder is touched until every check passed.
                    if (Directory.Exists(dir)) PreflightTarget(filesDir, dir);
                    Directory.CreateDirectory(dir);
                    CopyTree(filesDir, dir, 0);
                }
                finally
                {
                    try { Directory.Delete(tmp, true); } catch { }
                }

                string exe = Path.Combine(dir, "Veilfinch.exe");
                if (!File.Exists(exe)) throw new IOException("Veilfinch.exe was not extracted.");

                if (!silent)
                {
                    CreateShortcuts(dir, exe);
                    // Tell the user setup is done first, then open Veilfinch when they
                    // click OK, so the new browser window is not hidden behind this
                    // dialog and setup cannot exit before Veilfinch has started.
                    MessageBox.Show(
                        "Veilfinch 0.4.20 is installed.\n\nBookmarks, saved passwords and history stay in normal windows; Private windows leave nothing.\n\nClick OK to open Veilfinch.",
                        "Veilfinch Setup",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information);
                    if (!noLaunch && !Launch(exe, dir))
                    {
                        MessageBox.Show(
                            "Veilfinch is installed, but could not be opened automatically.\n\nOpen it from the Desktop shortcut or the Start menu.",
                            "Veilfinch Setup",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information);
                    }
                }
                else if (!noLaunch)
                {
                    Launch(exe, dir);
                }
                return 0;
            }
            catch (IntegrityException ex)
            {
                if (!silent)
                {
                    MessageBox.Show(
                        "Installer integrity check failed.\n\n" + ex.Message +
                        "\n\nDownload Veilfinch Setup again and run the new file. No files were changed.",
                        "Veilfinch Setup",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                }
                return 3;
            }
            catch (Exception ex)
            {
                if (!silent)
                {
                    MessageBox.Show("Veilfinch Setup failed.\n\n" + ex.Message, "Veilfinch Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
            }
        }

        private static int RunSelfCheck()
        {
            string tmp = Path.Combine(Path.GetTempPath(), "vf-setup-check-" + Guid.NewGuid().ToString("N"));
            try
            {
                Directory.CreateDirectory(tmp);
                string payloadCopy = Path.Combine(tmp, "payload.zip");
                CopyEmbeddedPayload(payloadCopy);
                VerifyPayloadHash(payloadCopy);
                ValidatePayloadPaths(payloadCopy);
                using (ZipArchive zip = ZipFile.OpenRead(payloadCopy))
                {
                    foreach (string required in new string[] { "Veilfinch.exe", "engine/veilfinch-engine.exe", "engine/firefox.exe", "engine/firefox.exe.sig" })
                    {
                        if (zip.GetEntry(required) == null)
                        {
                            throw new IntegrityException("The installer payload is incomplete: " + required + " is missing.");
                        }
                    }
                }
                return 0;
            }
            catch (IntegrityException)
            {
                return 3;
            }
            catch
            {
                return 1;
            }
            finally
            {
                try { Directory.Delete(tmp, true); } catch { }
            }
        }

        private static void CopyEmbeddedPayload(string destPath)
        {
            try
            {
                using (Stream input = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
                {
                    if (input == null) throw new IntegrityException("The installer payload is missing.");
                    using (FileStream output = new FileStream(destPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        byte[] buffer = new byte[81920];
                        int read;
                        while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            output.Write(buffer, 0, read);
                        }
                    }
                }
            }
            catch (IntegrityException)
            {
                throw;
            }
            catch (Exception ex)
            {
                throw new IntegrityException("The installer payload could not be read (" + ex.Message + ").");
            }
        }

        private static void VerifyPayloadHash(string payloadPath)
        {
            string expected;
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.sha256"))
                {
                    if (s == null) throw new IntegrityException("The installer checksum is missing.");
                    using (StreamReader reader = new StreamReader(s, Encoding.ASCII))
                    {
                        expected = reader.ReadToEnd().Trim().ToLowerInvariant();
                    }
                }
            }
            catch (IntegrityException)
            {
                throw;
            }
            catch (Exception ex)
            {
                throw new IntegrityException("The installer checksum could not be read (" + ex.Message + ").");
            }
            if (expected.Length != 64) throw new IntegrityException("The installer checksum is missing or invalid.");
            for (int i = 0; i < expected.Length; i++)
            {
                char c = expected[i];
                if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')))
                {
                    throw new IntegrityException("The installer checksum is invalid.");
                }
            }

            string actual;
            using (SHA256 sha = SHA256.Create())
            using (FileStream fs = File.OpenRead(payloadPath))
            {
                byte[] hash = sha.ComputeHash(fs);
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                actual = sb.ToString();
            }
            if (!string.Equals(expected, actual, StringComparison.OrdinalIgnoreCase))
            {
                throw new IntegrityException("The installer file is damaged or incomplete (payload SHA-256 does not match).");
            }
        }

        // Maps a zip entry name to a path under rootWithSlash, rejecting rooted
        // paths, drive letters, alternate data streams, ".." segments, trailing
        // dots or spaces (Windows ignores them, so ".. " acts as ".."), invalid
        // characters and reserved device names (CON, NUL, COM1...).
        private static readonly string[] ReservedDeviceNames = new string[] {
            "CON", "PRN", "AUX", "NUL",
            "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
            "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
        };

        private static string SafeEntryPath(string entryName, string rootWithSlash)
        {
            string rel = entryName.Replace('/', '\\');
            if (rel.Length == 0) return null;
            if (Path.IsPathRooted(rel) || rel.IndexOf(':') >= 0 || rel.StartsWith("\\\\"))
            {
                throw new IntegrityException("The installer payload contains an unsafe path: " + entryName);
            }
            string[] parts = rel.Split(new char[] { '\\' }, StringSplitOptions.RemoveEmptyEntries);
            foreach (string rawPart in parts)
            {
                string part = rawPart.TrimEnd(' ', '.');
                if (part.Length == 0 || part == "." || part == ".." || part != rawPart)
                {
                    throw new IntegrityException("The installer payload contains an unsafe path: " + entryName);
                }
                foreach (char c in rawPart)
                {
                    if (c < 32 || "<>\"|?*".IndexOf(c) >= 0)
                    {
                        throw new IntegrityException("The installer payload contains an unsafe path: " + entryName);
                    }
                }
                int dot = part.IndexOf('.');
                string stem = dot >= 0 ? part.Substring(0, dot) : part;
                if (Array.IndexOf(ReservedDeviceNames, stem.ToUpperInvariant()) >= 0)
                {
                    throw new IntegrityException("The installer payload contains an unsafe path: " + entryName);
                }
            }
            string full = Path.GetFullPath(Path.Combine(rootWithSlash, rel));
            if (!full.StartsWith(rootWithSlash, StringComparison.OrdinalIgnoreCase))
            {
                throw new IntegrityException("The installer payload contains an unsafe path: " + entryName);
            }
            return full;
        }

        private static void ValidatePayloadPaths(string payloadPath)
        {
            string root = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "vf-payload-validate")).TrimEnd('\\') + "\\";
            try
            {
                using (ZipArchive zip = ZipFile.OpenRead(payloadPath))
                {
                    foreach (ZipArchiveEntry entry in zip.Entries)
                    {
                        SafeEntryPath(entry.FullName, root);
                    }
                }
            }
            catch (IntegrityException)
            {
                throw;
            }
            catch (Exception ex)
            {
                throw new IntegrityException("The installer payload is not a valid archive (" + ex.Message + ").");
            }
        }

        private static void ExtractPayloadSafely(string payloadPath, string extractDir)
        {
            string root = Path.GetFullPath(extractDir).TrimEnd('\\') + "\\";
            Directory.CreateDirectory(extractDir);
            try
            {
                using (ZipArchive zip = ZipFile.OpenRead(payloadPath))
                {
                    foreach (ZipArchiveEntry entry in zip.Entries)
                    {
                        string full = SafeEntryPath(entry.FullName, root);
                        if (full == null) continue;
                        string rel = entry.FullName.Replace('/', '\\');
                        if (rel.EndsWith("\\"))
                        {
                            Directory.CreateDirectory(full);
                            continue;
                        }
                        string parent = Path.GetDirectoryName(full);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                        entry.ExtractToFile(full, true);
                    }
                }
            }
            catch (IntegrityException)
            {
                throw;
            }
            catch (Exception ex)
            {
                throw new IntegrityException("The installer payload could not be extracted (" + ex.Message + ").");
            }
        }

        // Refuses the install before any copy when Veilfinch (or any other program)
        // is still running from the target folder or when a file that Setup would
        // overwrite is locked. A failed copy must never leave a half-updated folder.
        private static void PreflightTarget(string filesDir, string targetDir)
        {
            EnsureNoRunningProcessesFrom(targetDir);
            string root = Path.GetFullPath(filesDir).TrimEnd('\\') + "\\";
            foreach (string file in Directory.GetFiles(filesDir, "*", SearchOption.AllDirectories))
            {
                string rel = file.Substring(root.Length);
                string[] parts = rel.Split(new char[] { Path.DirectorySeparatorChar }, 2);
                if (parts.Length > 0 &&
                    (string.Equals(parts[0], "Profiles", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(parts[0], "updates", StringComparison.OrdinalIgnoreCase)))
                {
                    continue;
                }
                string dest = Path.Combine(targetDir, rel);
                if (!File.Exists(dest)) continue;
                try
                {
                    using (FileStream probe = new FileStream(dest, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
                }
                catch (IOException)
                {
                    throw new IOException("Cannot replace " + rel + " because it is in use or locked. Close Veilfinch and any program using the folder, then run Setup again. No files were changed.");
                }
                catch (UnauthorizedAccessException)
                {
                    throw new IOException("Cannot write " + rel + " (access denied). Close Veilfinch or use an account that can write the folder. No files were changed.");
                }
            }
        }

        private static void EnsureNoRunningProcessesFrom(string targetDir)
        {
            string root = Path.GetFullPath(targetDir).TrimEnd('\\') + "\\";
            int self = Process.GetCurrentProcess().Id;
            Process[] processes;
            try { processes = Process.GetProcesses(); }
            catch { return; }
            foreach (Process p in processes)
            {
                try
                {
                    int id;
                    string name;
                    try { id = p.Id; name = p.ProcessName; }
                    catch { continue; }
                    if (id == self) continue;
                    string path = null;
                    try { path = p.MainModule.FileName; }
                    catch { path = null; }
                    if (string.IsNullOrEmpty(path)) continue;
                    string full;
                    try { full = Path.GetFullPath(path); }
                    catch { continue; }
                    if (full.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                    {
                        throw new IOException("Veilfinch is still running from " + targetDir + " (" + name + "). Close Veilfinch and run Setup again. No files were changed.");
                    }
                }
                finally
                {
                    try { p.Dispose(); } catch { }
                }
            }
        }

        private static bool Launch(string exe, string dir)
        {
            try
            {
                ProcessStartInfo start = new ProcessStartInfo();
                start.FileName = exe;
                start.WorkingDirectory = dir;
                start.UseShellExecute = false;
                Process.Start(start);
                return true;
            }
            catch
            {
                try
                {
                    ProcessStartInfo shell = new ProcessStartInfo();
                    shell.FileName = exe;
                    shell.WorkingDirectory = dir;
                    shell.UseShellExecute = true;
                    Process.Start(shell);
                    return true;
                }
                catch
                {
                    return false;
                }
            }
        }

        // Extracts the payload over the target folder. Existing user data (Profiles) and
        // the updates folder from an older install are kept untouched.
        private static void CopyTree(string fromDir, string toDir, int depth)
        {
            foreach (string file in Directory.GetFiles(fromDir))
            {
                string name = Path.GetFileName(file);
                File.Copy(file, Path.Combine(toDir, name), true);
            }
            foreach (string srcDir in Directory.GetDirectories(fromDir))
            {
                string name = Path.GetFileName(srcDir);
                if (depth == 0 &&
                    (string.Equals(name, "Profiles", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(name, "updates", StringComparison.OrdinalIgnoreCase)))
                {
                    continue;
                }
                string dest = Path.Combine(toDir, name);
                Directory.CreateDirectory(dest);
                CopyTree(srcDir, dest, depth + 1);
            }
        }

        private static void CreateShortcuts(string dir, string exe)
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType == null) return;
                object shell = Activator.CreateInstance(shellType);
                string icon = Path.Combine(dir, "engine", "veilfinch.ico");
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                WriteShortcut(shell, Path.Combine(desktop, "Veilfinch.lnk"), exe, dir, icon);
                WriteShortcut(shell, Path.Combine(programs, "Veilfinch.lnk"), exe, dir, icon);
            }
            catch
            {
                // Shortcuts are a convenience; the install itself already succeeded.
            }
        }

        private static void WriteShortcut(object shell, string lnkPath, string target, string workDir, string icon)
        {
            try
            {
                Type t = shell.GetType();
                object lnk = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnkPath });
                Type lt = lnk.GetType();
                lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { target });
                lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { workDir });
                lt.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { "Veilfinch - fast private browser" });
                if (File.Exists(icon)) lt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { icon + ",0" });
                lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
            }
            catch
            {
                // Ignore one failed shortcut.
            }
        }
    }
}
