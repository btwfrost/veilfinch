using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("Veilfinch Setup")]
[assembly: AssemblyDescription("Veilfinch installer")]
[assembly: AssemblyProduct("Veilfinch")]
[assembly: AssemblyCompany("Veilfinch prototype")]
[assembly: AssemblyFileVersion("0.3.10.0")]
[assembly: AssemblyVersion("0.3.10.0")]

namespace VeilfinchSetup
{
    // Single-file installer for Veilfinch 0.3. The whole browser folder is embedded in
    // this EXE as "payload.zip". Running it extracts the files to
    // %LOCALAPPDATA%\Veilfinch (or --dir <folder>), creates Desktop and Start menu
    // shortcuts, and starts Veilfinch. Existing Profiles and updates folders are kept.
    //
    // Silent use (tests, scripted installs):
    //   Veilfinch-Setup-0.3.10.exe --silent --dir <folder> --no-launch
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            bool silent = false;
            bool noLaunch = false;
            string dir = null;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase)) silent = true;
                else if (string.Equals(a, "--no-launch", StringComparison.OrdinalIgnoreCase)) noLaunch = true;
                else if (string.Equals(a, "--dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) dir = args[++i];
            }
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
                    "Install Veilfinch 0.3.10 to:\n\n" + dir +
                    "\n\nBookmarks, saved passwords and settings already in that folder are kept. " +
                    "The installer is unsigned, so Windows may ask you to confirm.",
                    "Veilfinch Setup",
                    MessageBoxButtons.OKCancel,
                    MessageBoxIcon.Information);
                if (answer != DialogResult.OK) return 1;
            }

            try
            {
                Directory.CreateDirectory(dir);
                string tmp = Path.Combine(Path.GetTempPath(), "vf-setup-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(tmp);
                try
                {
                    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
                    {
                        if (s == null) throw new IOException("The installer payload is missing.");
                        using (ZipArchive zip = new ZipArchive(s, ZipArchiveMode.Read))
                        {
                            zip.ExtractToDirectory(tmp);
                        }
                    }
                    CopyTree(tmp, dir, 0);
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
                        "Veilfinch 0.3.10 is installed.\n\nBookmarks, saved passwords and history stay in normal windows; Private windows leave nothing.\n\nClick OK to open Veilfinch.",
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
            catch (Exception ex)
            {
                if (!silent)
                {
                    MessageBox.Show("Veilfinch Setup failed.\n\n" + ex.Message, "Veilfinch Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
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
