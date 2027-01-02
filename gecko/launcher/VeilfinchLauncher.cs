using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Veilfinch")]
[assembly: AssemblyDescription("Veilfinch - private browser and launcher (Firefox engine prototype)")]
[assembly: AssemblyProduct("Veilfinch")]
[assembly: AssemblyCompany("Veilfinch prototype")]
[assembly: AssemblyFileVersion("0.4.20.0")]
[assembly: AssemblyVersion("0.4.20.0")]
[assembly: AssemblyInformationalVersion("0.4.20 Firefox-engine prototype")]

namespace Veilfinch
{
    internal static class Program
    {
        internal const string AppVersion = "0.4.20";
        private const string DefaultUpdateUrl = "https://veilfinch.com/updates/stable.json";
        // ClearURLs was bundled up to 0.3.7. Its Netflix rule removed jbv, tctx and
        // trackId from every request and broke episode/season links and sign-in. The
        // 0.3.8 policy no longer installs it, but Firefox keeps an add-on that is
        // already in a profile, so profiles from older builds are cleaned below.
        private const string LegacyClearUrlsId = "{74145f27-f039-47ce-a470-a662b129930a}";
        private const string LegacyClearUrlsToken = "74145f27-f039-47ce-a470-a662b129930a";

        [STAThread]
        private static int Main(string[] args)
        {
            // Give the launcher, its helpers and the engine it starts the stable
            // Veilfinch taskbar identity, even when an update restart inherited an old
            // engine group id from the previous process.
            VeilfinchWindowBranding.SetProcessIdentity();
            // .NET Framework's HttpWebRequest defaults to old TLS versions, which
            // veilfinch.com (Cloudflare) and GitHub refuse. Enable TLS 1.2 and 1.3 first.
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)(3072 | 12288);
            }
            catch
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
            }
            try
            {
                return Run(args);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Veilfinch could not start.\n\n" + ex.Message,
                    "Veilfinch",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }
        }

        private static bool HasFlag(string[] args, string flag)
        {
            foreach (string a in args)
            {
                if (string.Equals(a, flag, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static int Run(string[] args)
        {
            DateTime startedAt = DateTime.UtcNow;
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string engineDir = Path.Combine(appDir, "engine");
            // 0.4.16: the running browser is the Veilfinch-branded copy
            // veilfinch-engine.exe (bird icon and Veilfinch version info). The original
            // signed firefox.exe and its .sig file stay unmodified in engine\ for the
            // Widevine VMP check (Netflix).
            string engineExe = Path.Combine(engineDir, "veilfinch-engine.exe");
            if (!File.Exists(engineExe)) engineExe = Path.Combine(engineDir, "firefox.exe");

            // A previous self-update renamed the old launcher to Veilfinch.exe.old.
            CleanupOldLauncherFiles(appDir);

            // Update helper modes (used by the in-app updater and by the tests).
            if (HasFlag(args, "--check-update")) return RunCheckUpdate(appDir);
            if (HasFlag(args, "--apply-update")) return RunApplyUpdate(appDir);
            if (HasFlag(args, "--download-update")) return RunDownloadUpdate(appDir);
            if (HasFlag(args, "--restart-to-update")) return RunRestartToUpdate(appDir, startedAt, GetRestartRequest(args));

            if (!File.Exists(engineExe))
            {
                MessageBox.Show(
                    "The Veilfinch engine folder is missing or incomplete.\n\n" +
                    "Run the Veilfinch installer again, or extract the whole ZIP file and keep Veilfinch.exe next to the engine folder.",
                    "Veilfinch",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }

            // Remove files and shortcuts left by LibreWolf-branded builds.
            CleanupObsoleteBranding(appDir, engineDir);
            // 0.4.16: put the taskbar jump list under the same Veilfinch.Browser id
            // as the taskbar group, so right-click shows New tab, New window, New
            // private window and recent pages again.
            RegisterTaskbarIdentity(engineDir);

            // --prepare-only does the first-run setup (policies, hidden priming, theme,
            // user.js) and then returns without opening the browser. Used by verify-gecko.mjs.
            bool prepareOnly = HasFlag(args, "--prepare-only");

            // A downloaded update is applied here, before the browser starts, but only
            // when no browser from this folder is running: copying over a running
            // engine fails on locked files (xul.dll, veilfinch-engine.exe) and leaves a
            // half-updated install. With a browser already open, the second launch just
            // forwards its window to that browser and the update waits for a restart.
            // An engine that is still starting or still closing has no visible window yet;
            // wait for it to show its window or to end, so the launcher neither copies an
            // update over an engine that is shutting down nor hands the start request to
            // one that is about to exit (the "first window closes by itself" race).
            bool engineRunning = WaitForEngineToSettle(engineDir, 12000);
            string appliedVersion;
            bool appliedNow = false;
            if (!engineRunning)
            {
                appliedNow = ApplyPendingUpdateIfAny(appDir, out appliedVersion);
            }

            // A successful update replaced Veilfinch.exe on disk while this older launcher
            // was running. Hand the start over to the new launcher, so this session runs
            // the new code (its update session and tray behave like the new version).
            // --prepare-only and VEILFINCH_NO_RELAUNCH=1 keep the current process.
            if (appliedNow && !prepareOnly && Environment.GetEnvironmentVariable("VEILFINCH_NO_RELAUNCH") != "1")
            {
                try
                {
                    ProcessStartInfo handover = new ProcessStartInfo();
                    handover.FileName = Path.Combine(appDir, "Veilfinch.exe");
                    handover.Arguments = JoinArgs(args);
                    handover.WorkingDirectory = appDir;
                    handover.UseShellExecute = false;
                    Process.Start(handover);
                    return 0;
                }
                catch
                {
                    // Fall through: this launcher continues the start with the new files.
                }
            }

            string profileDir = ResolveProfileDir(appDir);
            Directory.CreateDirectory(profileDir);
            // An in-place update adds and replaces files but never deletes files the new
            // build dropped: remove the old ClearURLs XPI from the engine folder.
            RemoveObsoleteBundledFiles(engineDir);
            WritePolicies(engineDir);
            // 0.4.8: a launch of the engine without -profile (taskbar jump list,
            // direct start) must open this same profile, not a second empty one.
            SyncDefaultProfileStore(appDir, profileDir);

            // On the very first start, let the engine prepare the profile and install the
            // bundled add-ons hidden (headless), so the first visible window already has
            // the Veilfinch start page and no LibreWolf first-run tabs. Existing profiles
            // from 0.3.7 or earlier run it once more to uninstall the old ClearURLs add-on
            // (only when no engine is running: the primer needs the profile to itself).
            // 0.4.14: repair storage carried over from a newer Firefox profile so
            // extensions and site storage work in normal and Private windows.
            if (!engineRunning)
            {
                try { ProfileStorageRepair.Repair(profileDir); } catch { }
            }
            bool allowDowngrade = ProfileNeedsDowngrade(profileDir, engineDir);
            bool primed = PrimeProfileIfNeeded(engineExe, engineDir, profileDir, engineRunning, allowDowngrade);
            // The hidden primer is an engine process too: wait until every engine process
            // has ended before the visible browser starts on the same profile. 0.4.9: only
            // when the primer actually ran. Without the primer this waited the full 10 s
            // while the browser was already running, which made taskbar New tab, New window
            // and New private window take 10 s before the request reached the browser.
            if (primed) WaitForNoEngine(engineDir, 10000);

            SyncBrandingFiles(engineDir, profileDir);
            WriteUserJs(profileDir, engineDir);
            if (prepareOnly) return 0;

            StringBuilder argLine = new StringBuilder();
            if (allowDowngrade)
            {
                // 0.4.12: profiles from Veilfinch 0.4.10 were last used by Firefox 162.
                // The ESR 153 engine refuses such a profile with the "Using an older
                // version of Firefox" prompt unless this flag is set. The launcher
                // adds it only when compatibility.ini names a newer engine version.
                argLine.Append("-allow-downgrade ");
            }
            argLine.Append("-profile \"");
            argLine.Append(profileDir.TrimEnd('\\'));
            argLine.Append('"');
            foreach (string arg in args)
            {
                if (string.Equals(arg, "--prepare-only", StringComparison.OrdinalIgnoreCase)) continue;
                if (string.Equals(arg, "--apply-update", StringComparison.OrdinalIgnoreCase)) continue;
                argLine.Append(' ');
                argLine.Append(Quote(arg));
            }

            Process engine = StartEngine(engineExe, engineDir, argLine.ToString());

            // Keep the launcher alive while the browser runs so it can check for an update
            // and offer "Restart to update" in the notification area (like Firefox).
            if (Environment.GetEnvironmentVariable("VEILFINCH_NO_TRAY") == "1") return 0;
            return RunUpdateSession(engine, appDir, engineDir, argLine.ToString());
        }

        private static Process StartEngine(string engineExe, string engineDir, string engineArgs)
        {
            ProcessStartInfo start = new ProcessStartInfo();
            start.FileName = engineExe;
            start.Arguments = engineArgs;
            start.WorkingDirectory = engineDir;
            start.UseShellExecute = false;
            return Process.Start(start);
        }

        // Accept only a unique request token from the browser; it becomes part of a file name.
        private static string GetRestartRequest(string[] args)
        {
            const string prefix = "--restart-request=";
            foreach (string arg in args)
            {
                if (arg.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                {
                    string token = arg.Substring(prefix.Length);
                    return Regex.IsMatch(token, "^[a-fA-F0-9]{32}$") ? token : null;
                }
            }
            return null;
        }

        private static void ReplyToRestartRequest(string appDir, string request, string result)
        {
            if (request == null) return;
            WriteTextAtomic(Path.Combine(appDir, "updates", "restart-request-" + request + ".txt"), result);
        }

        // A normal close must not apply while a restart helper owns the restart. Otherwise
        // it can consume the pending update between the user's click and the helper's check.
        private static void ApplyAfterNormalClose(string appDir)
        {
            Mutex mutex = null;
            bool owned = false;
            try
            {
                mutex = new Mutex(false, "Local\\VeilfinchRestart_" + AppPathHash(appDir));
                try { owned = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { owned = true; }
                if (!owned) return;
                string version;
                ApplyPendingUpdateIfAny(appDir, out version);
            }
            catch
            {
                // A normal close must not fail if the restart lock is unavailable.
                // Keep the update pending for the next start.
            }
            finally
            {
                if (mutex != null)
                {
                    try { if (owned) mutex.ReleaseMutex(); } catch { }
                    try { mutex.Dispose(); } catch { }
                }
            }
        }

        // Ask this browser to close and wait. Never force-close it: the user may
        // have cancelled a prompt or need to save work.
        private static void CloseEngine(string engineDir)
        {
            try
            {
                foreach (Process p in GetEngineProcesses(engineDir))
                {
                    try { if (p.MainWindowHandle != IntPtr.Zero) p.CloseMainWindow(); } catch { }
                    try { p.Dispose(); } catch { }
                }
                DateTime deadline = DateTime.UtcNow.AddSeconds(20);
                while (DateTime.UtcNow < deadline && IsEngineRunning(engineDir)) Thread.Sleep(300);
            }
            catch
            {
                // Best effort: if the browser cannot be closed, the update stays pending.
            }
        }

        // Engine processes that run from this app's engine folder. The engine's first
        // process can hand the window to a second engine process and exit, which is why
        // the launcher watches this list instead of only the process it started.
        private static List<Process> GetEngineProcesses(string engineDir)
        {
            List<Process> result = new List<Process>();
            string dirLower;
            try { dirLower = Path.GetFullPath(engineDir).TrimEnd('\\').ToLowerInvariant() + "\\"; }
            catch { return result; }
            // 0.4.16: the running browser is veilfinch-engine.exe. Also include
            // firefox.exe from this folder for an update window or an older folder.
            // The path check below limits control to engines inside this app's own
            // engine folder, so a separately installed Firefox is never touched.
            List<Process> all = new List<Process>();
            foreach (string procName in new string[] { "veilfinch-engine", "firefox" })
            {
                try { all.AddRange(Process.GetProcessesByName(procName)); } catch { }
            }
            foreach (Process p in all)
            {
                bool mine = false;
                try
                {
                    string path = p.MainModule.FileName;
                    mine = !string.IsNullOrEmpty(path) && path.ToLowerInvariant().StartsWith(dirLower, StringComparison.Ordinal);
                }
                catch
                {
                    // Access denied or the process just ended: not one we can manage.
                }
                if (mine) result.Add(p);
                else { try { p.Dispose(); } catch { } }
            }
            return result;
        }

        private static bool IsEngineRunning(string engineDir)
        {
            List<Process> procs = GetEngineProcesses(engineDir);
            bool any = procs.Count > 0;
            foreach (Process p in procs) { try { p.Dispose(); } catch { } }
            return any;
        }

        // True when an engine process from engineDir has a visible main window, false when
        // no engine process is left. An engine without a window may be starting up (the
        // window is not created yet) or shutting down after its window closed. Wait until
        // it shows its window or ends (up to maxWaitMs), so a starting launcher does not
        // forward its window to an engine that is about to exit or copy an update over one
        // that is still closing. After the timeout a remaining engine counts as running.
        private static bool WaitForEngineToSettle(string engineDir, int maxWaitMs)
        {
            DateTime deadline = DateTime.UtcNow.AddMilliseconds(maxWaitMs);
            while (true)
            {
                bool any = false;
                bool visible = false;
                foreach (Process p in GetEngineProcesses(engineDir))
                {
                    any = true;
                    try { if (p.MainWindowHandle != IntPtr.Zero) visible = true; } catch { }
                    try { p.Dispose(); } catch { }
                }
                if (!any) return false;
                if (visible) return true;
                if (DateTime.UtcNow >= deadline) return true;
                Thread.Sleep(250);
            }
        }

        // Waits (bounded) until no engine process from engineDir is left.
        private static void WaitForNoEngine(string engineDir, int maxWaitMs)
        {
            DateTime deadline = DateTime.UtcNow.AddMilliseconds(maxWaitMs);
            while (DateTime.UtcNow < deadline && IsEngineRunning(engineDir)) Thread.Sleep(200);
        }

        /* ------------------------------------------------------------------ */
        /* Restart-to-update session                                           */
        /* ------------------------------------------------------------------ */

        private static int RunUpdateSession(Process engine, string appDir, string engineDir, string engineArgs)
        {
            // One launcher owns the update session per app folder. A second launch (double
            // click, or a second shortcut) already opened its window in the same browser; it
            // must not start a second helper, a second tray icon or a second apply attempt.
            // The wait lets the launcher started by "Restart to update" take over while the
            // old launcher is still finishing its last line.
            Mutex sessionMutex = null;
            bool sessionOwner = true;
            try
            {
                sessionMutex = new Mutex(false, "Local\\VeilfinchUpdateSession_" + AppPathHash(appDir));
                try { sessionOwner = sessionMutex.WaitOne(5000); }
                catch (AbandonedMutexException) { sessionOwner = true; }
            }
            catch
            {
                sessionOwner = true;
                sessionMutex = null;
            }
            if (!sessionOwner)
            {
                if (sessionMutex != null) { try { sessionMutex.Dispose(); } catch { } }
                return 0;
            }
            try
            {
                // Also stamp every engine window directly (taskbar group id,
                // relaunch name/command/icon and the bird window icon), so the taskbar
                // never falls back to an old engine logo or name even if the in-window
                // brand helper does not run.
                try { VeilfinchWindowBranding.Start(appDir, engineDir); } catch { }
                string checkEnv = Environment.GetEnvironmentVariable("VEILFINCH_NO_UPDATE_CHECK");
                DateTime nextCheck = DateTime.UtcNow.AddHours(6);
                if (checkEnv != "1" && ReadPendingNewerVersion(appDir) == null)
                {
                    // The download runs in its own process, so it can finish even when the
                    // browser closes before a large update zip is complete. The next start
                    // applies it before the browser opens.
                    StartDownloadHelper(appDir);
                }

                // Follow every engine process of this folder, not only the process StartEngine
                // returned: in normal windowed launches that first process can hand the window
                // to another engine process and exit while the browser keeps running.
                while (IsEngineRunning(engineDir) || (engine != null && !engine.HasExited))
                {
                    string pendingVersion = ReadPendingNewerVersion(appDir);
                    if (pendingVersion != null)
                    {
                        return RunTray(appDir, engineDir, pendingVersion);
                    }
                    if (checkEnv != "1" && DateTime.UtcNow >= nextCheck)
                    {
                        // Check again while the browser stays open, as Firefox does.
                        nextCheck = DateTime.UtcNow.AddHours(6);
                        StartDownloadHelper(appDir);
                    }
                    Thread.Sleep(1000);
                }

                // Browser already closed: apply an update that finished in time. If the helper
                // is still downloading, it keeps going and the next start applies the update.
                ApplyAfterNormalClose(appDir);
                return 0;
            }
            finally
            {
                if (sessionMutex != null)
                {
                    try { sessionMutex.ReleaseMutex(); } catch { }
                    try { sessionMutex.Dispose(); } catch { }
                }
            }
        }

        // Short stable name for this app folder, used in the update-session mutex name.
        private static string AppPathHash(string appDir)
        {
            try
            {
                string norm = Path.GetFullPath(appDir).TrimEnd('\\').ToLowerInvariant();
                using (SHA256 sha = SHA256.Create())
                {
                    byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(norm));
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < 8; i++) sb.Append(hash[i].ToString("x2"));
                    return sb.ToString();
                }
            }
            catch
            {
                return "default";
            }
        }

        /** Version of an update that is fully downloaded (pending.txt + pending.zip) and newer. */
        private static string ReadPendingNewerVersion(string appDir)
        {
            string version = ReadPendingVersion(appDir);
            if (string.IsNullOrEmpty(version)) return null;
            if (!File.Exists(Path.Combine(appDir, "updates", "pending.zip"))) return null;
            if (ReadPendingSha(appDir) == null) return null;
            return CompareVersions(version, AppVersion) > 0 ? version : null;
        }

        private static void StartDownloadHelper(string appDir)
        {
            StartLauncherHelper(appDir, "--download-update");
        }

        // Starts Veilfinch.exe with a helper flag (--download-update or --restart-to-update).
        // The restart helper is the one code path that closes the browser, applies the
        // pending update and starts Veilfinch again; the browser UI and the tray icon both
        // start it. Failures are silent: the update stays pending for the next start.
        private static void StartLauncherHelper(string appDir, string flag)
        {
            try
            {
                string exe = GetRunningExePath();
                if (string.IsNullOrEmpty(exe)) exe = Application.ExecutablePath;
                ProcessStartInfo start = new ProcessStartInfo();
                start.FileName = exe;
                start.Arguments = flag;
                start.WorkingDirectory = appDir;
                start.UseShellExecute = false;
                start.CreateNoWindow = true;
                Process.Start(start);
            }
            catch
            {
                // Best effort; the browser and the pending update are not lost.
            }
        }

        // Background helper mode: checks the feed and downloads a newer update on its own,
        // so a slow download is not cut off when the browser closes. Only one helper runs
        // per app folder (named mutex). The result is written to updates\status.txt.
        private static int RunDownloadUpdate(string appDir)
        {
            Mutex mutex = null;
            bool owned = false;
            try
            {
                mutex = new Mutex(false, "Local\\VeilfinchUpdater_" + AppPathHash(appDir));
                // A real check owns the mutex for its whole run. A second helper only waits
                // briefly: if the first helper is still downloading, the second one exits
                // quietly and leaves status.txt to the owner, so the browser UI can follow
                // the active download instead of reporting "already running".
                try { owned = mutex.WaitOne(1500); }
                catch (AbandonedMutexException) { owned = true; }
            }
            catch
            {
                // Unavailable mutex: run without it rather than skip the update.
                owned = true;
                mutex = null;
            }
            try
            {
                if (!owned) return 0;
                string statusPath = Path.Combine(appDir, "updates", "status.txt");
                // An update that is already downloaded wins over a new check.
                string pending = ReadPendingNewerVersion(appDir);
                if (pending != null)
                {
                    try { WriteTextAtomic(statusPath, "pending:" + pending); } catch { }
                    return 0;
                }
                try
                {
                    Directory.CreateDirectory(Path.Combine(appDir, "updates"));
                    WriteTextAtomic(statusPath, "checking");
                }
                catch { }
                string status = CheckForUpdate(appDir, delegate(string progressStatus)
                {
                    try { WriteTextAtomic(statusPath, progressStatus); } catch { }
                });
                try
                {
                    WriteTextAtomic(statusPath, status);
                }
                catch { }
                return status.StartsWith("error:") ? 2 : 0;
            }
            finally
            {
                if (mutex != null)
                {
                    try { if (owned) mutex.ReleaseMutex(); } catch { }
                    try { mutex.Dispose(); } catch { }
                }
            }
        }

        /* ------------------------------------------------------------------ */
        /* Cleanup of old LibreWolf-branded files and shortcuts                */
        /* ------------------------------------------------------------------ */

        private static void CleanupObsoleteBranding(string appDir, string engineDir)
        {
            try
            {
                string oldIco = Path.Combine(engineDir, "librewolf.ico");
                if (File.Exists(oldIco)) File.Delete(oldIco);
            }
            catch { }
            try
            {
                // Only the old LibreWolf-named executable is obsolete. Since 0.4.16
                // veilfinch-engine.exe is the running browser, and the untouched signed
                // firefox.exe stays in engine\ for the Widevine VMP check.
                string oldExe = Path.Combine(engineDir, "librewolf.exe");
                if (File.Exists(oldExe)) File.Delete(oldExe);
            }
            catch { }
            try { CleanupOldShortcuts(appDir); } catch { }
        }

        private static string ReadShortcutTarget(object shell, string lnkPath)
        {
            try
            {
                Type t = shell.GetType();
                object lnk = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnkPath });
                object target = lnk.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, lnk, null);
                return target as string;
            }
            catch
            {
                return null;
            }
        }

        // Keeps the user's pins working across updates and rebrands old shortcuts:
        //  - "LibreWolf.lnk" / "LibreWolf Private Browsing.lnk" shortcuts that start this
        //    app (old installed copy or an old build folder in %TEMP%) are removed. A
        //    "LibreWolf.lnk" that sits in a pin folder (taskbar / Start pins) is replaced
        //    in place by a "Veilfinch.lnk" pin for Veilfinch.exe, so the taskbar keeps its
        //    pinned slot and the user does not have to pin it again.
        //  - An existing "Veilfinch.lnk" pin is kept; it is rewritten only when it points
        //    at the old engine name or a temporary build folder. Updates replace files in
        //    place and never move Veilfinch.exe, so a normal pin keeps working forever.
        //  - A test leftover "Veilfinch Private Browsing.lnk" that points into %TEMP% is
        //    deleted.
        // Candidates are the Desktop, the Start menu and the taskbar / Start pins
        // ("User Pinned", including "ImplicitAppShortcuts"). Shortcuts of a separate
        // LibreWolf or Firefox install are never touched.
        // VEILFINCH_SHORTCUT_ROOT points the scan at a test folder (with Desktop, Programs,
        // TaskBar and ImplicitAppShortcuts subfolders) so verify-gecko.mjs can test it
        // without touching real pins.
        private static void CleanupOldShortcuts(string appDir)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            List<KeyValuePair<string, bool>> candidates = new List<KeyValuePair<string, bool>>();
            string testRoot = Environment.GetEnvironmentVariable("VEILFINCH_SHORTCUT_ROOT");
            if (!string.IsNullOrEmpty(testRoot))
            {
                foreach (string sub in new string[] { "Desktop", "Programs", "TaskBar" })
                {
                    AddLnkFolder(candidates, Path.Combine(testRoot, sub), sub == "TaskBar");
                }
                AddPinFolder(candidates, Path.Combine(testRoot, "ImplicitAppShortcuts"));
            }
            else
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                string pinned = Path.Combine(appData, @"Microsoft\Internet Explorer\Quick Launch\User Pinned");
                AddLnkFolder(candidates, Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), false);
                AddLnkFolder(candidates, Environment.GetFolderPath(Environment.SpecialFolder.Programs), false);
                AddLnkFolder(candidates, Path.Combine(pinned, "TaskBar"), true);
                AddLnkFolder(candidates, Path.Combine(pinned, "StartMenu"), true);
                // Pins made by an installer ("ImplicitAppShortcuts") sit in hashed subfolders.
                AddPinFolder(candidates, Path.Combine(pinned, "ImplicitAppShortcuts"));
            }
            string appFull = Path.GetFullPath(appDir).TrimEnd('\\');
            string appLower = appFull.ToLowerInvariant() + "\\";
            string exePath = Path.Combine(appFull, "Veilfinch.exe");
            string iconPath = Path.Combine(appFull, "engine", "veilfinch.ico");
            string tempLower = Path.GetTempPath().TrimEnd('\\').ToLowerInvariant() + "\\vf-";
            foreach (KeyValuePair<string, bool> candidate in candidates)
            {
                string lnk = candidate.Key;
                bool isPin = candidate.Value;
                string name = Path.GetFileName(lnk);
                if (string.Equals(name, "Veilfinch.lnk", StringComparison.OrdinalIgnoreCase))
                {
                    // Keep the user's own pin. Refresh every Veilfinch shortcut so the
                    // taskbar/Start pin carries the bird icon and the stable Veilfinch
                    // AppUserModelID (0.4.14), even when its target path is unchanged.
                    string current = ReadShortcutTarget(shell, lnk);
                    if (string.IsNullOrEmpty(current)) continue;
                    bool sameTarget = IsSamePath(current, exePath);
                    string cl = current.ToLowerInvariant();
                    bool ourOldTarget = cl.StartsWith(tempLower) || cl.IndexOf("\\veilfinch\\engine\\", StringComparison.Ordinal) >= 0 || cl.StartsWith(appLower);
                    if (sameTarget || ourOldTarget) WriteVeilfinchPin(shell, lnk, exePath, appFull, iconPath);
                    continue;
                }
                bool isOldLauncher = string.Equals(name, "LibreWolf.lnk", StringComparison.OrdinalIgnoreCase);
                bool isOldPrivate = string.Equals(name, "LibreWolf Private Browsing.lnk", StringComparison.OrdinalIgnoreCase);
                bool isStalePrivate = string.Equals(name, "Veilfinch Private Browsing.lnk", StringComparison.OrdinalIgnoreCase);
                if (!isOldLauncher && !isOldPrivate && !isStalePrivate) continue;
                string target = ReadShortcutTarget(shell, lnk);
                if (string.IsNullOrEmpty(target)) continue;
                string t = target.ToLowerInvariant();
                bool ours = t.StartsWith(appLower) || t.IndexOf("\\veilfinch\\engine\\", StringComparison.Ordinal) >= 0 || t.StartsWith(tempLower);
                bool remove = isStalePrivate ? t.StartsWith(tempLower) : ours;
                if (!remove) continue;
                try { File.Delete(lnk); } catch { continue; }
                // The old taskbar / Start pin becomes a Veilfinch pin in the same folder.
                // Updates never change the Veilfinch.exe path, so this pin survives them.
                if (isPin && isOldLauncher)
                {
                    WriteVeilfinchPin(shell, Path.Combine(Path.GetDirectoryName(lnk), "Veilfinch.lnk"), exePath, appFull, iconPath);
                }
            }
        }

        private static void AddLnkFolder(List<KeyValuePair<string, bool>> candidates, string dir, bool isPin)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;
            try
            {
                foreach (string f in Directory.GetFiles(dir, "*.lnk")) candidates.Add(new KeyValuePair<string, bool>(f, isPin));
            }
            catch { }
        }

        private static void AddPinFolder(List<KeyValuePair<string, bool>> candidates, string dir)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;
            try
            {
                foreach (string f in Directory.GetFiles(dir, "*.lnk", SearchOption.AllDirectories)) candidates.Add(new KeyValuePair<string, bool>(f, true));
            }
            catch { }
        }

        // Writes a taskbar / Start pin shortcut for Veilfinch.exe (icon from the engine folder).
        private static void WriteVeilfinchPin(object shell, string lnkPath, string exePath, string workDir, string iconPath)
        {
            try
            {
                object lnk = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnkPath });
                Type lt = lnk.GetType();
                lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { exePath });
                lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { workDir });
                lt.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { "Veilfinch - fast private browser" });
                if (File.Exists(iconPath)) lt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { iconPath + ",0" });
                lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
                VeilfinchShortcutIdentity.SetAppUserModelId(lnkPath, "Veilfinch.Browser", exePath, iconPath);
            }
            catch { }
        }

        // Shows the "Restart to update" notification-area icon while the browser runs.
        // Clicking it (or double-clicking) starts the same --restart-to-update helper that
        // the browser UI starts, so there is one code path that closes the browser, applies
        // the update and starts Veilfinch again. When the browser closes on its own while
        // an update is ready, the update is applied here and nothing is closed or reopened.
        private static int RunTray(string appDir, string engineDir, string version)
        {
            bool restart = false;
            NotifyIcon tray = new NotifyIcon();
            try { tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { tray.Icon = null; }
            if (tray.Icon == null) tray.Icon = SystemIcons.Application;
            tray.Text = "Veilfinch " + version + " is ready";

            ContextMenuStrip menu = new ContextMenuStrip();
            ToolStripMenuItem restartItem = new ToolStripMenuItem("Restart to update to " + version);
            ToolStripMenuItem laterItem = new ToolStripMenuItem("Later (update on next start)");
            menu.Items.Add(restartItem);
            menu.Items.Add(laterItem);
            tray.ContextMenuStrip = menu;

            EventHandler onRestart = delegate
            {
                restart = true;
                tray.Visible = false;
                Application.ExitThread();
            };
            restartItem.Click += onRestart;
            tray.DoubleClick += onRestart;
            EventHandler onLater = delegate
            {
                tray.Visible = false;
                Application.ExitThread();
            };
            laterItem.Click += onLater;

            bool superseded = false;
            System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
            timer.Interval = 1500;
            timer.Tick += delegate
            {
                if (IsEngineRunning(engineDir))
                {
                    // 0.4.7: the pending update was applied by the restart helper and the
                    // browser runs again; the new launcher owns this session now. Remove
                    // this old tray so it cannot offer a stale "Restart to update".
                    if (ReadPendingNewerVersion(appDir) == null)
                    {
                        superseded = true;
                        tray.Visible = false;
                        Application.ExitThread();
                    }
                    return;
                }
                // The browser closed on its own while the update was ready. Apply the
                // update now and do not reopen the browser; nothing is closed here.
                tray.Visible = false;
                Application.ExitThread();
            };

            tray.Visible = true;
            try
            {
                tray.ShowBalloonTip(8000, "Veilfinch " + version + " is ready",
                    "Click the tray icon or choose Restart to update. Tabs, bookmarks and passwords stay.",
                    ToolTipIcon.Info);
            }
            catch { }
            timer.Start();
            Application.Run();
            timer.Stop();
            timer.Dispose();
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();

            if (restart)
            {
                // The user asked for the restart: let the shared helper close the browser
                // (if it is still closing), apply the update and start Veilfinch again.
                StartLauncherHelper(appDir, "--restart-to-update");
            }
            else if (!superseded)
            {
                // The browser was closed by the user: only apply the update. The next
                // start uses the updated files (or the old ones if applying failed).
                ApplyAfterNormalClose(appDir);
            }
            return 0;
        }

        /* ------------------------------------------------------------------ */
        /* Update check, download and apply                                    */
        /* ------------------------------------------------------------------ */

        private static int RunCheckUpdate(string appDir)
        {
            string status = CheckForUpdate(appDir);
            try
            {
                WriteTextAtomic(Path.Combine(appDir, "updates", "status.txt"), status);
            }
            catch { }
            return status.StartsWith("error:") ? 2 : 0;
        }

        // "Restart to Update" helper (started by the browser UI and by the tray icon; the
        // browser quits at the same time). This helper closes any engine process that is
        // left, applies the pending update and starts the launcher again (which is the new
        // launcher after a successful update). Only one helper does the work: a named mutex
        // serialises them per app folder. A second helper (for example the tray icon after
        // the browser menu) waits for the first one; when the first one wrote its restart
        // marker, the restart is done and the second one exits without starting Veilfinch a
        // second time. If the first one stopped before restarting (crash), the second takes
        // over.
        private static int RunRestartToUpdate(string appDir, DateTime startedAt, string request)
        {
            Mutex restartMutex = null;
            bool owned = false;
            bool waitedForOther = false;
            try
            {
                restartMutex = new Mutex(false, "Local\\VeilfinchRestart_" + AppPathHash(appDir));
                try { owned = restartMutex.WaitOne(0); }
                catch (AbandonedMutexException) { owned = true; }
            }
            catch
            {
                owned = true;
                restartMutex = null;
            }
            try
            {
                if (!owned)
                {
                    // Another helper is restarting right now. Wait for it, then check whether
                    // it got as far as starting Veilfinch again.
                    try { owned = restartMutex.WaitOne(60000); }
                    catch (AbandonedMutexException) { owned = true; }
                    catch { owned = false; }
                    if (!owned) return 0;
                    waitedForOther = true;
                }
                string engineDir = Path.Combine(appDir, "engine");
                string logPath = Path.Combine(appDir, "updates", "apply.log");
                // A helper that started earlier already wrote the restart marker after this
                // helper began: that restart is done and the browser it started may be running
                // now. Exit without closing or starting anything (this also covers a helper
                // that waited on the mutex and woke up after the first helper had ended).
                if (RestartMarkerTime(appDir) > startedAt)
                {
                    try { ReplyToRestartRequest(appDir, request, "already-restarted"); } catch { }
                    return 0;
                }
                // A browser request must still have an update to apply. A tray request with
                // nothing pending must leave a running browser open and start nothing.
                if (ReadPendingNewerVersion(appDir) == null && (request != null || IsEngineRunning(engineDir)))
                {
                    try
                    {
                        Directory.CreateDirectory(Path.Combine(appDir, "updates"));
                        File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " restart-to-update: nothing pending, browser left running" + Environment.NewLine);
                    }
                    catch { }
                    try { ReplyToRestartRequest(appDir, request, "nothing-pending"); } catch { }
                    return 0;
                }
                // A browser request is not allowed to quit until the helper has the restart
                // mutex and accepts responsibility for reopening it. If this write fails,
                // keep the browser open rather than leaving it closed without a helper.
                if (request != null)
                {
                    string replyPath = Path.Combine(appDir, "updates", "restart-request-" + request + ".txt");
                    try { ReplyToRestartRequest(appDir, request, "accepted"); }
                    catch { return 1; }
                    bool confirmed = false;
                    DateTime confirmDeadline = DateTime.UtcNow.AddSeconds(120);
                    while (DateTime.UtcNow < confirmDeadline)
                    {
                        string reply = "";
                        try { reply = File.ReadAllText(replyPath, Encoding.UTF8).Trim(); } catch { }
                        confirmed = reply == "confirmed";
                        if (confirmed || reply == "cancelled") break;
                        Thread.Sleep(200);
                    }
                    if (!confirmed)
                    {
                        try { File.Delete(replyPath); } catch { }
                        return 1;
                    }
                    try { ReplyToRestartRequest(appDir, request, "committed"); }
                    catch { return 1; }
                }
                try
                {
                    // Browser requests already asked Firefox to close. Never ask a
                    // second time: the user may have cancelled a window's prompt.
                    if (request == null) CloseEngine(engineDir);
                    for (int i = 0; i < 160 && IsEngineRunning(engineDir); i++) Thread.Sleep(250);
                }
                catch { }
                if (request != null)
                {
                    try { File.Delete(Path.Combine(appDir, "updates", "restart-request-" + request + ".txt")); } catch { }
                }
                if (IsEngineRunning(engineDir))
                {
                    try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " restart-to-update: browser did not close; update left pending" + Environment.NewLine); } catch { }
                    return 1;
                }
                string version;
                bool applied = ApplyPendingUpdateIfAny(appDir, out version);
                try
                {
                    if (applied)
                    {
                        WriteTextAtomic(Path.Combine(appDir, "updates", "status.txt"), "uptodate:" + version);
                    }
                }
                catch { }
                try
                {
                    Directory.CreateDirectory(Path.Combine(appDir, "updates"));
                    string line = applied
                        ? DateTime.UtcNow.ToString("s") + " restart-to-update applied " + version + Environment.NewLine
                        : DateTime.UtcNow.ToString("s") + (waitedForOther ? " restart-to-update: took over from a helper that stopped early" : " restart-to-update: no update applied (see earlier lines)") + Environment.NewLine;
                    File.AppendAllText(logPath, line);
                }
                catch { }
                // Start again through Veilfinch.exe (the new launcher after an update) so
                // prefs, user.js and the update session are set up again, as Firefox does.
                // VEILFINCH_NO_RELAUNCH=1 lets tests run this helper on a fake app folder.
                if (Environment.GetEnvironmentVariable("VEILFINCH_NO_RELAUNCH") == "1") return 0;
                try
                {
                    ProcessStartInfo relaunch = new ProcessStartInfo();
                    relaunch.FileName = Path.Combine(appDir, "Veilfinch.exe");
                    relaunch.WorkingDirectory = appDir;
                    relaunch.UseShellExecute = false;
                    if (Process.Start(relaunch) == null) throw new IOException("Could not start Veilfinch.exe");
                    // Only mark success after Windows accepted the start request. A failed
                    // start must not prevent another helper from trying again.
                    try { WriteTextAtomic(Path.Combine(appDir, "updates", "restart.marker"), DateTime.UtcNow.ToString("o")); } catch { }
                    try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " restart-to-update: launcher started" + Environment.NewLine); } catch { }
                    return 0;
                }
                catch (Exception ex)
                {
                    try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " restart-to-update: launch failed: " + OneLine(ex.Message) + Environment.NewLine); } catch { }
                    MessageBox.Show("Veilfinch could not reopen after the update. Open Veilfinch again from your shortcut.\n\n" + ex.Message, "Veilfinch", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return 1;
                }
            }
            finally
            {
                if (restartMutex != null)
                {
                    try { if (owned) restartMutex.ReleaseMutex(); } catch { }
                    try { restartMutex.Dispose(); } catch { }
                }
            }
        }

        // Last write time of updates\restart.marker, or DateTime.MinValue when it is
        // missing. A restart helper writes the marker after Windows accepts the start request.
        private static DateTime RestartMarkerTime(string appDir)
        {
            try
            {
                string marker = Path.Combine(appDir, "updates", "restart.marker");
                if (!File.Exists(marker)) return DateTime.MinValue;
                return File.GetLastWriteTimeUtc(marker);
            }
            catch
            {
                return DateTime.MinValue;
            }
        }

        // Removes old launcher copies left by earlier self-updates (Veilfinch.exe.old
        // and unique-name leftovers such as Veilfinch.exe.1234.old).
        private static void CleanupOldLauncherFiles(string appDir)
        {
            try
            {
                foreach (string pattern in new string[] { "Veilfinch.exe.old", "Veilfinch.exe.*.old" })
                {
                    foreach (string file in Directory.GetFiles(appDir, pattern))
                    {
                        try { File.Delete(file); } catch { }
                    }
                }
            }
            catch { }
        }

        private static int RunApplyUpdate(string appDir)
        {
            string status;
            bool hadPending = File.Exists(Path.Combine(appDir, "updates", "pending.txt")) &&
                              File.Exists(Path.Combine(appDir, "updates", "pending.zip"));
            if (!hadPending)
            {
                status = "none";
            }
            else
            {
                string version;
                bool ok = ApplyPendingUpdateIfAny(appDir, out version);
                bool stillPending = File.Exists(Path.Combine(appDir, "updates", "pending.txt")) &&
                                    File.Exists(Path.Combine(appDir, "updates", "pending.zip"));
                string newStatus = "";
                try { newStatus = File.ReadAllText(Path.Combine(appDir, "updates", "status.txt"), Encoding.UTF8).Trim(); } catch { }
                // No pending files left after a false result means the update was dropped
                // (not newer than this app) or already applied by another helper. A checksum
                // refusal also drops the files but is reported as failed, not as nothing pending.
                status = ok ? "applied:" + version : (stillPending || newStatus.StartsWith("error:") ? "failed" : "none");
            }
            try
            {
                WriteTextAtomic(Path.Combine(appDir, "updates", "apply-status.txt"), status);
            }
            catch { }
            return status.StartsWith("failed") ? 1 : 0;
        }

        private static string ReadPendingVersion(string appDir)
        {
            try
            {
                string file = Path.Combine(appDir, "updates", "pending.txt");
                if (!File.Exists(file)) return null;
                string v = File.ReadAllText(file, Encoding.UTF8).Trim();
                return v.Length > 0 ? v : null;
            }
            catch
            {
                return null;
            }
        }

        private static int CompareVersions(string a, string b)
        {
            string[] pa = a.Split('.');
            string[] pb = b.Split('.');
            int n = Math.Max(pa.Length, pb.Length);
            for (int i = 0; i < n; i++)
            {
                int va = 0, vb = 0;
                if (i < pa.Length) int.TryParse(pa[i], out va);
                if (i < pb.Length) int.TryParse(pb[i], out vb);
                if (va != vb) return va < vb ? -1 : 1;
            }
            return 0;
        }

        private static string JsonField(string json, string name)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(name) + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        private static string OneLine(string s)
        {
            if (s == null) return "";
            return s.Replace("\r", " ").Replace("\n", " ").Trim();
        }

        // https only; plain http is allowed just for loopback addresses (local tests).
        // Addresses with a user name (http://user:pass@host/) are never allowed.
        private static bool IsAllowedUpdateUri(Uri uri)
        {
            if (uri == null) return false;
            if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
            if (uri.Scheme == Uri.UriSchemeHttps) return true;
            return uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback;
        }

        private static HttpWebRequest MakeUpdateRequest(Uri uri, int timeoutMs, long rangeStart)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
            req.Timeout = Math.Min(timeoutMs, 30000);
            req.ReadWriteTimeout = timeoutMs;
            req.UserAgent = "Veilfinch-Updater/" + AppVersion;
            // Redirects are followed by hand so every target is checked BEFORE it is contacted.
            req.AllowAutoRedirect = false;
            req.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            if (rangeStart > 0) req.AddRange(rangeStart);
            return req;
        }

        // Opens an update URL (manifest or zip) and follows at most 5 redirects. Each
        // Location is checked with IsAllowedUpdateUri before the next request is made, so
        // the launcher never contacts a plain-http, user-name or other disallowed address.
        // A 416 answer is returned to the caller so a resume probe can treat it as done.
        private static HttpWebResponse OpenUpdateResponse(Uri uri, int timeoutMs, long rangeStart)
        {
            Uri current = uri;
            if (!IsAllowedUpdateUri(current)) throw new IOException("Update address is not allowed.");
            for (int hop = 0; hop <= 5; hop++)
            {
                HttpWebRequest req = MakeUpdateRequest(current, timeoutMs, rangeStart);
                HttpWebResponse resp;
                try
                {
                    resp = (HttpWebResponse)req.GetResponse();
                }
                catch (WebException ex)
                {
                    HttpWebResponse errResp = ex.Response as HttpWebResponse;
                    if (errResp != null && errResp.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable) return errResp;
                    throw;
                }
                int code = (int)resp.StatusCode;
                if (code >= 300 && code < 400)
                {
                    string location = resp.Headers[HttpResponseHeader.Location];
                    resp.Close();
                    Uri next;
                    if (string.IsNullOrEmpty(location) || !Uri.TryCreate(current, location, out next) || !IsAllowedUpdateUri(next))
                    {
                        throw new IOException("Update request was redirected to an insecure address.");
                    }
                    current = next;
                    continue;
                }
                if (!IsAllowedUpdateUri(resp.ResponseUri))
                {
                    resp.Close();
                    throw new IOException("Update request was redirected to an insecure address.");
                }
                return resp;
            }
            throw new IOException("Update request had too many redirects.");
        }

        // A real update manifest is about 1 KB. A much larger answer from the server is
        // refused instead of being read into memory without limit.
        private const int MaxManifestChars = 262144;

        private static string HttpGetString(string url, int timeoutMs)
        {
            using (HttpWebResponse resp = OpenUpdateResponse(new Uri(url), timeoutMs, 0))
            using (Stream s = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(s, Encoding.UTF8))
            {
                char[] buffer = new char[16384];
                StringBuilder sb = new StringBuilder();
                int read;
                while ((read = reader.Read(buffer, 0, buffer.Length)) > 0)
                {
                    sb.Append(buffer, 0, read);
                    if (sb.Length > MaxManifestChars) throw new IOException("The update manifest is too large.");
                }
                return sb.ToString();
            }
        }

        // Downloads url to path. With allowResume and an existing part file it asks the
        // server for the rest (HTTP Range) and appends a 206 answer, so an interrupted
        // update download continues on the next start instead of starting over.
        private static void DownloadFile(string url, string path, int timeoutMs, bool allowResume, Action<long, long> onProgress = null)
        {
            long existing = 0;
            if (allowResume)
            {
                try { FileInfo fi = new FileInfo(path); if (fi.Exists) existing = fi.Length; } catch { existing = 0; }
            }
            using (HttpWebResponse resp = OpenUpdateResponse(new Uri(url), timeoutMs, existing))
            {
                if (resp.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable)
                {
                    // The part file is already as large as the file on the server; the
                    // SHA-256 check in CheckForUpdate decides whether it is complete.
                    return;
                }
                using (Stream s = resp.GetResponseStream())
                {
                    // Only 206 Partial Content continues the part file; any other answer
                    // (for example a server that ignores Range) starts the file again.
                    bool append = existing > 0 && resp.StatusCode == HttpStatusCode.PartialContent;
                    using (FileStream fs = new FileStream(path, append ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        // The shipped update is about 185 MB. A server that sends far more
                        // cannot fill the disk: the download stops and fails the checksum.
                        long limit = 800L * 1024 * 1024;
                        long total = append ? existing : 0;
                        long expected = total + (resp.ContentLength > 0 ? resp.ContentLength : 0);
                        long lastReport = 0;
                        if (onProgress != null) onProgress(total, expected);
                        byte[] buffer = new byte[65536];
                        int read;
                        while ((read = s.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            total += read;
                            if (total > limit) throw new IOException("The update file is too large.");
                            fs.Write(buffer, 0, read);
                            if (onProgress != null)
                            {
                                long nowMs = DateTime.UtcNow.Ticks / TimeSpan.TicksPerMillisecond;
                                if (nowMs - lastReport >= 500 || (expected > 0 && total >= expected))
                                {
                                    lastReport = nowMs;
                                    onProgress(total, expected);
                                }
                            }
                        }
                        if (onProgress != null) onProgress(total, expected);
                    }
                }
            }
        }

        private static string Sha256File(string path)
        {
            using (SHA256 sha = SHA256.Create())
            using (FileStream fs = File.OpenRead(path))
            {
                byte[] hash = sha.ComputeHash(fs);
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        // SHA-256 saved with a downloaded update (64 hex characters), or null when missing/invalid.
        private static string ReadPendingSha(string appDir)
        {
            try
            {
                string file = Path.Combine(appDir, "updates", "pending.sha256");
                if (!File.Exists(file)) return null;
                string sha = File.ReadAllText(file, Encoding.UTF8).Trim();
                return Regex.IsMatch(sha, "^[0-9a-fA-F]{64}$") ? sha.ToLowerInvariant() : null;
            }
            catch
            {
                return null;
            }
        }

        // Extracts zipPath into destDir. Every entry name is checked first and each
        // file is written by hand, so a zip-slip path can never write outside the
        // unpack folder. Windows also ignores trailing dots and spaces in a file
        // name, so a segment such as ".. " or "..." could act as ".."; such
        // segments, drive letters, alternate data streams and reserved device names
        // (CON, NUL, COM1...) are refused before anything is extracted.
        private static readonly HashSet<string> ReservedDeviceNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            "CON", "PRN", "AUX", "NUL",
            "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
            "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
        };

        private static string SafeZipEntryPath(string entryName, string root)
        {
            string rel = entryName.Replace('/', '\\');
            if (rel.Length == 0) return null;
            if (Path.IsPathRooted(rel) || rel.IndexOf(':') >= 0 || rel.StartsWith("\\\\"))
            {
                throw new InvalidDataException("The update contains an unsafe path: " + entryName);
            }
            foreach (string rawPart in rel.Split(new char[] { '\\' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string part = rawPart.TrimEnd(' ', '.');
                if (part.Length == 0 || part == "." || part == ".." || part != rawPart)
                {
                    throw new InvalidDataException("The update contains an unsafe path: " + entryName);
                }
                foreach (char c in rawPart)
                {
                    if (c < 32 || "<>\"|?*".IndexOf(c) >= 0)
                    {
                        throw new InvalidDataException("The update contains an unsafe path: " + entryName);
                    }
                }
                int dot = part.IndexOf('.');
                string stem = dot >= 0 ? part.Substring(0, dot) : part;
                if (ReservedDeviceNames.Contains(stem))
                {
                    throw new InvalidDataException("The update contains an unsafe path: " + entryName);
                }
            }
            string full = Path.GetFullPath(Path.Combine(root, rel));
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException("The update contains an unsafe path: " + entryName);
            }
            return full;
        }

        private static void ExtractZipSafe(string zipPath, string destDir)
        {
            Directory.CreateDirectory(destDir);
            string root = Path.GetFullPath(destDir).TrimEnd('\\') + "\\";
            using (ZipArchive zip = ZipFile.OpenRead(zipPath))
            {
                // Check every entry name before writing anything.
                foreach (ZipArchiveEntry entry in zip.Entries)
                {
                    string rel = entry.FullName.Replace('/', '\\');
                    string trimmed = rel.TrimEnd('\\');
                    if (trimmed.Length == 0) continue;
                    SafeZipEntryPath(trimmed, root);
                }
                foreach (ZipArchiveEntry entry in zip.Entries)
                {
                    string rel = entry.FullName.Replace('/', '\\');
                    bool isDirectory = rel.EndsWith("\\");
                    string trimmed = rel.TrimEnd('\\');
                    if (trimmed.Length == 0) continue;
                    string full = SafeZipEntryPath(trimmed, root);
                    if (isDirectory)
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

        // Returns "uptodate:<version>", "pending:<version>", "error:<reason>" or "disabled".
        // reportStatus (optional) receives "downloading:<version>:<percent>" while the
        // update file is being transferred, so status.txt shows real progress.
        private static string CheckForUpdate(string appDir, Action<string> reportStatus = null)
        {
            string updatesDir = Path.Combine(appDir, "updates");
            try
            {
                Directory.CreateDirectory(updatesDir);
                string manifestUrl = Environment.GetEnvironmentVariable("VEILFINCH_UPDATE_URL");
                if (string.IsNullOrEmpty(manifestUrl)) manifestUrl = DefaultUpdateUrl;
                Uri manifestUri;
                if (!Uri.TryCreate(manifestUrl, UriKind.Absolute, out manifestUri) || !IsAllowedUpdateUri(manifestUri) || !string.IsNullOrEmpty(manifestUri.UserInfo)) return "error:bad-manifest";
                string json = HttpGetString(manifestUrl, 8000);
                string version = JsonField(json, "version");
                string url = JsonField(json, "url");
                string sha = JsonField(json, "sha256");
                if (string.IsNullOrEmpty(version) || string.IsNullOrEmpty(url)) return "error:bad-manifest";
                if (!Regex.IsMatch(version, "^[0-9]+(\\.[0-9]+)*$")) return "error:bad-manifest";
                // A checksum is mandatory: an update without one is never accepted.
                if (string.IsNullOrEmpty(sha) || !Regex.IsMatch(sha, "^[0-9a-fA-F]{64}$")) return "error:bad-manifest";
                Uri updateUri;
                if (!Uri.TryCreate(url, UriKind.Absolute, out updateUri)) return "error:bad-manifest";
                if (!IsAllowedUpdateUri(updateUri) || !string.IsNullOrEmpty(updateUri.UserInfo)) return "error:bad-manifest";
                if (CompareVersions(version, AppVersion) <= 0) return "uptodate:" + AppVersion;
                if (ReadPendingVersion(appDir) == version && File.Exists(Path.Combine(updatesDir, "pending.zip")) && ReadPendingSha(appDir) != null)
                {
                    return "pending:" + version;
                }
                string partPath = Path.Combine(updatesDir, "pending.zip.part");
                bool hadPart = false;
                try { hadPart = File.Exists(partPath) && new FileInfo(partPath).Length > 0; } catch { hadPart = false; }
                Action<long, long> onProgress = null;
                if (reportStatus != null)
                {
                    reportStatus("downloading:" + version + ":0");
                    onProgress = delegate(long done, long expected)
                    {
                        int percent = expected > 0 ? (int)Math.Max(0, Math.Min(100, done * 100 / expected)) : 0;
                        reportStatus("downloading:" + version + ":" + percent);
                    };
                }
                DownloadFile(url, partPath, 240000, hadPart, onProgress);
                string actual = Sha256File(partPath);
                if (!string.Equals(actual, sha, StringComparison.OrdinalIgnoreCase) && hadPart)
                {
                    // The earlier part came from an older or broken download: start over once.
                    try { File.Delete(partPath); } catch { }
                    DownloadFile(url, partPath, 240000, false, onProgress);
                    actual = Sha256File(partPath);
                }
                if (!string.Equals(actual, sha, StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Delete(partPath); } catch { }
                    return "error:sha-mismatch";
                }
                File.Copy(partPath, Path.Combine(updatesDir, "pending.zip"), true);
                try { File.Delete(partPath); } catch { }
                // Save the expected checksum next to the zip; ApplyPendingUpdateIfAny checks
                // it again before unpacking, so a corrupt or replaced zip is never applied.
                WriteTextAtomic(Path.Combine(updatesDir, "pending.sha256"), sha.ToLowerInvariant());
                WriteTextAtomic(Path.Combine(updatesDir, "pending.txt"), version);
                return "pending:" + version;
            }
            catch (Exception ex)
            {
                return "error:" + OneLine(ex.Message);
            }
        }

        // Writes a small text file so readers never see a half-written value (status.txt,
        // pending.txt): write to a temp file, then replace the target.
        private static void WriteTextAtomic(string path, string text)
        {
            string dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            string tmp = path + ".tmp";
            File.WriteAllText(tmp, text, new UTF8Encoding(false));
            try
            {
                if (File.Exists(path)) File.Replace(tmp, path, null);
                else File.Move(tmp, path);
            }
            catch
            {
                try { File.Copy(tmp, path, true); } catch { }
                try { File.Delete(tmp); } catch { }
            }
        }

        // 0.4.16: Firefox builds its jump-list id for
        // Software\Mozilla\<app name>\TaskBarIDs\<engine folder>. Write Veilfinch.Browser
        // there (under both possible app names) so the right-click jump list matches
        // the Veilfinch taskbar group instead of an install hash.
        private static void RegisterTaskbarIdentity(string engineDir)
        {
            // Tests set VEILFINCH_TASKBAR_REG=0 so fake temp folders do not write
            // registry values on the developer PC.
            if (Environment.GetEnvironmentVariable("VEILFINCH_TASKBAR_REG") == "0") return;
            try
            {
                string enginePath = Path.GetFullPath(engineDir).TrimEnd('\\');
                foreach (string appName in new string[] { "Veilfinch", "Firefox" })
                {
                    using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Mozilla\" + appName + @"\TaskBarIDs"))
                    {
                        if (key != null) key.SetValue(enginePath, VeilfinchWindowBranding.AppId, RegistryValueKind.String);
                    }
                }
            }
            catch
            {
                // Best effort: the launcher still sets window properties and icons.
            }
        }

        // Core engine files Windows locks while a browser from this folder runs. If one
        // of them cannot be opened for writing, an update must not start copying: a
        // failed copy would leave the install half old and half new.
        private static bool CanWriteCoreFiles(string appDir, out string lockedName)
        {
            lockedName = null;
            string engineDir = Path.Combine(appDir, "engine");
            string[] names = { "veilfinch-engine.exe", "firefox.exe", "xul.dll", "CoreMessagingXP.dll", "nss3.dll", "gkcodecs.dll", "mozavcodec.dll" };
            foreach (string name in names)
            {
                string path = Path.Combine(engineDir, name);
                if (!File.Exists(path)) continue;
                try
                {
                    using (FileStream probe = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
                }
                catch (IOException)
                {
                    lockedName = name;
                    return false;
                }
                catch (UnauthorizedAccessException)
                {
                    lockedName = name;
                    return false;
                }
            }
            return true;
        }

        // Copies an update payload over the app folder, skipping user data (Profiles) and
        // the updates folder itself. Returns true when it was applied. Only one apply runs
        // at a time (named mutex), nothing is copied while the browser runs or its files
        // are locked, and a failed apply removes its unpack folder and keeps the pending
        // files so the update is retried on the next start.
        private static bool ApplyPendingUpdateIfAny(string appDir, out string version)
        {
            version = null;
            string updatesDir = Path.Combine(appDir, "updates");
            string pendingTxt = Path.Combine(updatesDir, "pending.txt");
            string pendingZip = Path.Combine(updatesDir, "pending.zip");
            string logPath = Path.Combine(updatesDir, "apply.log");
            string unpackDir = Path.Combine(updatesDir, "unpack");

            Mutex applyMutex = null;
            bool applyOwned = false;
            try
            {
                applyMutex = new Mutex(false, "Local\\VeilfinchApply_" + AppPathHash(appDir));
                try { applyOwned = applyMutex.WaitOne(180000); }
                catch (AbandonedMutexException) { applyOwned = true; }
            }
            catch
            {
                applyOwned = true;
                applyMutex = null;
            }
            try
            {
                if (!applyOwned) return false;
                if (!File.Exists(pendingTxt) || !File.Exists(pendingZip)) return false;
                // A half-unpacked folder from an interrupted earlier attempt is never reused.
                try { if (Directory.Exists(unpackDir)) Directory.Delete(unpackDir, true); } catch { }
                try
                {
                    if (IsEngineRunning(Path.Combine(appDir, "engine")))
                    {
                        File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " apply deferred: the browser is still running" + Environment.NewLine);
                        return false;
                    }
                    string lockedName;
                    if (!CanWriteCoreFiles(appDir, out lockedName))
                    {
                        File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " apply deferred: engine\\" + lockedName + " is locked by another process" + Environment.NewLine);
                        return false;
                    }
                }
                catch { }
                string pendingVersion = File.ReadAllText(pendingTxt, Encoding.UTF8).Trim();
                if (!Regex.IsMatch(pendingVersion, "^[0-9]+(\\.[0-9]+)*$") || CompareVersions(pendingVersion, AppVersion) <= 0)
                {
                    // A pending zip that is not newer than this app (for example left over
                    // from before a manual install of a newer Setup) or has an invalid version
                    // must never replace newer files. Drop it and report the installed version.
                    try { File.Delete(pendingZip); } catch { }
                    try { File.Delete(pendingTxt); } catch { }
                    try { File.Delete(Path.Combine(updatesDir, "pending.sha256")); } catch { }
                    try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " apply skipped: pending " + OneLine(pendingVersion) + " is not newer than " + AppVersion + Environment.NewLine); } catch { }
                    try { WriteTextAtomic(Path.Combine(updatesDir, "status.txt"), "uptodate:" + AppVersion); } catch { }
                    return false;
                }
                // The zip must still match the SHA-256 from the signed-feed manifest before
                // anything is unpacked. A missing, altered or corrupt file is dropped.
                string expectedSha = ReadPendingSha(appDir);
                string actualSha = null;
                try { actualSha = Sha256File(pendingZip); } catch { actualSha = null; }
                if (expectedSha == null || !string.Equals(expectedSha, actualSha, StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Delete(pendingZip); } catch { }
                    try { File.Delete(pendingTxt); } catch { }
                    try { File.Delete(Path.Combine(updatesDir, "pending.sha256")); } catch { }
                    try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " apply refused: pending update checksum mismatch" + Environment.NewLine); } catch { }
                    try { WriteTextAtomic(Path.Combine(updatesDir, "status.txt"), "error:sha-mismatch"); } catch { }
                    return false;
                }
                try
                {
                    version = pendingVersion;
                    if (Directory.Exists(unpackDir)) Directory.Delete(unpackDir, true);
                    ExtractZipSafe(pendingZip, unpackDir);
                    CopyTree(unpackDir, appDir, 0);
                    try { Directory.Delete(unpackDir, true); } catch { }
                    try { File.Delete(pendingZip); } catch { }
                    try { File.Delete(pendingTxt); } catch { }
                    try { File.Delete(Path.Combine(updatesDir, "pending.sha256")); } catch { }
                    WriteTextAtomic(Path.Combine(updatesDir, "applied.txt"),
                        version + " " + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"));
                    try { WriteTextAtomic(Path.Combine(updatesDir, "status.txt"), "uptodate:" + version); } catch { }
                    File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " applied " + version + Environment.NewLine);
                    return true;
                }
                catch (Exception ex)
                {
                    // Never leave a half-unpacked folder behind; pending.zip and pending.txt
                    // stay so the update is tried again on the next start.
                    try { if (Directory.Exists(unpackDir)) Directory.Delete(unpackDir, true); } catch { }
                    try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " apply failed: " + OneLine(ex.Message) + Environment.NewLine); } catch { }
                    version = null;
                    return false;
                }
            }
            finally
            {
                if (applyMutex != null)
                {
                    try { if (applyOwned) applyMutex.ReleaseMutex(); } catch { }
                    try { applyMutex.Dispose(); } catch { }
                }
            }
        }

        private static bool IsSamePath(string a, string b)
        {
            try
            {
                return string.Equals(Path.GetFullPath(a).TrimEnd('\\'), Path.GetFullPath(b).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        private static string GetRunningExePath()
        {
            try
            {
                return Process.GetCurrentProcess().MainModule.FileName;
            }
            catch
            {
                return null;
            }
        }

        // Windows locks a running .exe against being overwritten but allows renaming it.
        // The old launcher (this process, the update-session launcher, or both) is moved
        // to Veilfinch.exe.old, the new launcher is copied into place, and the .old file
        // is deleted on the next start. Retries cover another launcher still exiting.
        private static void ReplaceExeFile(string sourceFile, string destFile)
        {
            Exception last = null;
            for (int attempt = 0; attempt < 12; attempt++)
            {
                try
                {
                    File.Copy(sourceFile, destFile, true);
                    return;
                }
                catch (Exception ex)
                {
                    last = ex;
                }
                try
                {
                    if (File.Exists(destFile))
                    {
                        string oldFile = destFile + ".old";
                        try
                        {
                            if (File.Exists(oldFile)) File.Delete(oldFile);
                        }
                        catch
                        {
                            oldFile = destFile + "." + Process.GetCurrentProcess().Id + "." + attempt + ".old";
                        }
                        File.Move(destFile, oldFile);
                    }
                    File.Copy(sourceFile, destFile, true);
                    return;
                }
                catch (Exception ex2)
                {
                    last = ex2;
                }
                Thread.Sleep(400);
            }
            throw last ?? new IOException("Could not replace " + destFile);
        }

        private static void CopyTree(string fromDir, string toDir, int depth)
        {
            string runningExe = GetRunningExePath();
            foreach (string file in Directory.GetFiles(fromDir))
            {
                string name = Path.GetFileName(file);
                string dest = Path.Combine(toDir, name);
                bool isLauncher = depth == 0 && string.Equals(name, "Veilfinch.exe", StringComparison.OrdinalIgnoreCase);
                if (isLauncher || (runningExe != null && IsSamePath(dest, runningExe)))
                {
                    ReplaceExeFile(file, dest);
                }
                else
                {
                    File.Copy(file, dest, true);
                }
            }
            foreach (string dir in Directory.GetDirectories(fromDir))
            {
                string name = Path.GetFileName(dir);
                if (depth == 0 &&
                    (string.Equals(name, "Profiles", StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(name, "updates", StringComparison.OrdinalIgnoreCase)))
                {
                    continue;
                }
                string dest = Path.Combine(toDir, name);
                Directory.CreateDirectory(dest);
                CopyTree(dir, dest, depth + 1);
            }
        }

        /* ------------------------------------------------------------------ */
        /* Profile, policies, priming, theme, user.js                          */
        /* ------------------------------------------------------------------ */

        private static string ResolveProfileDir(string appDir)
        {
            string fromEnv = Environment.GetEnvironmentVariable("VEILFINCH_PROFILE_DIR");
            if (!string.IsNullOrEmpty(fromEnv))
            {
                Directory.CreateDirectory(fromEnv);
                return fromEnv;
            }

            // Veilfinch keeps everything portable: policies.json is rewritten next to the
            // engine and the profile lives next to Veilfinch.exe, so the folder must be
            // writable (the installer uses %LOCALAPPDATA%\Veilfinch).
            string portable = Path.Combine(appDir, "Profiles", "Default");
            try
            {
                Directory.CreateDirectory(portable);
                string probe = Path.Combine(portable, ".veilfinch-write-test");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return portable;
            }
            catch (Exception ex)
            {
                throw new IOException(
                    "Veilfinch cannot write to its folder:\n" + appDir +
                    "\n\nRun the Veilfinch installer again, or move the folder to a place you can write to, such as Documents.\n\n" +
                    ex.Message);
            }
        }

        // Every Veilfinch window must use one profile. The launcher always passes
        // "-profile <appDir>\Profiles\Default", but the engine also has its own default
        // profile store in %APPDATA%\veilfinch (LibreWolf's application.ini Profile name).
        // A launch of the engine without -profile - the taskbar jump list in
        // 0.4.7 and older, a shortcut to the engine, a command line - used that store
        // and opened a second profile with no bookmarks, logins or add-ons, which looks
        // like a fresh browser. Point the default store at the real profile: the engine
        // reads an absolute Path/Default (checked on the built engine) and then opens,
        // or forwards to, the same running browser as the launcher.
        private static void SyncDefaultProfileStore(string appDir, string profileDir)
        {
            try
            {
                string roaming = Environment.GetEnvironmentVariable("VEILFINCH_ROAMING_ROOT");
                if (string.IsNullOrEmpty(roaming))
                {
                    // Tests run the launcher against copies in %TEMP% and with
                    // VEILFINCH_PROFILE_DIR; they must never change the real store.
                    if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("VEILFINCH_PROFILE_DIR"))) return;
                    string appFull = Path.GetFullPath(appDir).TrimEnd('\\').ToLowerInvariant() + "\\";
                    string tempPrefix = Path.GetTempPath().TrimEnd('\\').ToLowerInvariant() + "\\";
                    if (appFull.StartsWith(tempPrefix)) return;
                    roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                }
                string root = Path.Combine(roaming, "veilfinch");
                string full = Path.GetFullPath(profileDir).TrimEnd('\\');
                List<string> hashes = new List<string>();
                AddInstallHashes(hashes, Path.Combine(root, "installs.ini"));
                AddInstallHashes(hashes, Path.Combine(root, "profiles.ini"));
                StringBuilder p = new StringBuilder();
                p.AppendLine("[General]");
                p.AppendLine("StartWithLastProfile=1");
                p.AppendLine("Version=2");
                p.AppendLine();
                p.AppendLine("[Profile0]");
                p.AppendLine("Name=default");
                p.AppendLine("IsRelative=0");
                p.AppendLine("Path=" + full);
                p.AppendLine("Default=1");
                p.AppendLine();
                StringBuilder installs = new StringBuilder();
                foreach (string hash in hashes)
                {
                    p.AppendLine("[Install" + hash + "]");
                    p.AppendLine("Default=" + full);
                    p.AppendLine("Locked=1");
                    p.AppendLine();
                    installs.AppendLine("[" + hash + "]");
                    installs.AppendLine("Default=" + full);
                    installs.AppendLine("Locked=1");
                    installs.AppendLine();
                }
                Directory.CreateDirectory(root);
                WriteTextAtomic(Path.Combine(root, "profiles.ini"), p.ToString());
                if (installs.Length > 0) WriteTextAtomic(Path.Combine(root, "installs.ini"), installs.ToString());
            }
            catch
            {
                // Best effort: the launcher itself always starts the engine with -profile.
            }
        }

        // Install hash sections look like [Install51087C0D0FA50C6C] (profiles.ini) or
        // [51087C0D0FA50C6C] (installs.ini). Existing keys are kept because the engine
        // matches its own install path hash to pick the default profile.
        private static void AddInstallHashes(List<string> hashes, string iniPath)
        {
            try
            {
                if (!File.Exists(iniPath)) return;
                foreach (string line in File.ReadAllLines(iniPath))
                {
                    Match m = Regex.Match(line.Trim(), @"^\[(?:Install)?([0-9A-Fa-f]{16})\]$");
                    if (!m.Success) continue;
                    string h = m.Groups[1].Value.ToUpperInvariant();
                    if (!hashes.Contains(h)) hashes.Add(h);
                }
            }
            catch { }
        }

        // policies.json must point at the bundled extensions with absolute file:// URLs.
        // The launcher rewrites it on every start, so the folder can be moved or renamed.
        private static void WritePolicies(string engineDir)
        {
            string distributionDir = Path.Combine(engineDir, "distribution");
            string templatePath = Path.Combine(distributionDir, "policies.template.json");
            if (!File.Exists(templatePath)) return;

            string extensionDir = Path.Combine(distributionDir, "veilfinch", "extensions");
            string json = File.ReadAllText(templatePath, Encoding.UTF8);
            json = json.Replace("__VF_UBLOCK__", new Uri(Path.Combine(extensionDir, "ublock-origin.xpi")).AbsoluteUri);
            json = json.Replace("__VF_START__", new Uri(Path.Combine(extensionDir, "veilfinch-start.xpi")).AbsoluteUri);

            string policiesPath = Path.Combine(distributionDir, "policies.json");
            try
            {
                // Atomic write: a crash mid-write cannot leave a half-written policy file.
                WriteTextAtomic(policiesPath, json);
            }
            catch (Exception ex)
            {
                throw new IOException(
                    "Veilfinch cannot write its settings next to the engine.\n" +
                    "Run the Veilfinch installer again, or move the folder to a place you can write to, such as Documents.\n\n" +
                    ex.Message);
            }
        }

        // Removes files that older Veilfinch builds put in the engine folder but that are
        // no longer part of the bundle. An in-place update only adds and replaces files.
        private static void RemoveObsoleteBundledFiles(string engineDir)
        {
            try
            {
                string old = Path.Combine(engineDir, "distribution", "veilfinch", "extensions", "clearurls.xpi");
                if (File.Exists(old)) File.Delete(old);
            }
            catch
            {
                // Best effort: the policy no longer points at the file either way.
            }
        }

        // True when a profile made by 0.3.7 or earlier still has the bundled ClearURLs
        // add-on. The 0.3.8 policy no longer installs it, but Firefox keeps an add-on that
        // is already installed, so the hidden primer uninstalls it with AddonManager.
        // The marker file is checked first: the cleanup runs once, so a ClearURLs that the
        // user installs later (from addons.mozilla.org) stays installed.
        private static bool ProfileHasLegacyClearUrls(string profileDir)
        {
            try
            {
                if (File.Exists(Path.Combine(profileDir, ".veilfinch-legacy-cleanup"))) return false;
                if (File.Exists(Path.Combine(profileDir, "extensions", LegacyClearUrlsId + ".xpi"))) return true;
                string extJson = Path.Combine(profileDir, "extensions.json");
                if (File.Exists(extJson))
                {
                    string text = File.ReadAllText(extJson, Encoding.UTF8);
                    if (text.IndexOf(LegacyClearUrlsToken, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                }
            }
            catch
            {
                // Unreadable profile: do not start a primer for it.
            }
            return false;
        }

        // Runs the engine hidden (headless) on a privileged helper page that quits cleanly
        // as soon as the bundled add-ons are active. Runs on the first start, and once
        // more for old profiles that still have the bundled ClearURLs add-on (the primer
        // uninstalls it with the browser's AddonManager).
        // Returns true when the hidden primer ran (the caller then waits for it to end).
        private static bool PrimeProfileIfNeeded(string engineExe, string engineDir, string profileDir, bool engineRunning, bool allowDowngrade)
        {
            // Done only when the add-ons file exists AND prefs.js has the start-page UUID.
            // If a previous primer was killed part-way, the next start primes again.
            bool prepared = File.Exists(Path.Combine(profileDir, "extensions.json")) &&
                ReadStartPageUuid(Path.Combine(profileDir, "prefs.js")) != null;
            bool legacyAddon = !engineRunning && ProfileHasLegacyClearUrls(profileDir);
            if (prepared && !legacyAddon) return false;
            // 0.4.7: never start the headless primer while a Veilfinch engine is running.
            // The primer attaches to that browser (same profile) and its quit closes it,
            // which is what made the browser open and close right after Restart to update.
            // A running browser prepares the profile itself; the next clean start primes.
            if (engineRunning) return false;

            try
            {
                ProcessStartInfo prime = new ProcessStartInfo();
                prime.FileName = engineExe;
                prime.Arguments = (allowDowngrade ? "-allow-downgrade " : "") +
                                  "-headless -profile \"" + profileDir.TrimEnd('\\') +
                                  "\" -chrome \"chrome://browser/content/veilfinch-prime.html\"";
                prime.WorkingDirectory = engineDir;
                prime.UseShellExecute = false;
                prime.CreateNoWindow = true;
                using (Process p = Process.Start(prime))
                {
                    if (p != null)
                    {
                        p.WaitForExit(35000);
                        if (!p.HasExited)
                        {
                            try { p.Kill(); } catch { }
                        }
                    }
                }
            }
            catch
            {
                // Priming is best effort; the browser still starts without it.
            }
            if (legacyAddon)
            {
                // Fallback when the primer could not remove the add-on (for example it was
                // killed): delete the XPI file; Firefox drops an add-on whose file is gone
                // on the next start. The marker keeps the primer from running every start.
                try
                {
                    string xpi = Path.Combine(profileDir, "extensions", LegacyClearUrlsId + ".xpi");
                    if (File.Exists(xpi)) File.Delete(xpi);
                }
                catch { }
                try { File.WriteAllText(Path.Combine(profileDir, ".veilfinch-legacy-cleanup"), "done"); } catch { }
            }
            return true;
        }

        // Copies the theme Veilfinch manages inside the profile (userChrome.css).
        // It is rewritten on every start; user.js is written by WriteUserJs.
        private static void SyncBrandingFiles(string engineDir, string profileDir)
        {
            string sourceChrome = Path.Combine(engineDir, "distribution", "veilfinch", "chrome", "userChrome.css");
            if (File.Exists(sourceChrome))
            {
                try
                {
                    string chromeDir = Path.Combine(profileDir, "chrome");
                    Directory.CreateDirectory(chromeDir);
                    File.Copy(sourceChrome, Path.Combine(chromeDir, "userChrome.css"), true);
                }
                catch
                {
                    // Theme is cosmetic; never block the browser for it.
                }
            }
        }

        // True when compatibility.ini says the profile was last opened by a newer engine
        // (for example Firefox 162.0.1 from 0.4.10, before the ESR 153 engine). Firefox
        // then stops at the "Using an older version of Firefox" prompt and offers only a
        // new profile; -allow-downgrade lets the real profile open with its data.
        private static bool ProfileNeedsDowngrade(string profileDir, string engineDir)
        {
            try
            {
                string engineVersion = ReadEngineVersion(engineDir);
                if (string.IsNullOrEmpty(engineVersion)) return false;
                string compat = Path.Combine(profileDir, "compatibility.ini");
                if (!File.Exists(compat)) return false;
                Match m = Regex.Match(File.ReadAllText(compat, Encoding.UTF8), @"(?m)^LastVersion=([0-9]+(?:\.[0-9]+)*)");
                if (!m.Success) return false;
                return CompareVersions(m.Groups[1].Value, engineVersion) > 0;
            }
            catch
            {
                return false;
            }
        }

        // Reads the Gecko version from engine/application.ini (for example 153.9.0).
        private static string ReadEngineVersion(string engineDir)
        {
            try
            {
                string ini = Path.Combine(engineDir, "application.ini");
                if (!File.Exists(ini)) return null;
                Match m = Regex.Match(File.ReadAllText(ini, Encoding.UTF8), @"(?m)^Version=([0-9]+\.[0-9]+(?:\.[0-9]+)?)");
                return m.Success ? m.Groups[1].Value : null;
            }
            catch
            {
                return null;
            }
        }

        // Browser name shown by websites comes from the user agent. Veilfinch sends the
        // standard Firefox user agent (no extra product token), so streaming services and
        // sign-in pages treat it exactly like Firefox ESR 153:
        //   Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:153.0) Gecko/20100101 Firefox/153.0
        // In Firefox user agents rv is always major.0, also for ESR point releases
        // such as 153.9.0. The Veilfinch name is still used in the window title,
        // taskbar/Start pin and About window.
        private static string BuildUserAgent(string engineDir)
        {
            string engineVersion = ReadEngineVersion(engineDir);
            string rv = "153.0";
            if (!string.IsNullOrEmpty(engineVersion))
            {
                string[] parts = engineVersion.Split('.');
                if (parts.Length >= 1 && parts[0].Length > 0) rv = parts[0] + ".0";
            }
            return "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:" + rv + ") Gecko/20100101 Firefox/" + rv;
        }

        private static void WriteUserJs(string profileDir, string engineDir)
        {
            string uuid = ReadStartPageUuid(Path.Combine(profileDir, "prefs.js"));
            string homepage = string.IsNullOrEmpty(uuid)
                ? "about:newtab"
                : "moz-extension://" + uuid + "/start.html";

            StringBuilder sb = new StringBuilder();
            sb.AppendLine("// Managed by the Veilfinch launcher. Rewritten on every start.");
            sb.AppendLine("// Change other prefs in about:config or Settings; they are not touched here.");
            sb.AppendLine("user_pref(\"browser.newtab.preload\", false);");
            sb.AppendLine("user_pref(\"browser.startup.page\", 1);");
            sb.AppendLine("user_pref(\"browser.startup.homepage\", \"" + homepage + "\");");
            // Normal windows keep cookies, history and logins like an everyday browser.
            sb.AppendLine("user_pref(\"privacy.sanitize.sanitizeOnShutdown\", false);");
            sb.AppendLine("user_pref(\"privacy.clearOnShutdown_v2.cookiesAndStorage\", false);");
            sb.AppendLine("user_pref(\"network.cookie.lifetimePolicy\", 0);");
            sb.AppendLine("user_pref(\"general.useragent.override\", \"" + BuildUserAgent(engineDir) + "\");");
            WriteTextAtomic(Path.Combine(profileDir, "user.js"), sb.ToString());
        }

        private static string ReadStartPageUuid(string prefsPath)
        {
            try
            {
                if (!File.Exists(prefsPath)) return null;
                string text = File.ReadAllText(prefsPath, Encoding.UTF8);
                Match m = Regex.Match(text, @"veilfinch-start@veilfinch\.local\\"":\\""([0-9a-fA-F\-]{36})");
                return m.Success ? m.Groups[1].Value : null;
            }
            catch
            {
                return null;
            }
        }

        private static string JoinArgs(string[] args)
        {
            if (args == null) return "";
            StringBuilder joined = new StringBuilder();
            foreach (string arg in args)
            {
                if (string.Equals(arg, "--prepare-only", StringComparison.OrdinalIgnoreCase)) continue;
                if (string.Equals(arg, "--apply-update", StringComparison.OrdinalIgnoreCase)) continue;
                if (joined.Length > 0) joined.Append(' ');
                joined.Append(Quote(arg));
            }
            return joined.ToString();
        }

        // Standard Windows command-line quoting: backslashes are doubled only when they
        // come right before a quote, and a trailing backslash pair precedes the closing quote.
        private static string Quote(string arg)
        {
            if (arg.Length == 0) return "\"\"";
            if (arg.IndexOfAny(new char[] { ' ', '\t', '"' }) < 0) return arg;
            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in arg)
            {
                if (c == '\\')
                {
                    backslashes++;
                    continue;
                }
                if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                    continue;
                }
                if (backslashes > 0)
                {
                    sb.Append('\\', backslashes);
                    backslashes = 0;
                }
                sb.Append(c);
            }
            if (backslashes > 0) sb.Append('\\', backslashes * 2);
            sb.Append('"');
            return sb.ToString();
        }
    }
    // 0.4.14: repairs profile storage that came from a newer Firefox (for example
    // Firefox 162 data imported into the ESR 153 engine). Such a profile has a newer
    // storage.sqlite schema, a newer IndexedDB schema 27 with structured-clone
    // version 9, and Cache API caches.sqlite files the ESR engine cannot open.
    // Without this repair every extension storage and site localStorage call fails.
    // The repair converts the database schemas and clone headers in place and keeps
    // a full backup of the old storage in the profile folder. If the conversion
    // fails, it moves the incompatible storage aside so the engine rebuilds it.
    internal static class ProfileStorageRepair
    {
        private const string GroupId = "Veilfinch.Browser";
        private static readonly IntPtr SqliteTransient = new IntPtr(-1);
        private static uint[] crcTable;

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_open_v2(byte[] filename, out IntPtr db, int flags, IntPtr vfs);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_close(IntPtr db);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_exec(IntPtr db, byte[] sql, IntPtr callback, IntPtr arg, out IntPtr errmsg);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern void sqlite3_free(IntPtr ptr);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int nByte, out IntPtr stmt, out IntPtr tail);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_step(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_finalize(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_reset(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_clear_bindings(IntPtr stmt);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern long sqlite3_column_int64(IntPtr stmt, int col);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr sqlite3_column_blob(IntPtr stmt, int col);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_column_bytes(IntPtr stmt, int col);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr sqlite3_column_text(IntPtr stmt, int col);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_bind_blob(IntPtr stmt, int index, byte[] value, int n, IntPtr destructor);

        [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
        private static extern int sqlite3_bind_int64(IntPtr stmt, int index, long value);

        public static void Repair(string profileDir)
        {
            string storageDir = Path.Combine(profileDir, "storage");
            string storageDb = Path.Combine(profileDir, "storage.sqlite");
            bool needsRepair = ReadUserVersion(storageDb) > 131075;
            List<string> idbDbs = new List<string>();
            if (Directory.Exists(storageDir))
            {
                try
                {
                    foreach (string db in Directory.GetFiles(storageDir, "*.sqlite", SearchOption.AllDirectories))
                    {
                        if (!string.Equals(Path.GetFileName(Path.GetDirectoryName(db)), "idb", StringComparison.OrdinalIgnoreCase)) continue;
                        idbDbs.Add(db);
                        if (ReadUserVersion(db) > 416) needsRepair = true;
                    }
                }
                catch { }
            }
            if (!needsRepair) return;

            string backupDir = null;
            try
            {
                backupDir = Path.Combine(profileDir, "storage-backup-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"));
                Directory.CreateDirectory(backupDir);
                if (File.Exists(storageDb)) File.Copy(storageDb, Path.Combine(backupDir, "storage.sqlite"), true);
                foreach (string side in new string[] { "storage.sqlite-wal", "storage.sqlite-shm" })
                {
                    string p = Path.Combine(profileDir, side);
                    if (File.Exists(p)) File.Copy(p, Path.Combine(backupDir, side), true);
                }
                if (Directory.Exists(storageDir)) CopyDirectory(storageDir, Path.Combine(backupDir, "storage"));
            }
            catch
            {
                backupDir = null;
            }

            try
            {
                RepairStorageDatabase(storageDb);
                foreach (string db in idbDbs) RepairIdbDatabase(db);
                if (Directory.Exists(storageDir))
                {
                    ConvertExternalFiles(storageDir);
                    RemoveIncompatibleCaches(storageDir);
                }
            }
            catch
            {
                if (backupDir == null) return;
                // The conversion failed unexpectedly. Keep the old data in the backup
                // and let the engine rebuild working storage so extensions still work.
                try { if (File.Exists(storageDb)) File.Delete(storageDb); } catch { }
                try { if (Directory.Exists(storageDir)) Directory.Delete(storageDir, true); } catch { }
            }
        }

        public static string GroupIdValue { get { return GroupId; } }

        private static byte[] Utf8Z(string text)
        {
            byte[] raw = Encoding.UTF8.GetBytes(text);
            byte[] z = new byte[raw.Length + 1];
            Buffer.BlockCopy(raw, 0, z, 0, raw.Length);
            return z;
        }

        private static int ReadUserVersion(string path)
        {
            try
            {
                if (!File.Exists(path)) return -1;
                byte[] header = new byte[64];
                using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    if (fs.Read(header, 0, header.Length) < header.Length) return -1;
                }
                if (header[0] != (byte)'S' || header[1] != (byte)'Q' || header[2] != (byte)'L' || header[3] != (byte)'i') return -1;
                return (header[60] << 24) | (header[61] << 16) | (header[62] << 8) | header[63];
            }
            catch { return -1; }
        }

        private static void CopyDirectory(string from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (string file in Directory.GetFiles(from)) File.Copy(file, Path.Combine(to, Path.GetFileName(file)), true);
            foreach (string dir in Directory.GetDirectories(from)) CopyDirectory(dir, Path.Combine(to, Path.GetFileName(dir)));
        }

        private static IntPtr OpenDb(string path)
        {
            IntPtr db;
            int rc = sqlite3_open_v2(Utf8Z(path), out db, 2, IntPtr.Zero);
            if (rc != 0 || db == IntPtr.Zero) throw new IOException("Cannot open SQLite database: " + path + " (" + rc + ")");
            try { Exec(db, "PRAGMA busy_timeout=5000;"); } catch { }
            return db;
        }

        private static void Exec(IntPtr db, string sql)
        {
            IntPtr err;
            int rc = sqlite3_exec(db, Utf8Z(sql), IntPtr.Zero, IntPtr.Zero, out err);
            if (err != IntPtr.Zero) sqlite3_free(err);
            if (rc != 0) throw new IOException("SQLite error " + rc + " while running: " + sql);
        }

        private static long QueryLong(IntPtr db, string sql)
        {
            IntPtr stmt = IntPtr.Zero;
            IntPtr tail;
            int rc = sqlite3_prepare_v2(db, Utf8Z(sql), -1, out stmt, out tail);
            if (rc != 0 || stmt == IntPtr.Zero) throw new IOException("SQLite prepare failed " + rc + ": " + sql);
            try
            {
                rc = sqlite3_step(stmt);
                if (rc != 100) throw new IOException("SQLite query returned " + rc + ": " + sql);
                return sqlite3_column_int64(stmt, 0);
            }
            finally { sqlite3_finalize(stmt); }
        }

        private static bool TableHasColumn(IntPtr db, string table, string column)
        {
            IntPtr stmt = IntPtr.Zero;
            IntPtr tail;
            int rc = sqlite3_prepare_v2(db, Utf8Z("PRAGMA table_info(" + table + ");"), -1, out stmt, out tail);
            if (rc != 0 || stmt == IntPtr.Zero) return false;
            try
            {
                while (true)
                {
                    rc = sqlite3_step(stmt);
                    if (rc == 100)
                    {
                        IntPtr name = sqlite3_column_text(stmt, 1);
                        string text = name == IntPtr.Zero ? "" : Marshal.PtrToStringAnsi(name);
                        if (string.Equals(text, column, StringComparison.OrdinalIgnoreCase)) return true;
                    }
                    else return false;
                }
            }
            finally { sqlite3_finalize(stmt); }
        }

        private static bool TableExists(IntPtr db, string table)
        {
            try
            {
                return QueryLong(db, "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='" + table.Replace("'", "''") + "';") > 0;
            }
            catch { return false; }
        }

        private static void RepairStorageDatabase(string path)
        {
            if (!File.Exists(path)) return;
            IntPtr db = OpenDb(path);
            try
            {
                if (QueryLong(db, "PRAGMA user_version;") <= 131075) return;
                Exec(db, "BEGIN IMMEDIATE;");
                try
                {
                    if (TableHasColumn(db, "origin", "metadata_flags"))
                    {
                        Exec(db, "CREATE TABLE origin_veilfinch_new( repository_id INTEGER NOT NULL, suffix TEXT, group_ TEXT NOT NULL, origin TEXT NOT NULL, client_usages TEXT NOT NULL, usage INTEGER NOT NULL, last_access_time INTEGER NOT NULL, last_maintenance_date INTEGER NOT NULL, accessed INTEGER NOT NULL, persisted INTEGER NOT NULL, PRIMARY KEY (repository_id, origin), FOREIGN KEY (repository_id) REFERENCES repository(id) );");
                        Exec(db, "INSERT INTO origin_veilfinch_new (repository_id, suffix, group_, origin, client_usages, usage, last_access_time, last_maintenance_date, accessed, persisted) SELECT repository_id, suffix, group_, origin, client_usages, usage, last_access_time, last_maintenance_date, CASE WHEN (metadata_flags & 2) <> 0 THEN 1 ELSE 0 END, CASE WHEN (metadata_flags & 8) <> 0 THEN 1 ELSE 0 END FROM origin;");
                        Exec(db, "DROP TABLE origin;");
                        Exec(db, "ALTER TABLE origin_veilfinch_new RENAME TO origin;");
                    }
                    else if (!TableHasColumn(db, "origin", "accessed") || !TableHasColumn(db, "origin", "persisted"))
                    {
                        throw new IOException("Unknown storage.sqlite origin schema.");
                    }
                    if (TableExists(db, "database")) Exec(db, "UPDATE database SET cache_version=3;");
                    Exec(db, "PRAGMA user_version=131075;");
                    Exec(db, "COMMIT;");
                }
                catch
                {
                    try { Exec(db, "ROLLBACK;"); } catch { }
                    throw;
                }
            }
            finally { sqlite3_close(db); }
        }

        private static void RepairIdbDatabase(string path)
        {
            IntPtr db = OpenDb(path);
            try
            {
                if (!TableExists(db, "object_data"))
                {
                    long uv = QueryLong(db, "PRAGMA user_version;");
                    if (uv > 416) Exec(db, "PRAGMA user_version=416;");
                    return;
                }
                IntPtr select = IntPtr.Zero;
                IntPtr update = IntPtr.Zero;
                IntPtr tail;
                int rc = sqlite3_prepare_v2(db, Utf8Z("SELECT object_store_id, key, data FROM object_data WHERE typeof(data)='blob';"), -1, out select, out tail);
                if (rc != 0 || select == IntPtr.Zero) throw new IOException("Cannot read object_data in " + path);
                rc = sqlite3_prepare_v2(db, Utf8Z("UPDATE object_data SET data=? WHERE object_store_id=? AND key=?;"), -1, out update, out tail);
                if (rc != 0 || update == IntPtr.Zero) { sqlite3_finalize(select); throw new IOException("Cannot prepare object_data update in " + path); }
                try
                {
                    Exec(db, "BEGIN IMMEDIATE;");
                    try
                    {
                        while (true)
                        {
                            rc = sqlite3_step(select);
                            if (rc == 101) break;
                            if (rc != 100) throw new IOException("SQLite read failed " + rc + " in " + path);
                            long storeId = sqlite3_column_int64(select, 0);
                            int keyLen = sqlite3_column_bytes(select, 1);
                            IntPtr keyPtr = sqlite3_column_blob(select, 1);
                            byte[] key = new byte[keyLen];
                            if (keyLen > 0 && keyPtr != IntPtr.Zero) Marshal.Copy(keyPtr, key, 0, keyLen);
                            int dataLen = sqlite3_column_bytes(select, 2);
                            IntPtr dataPtr = sqlite3_column_blob(select, 2);
                            if (dataLen <= 0 || dataPtr == IntPtr.Zero) continue;
                            byte[] blob = new byte[dataLen];
                            Marshal.Copy(dataPtr, blob, 0, dataLen);
                            byte[] converted = ConvertCloneBlob(blob);
                            if (converted == null) continue;
                            sqlite3_reset(update);
                            sqlite3_clear_bindings(update);
                            if (sqlite3_bind_blob(update, 1, converted, converted.Length, SqliteTransient) != 0) throw new IOException("bind data failed");
                            if (sqlite3_bind_int64(update, 2, storeId) != 0) throw new IOException("bind store id failed");
                            if (sqlite3_bind_blob(update, 3, key, key.Length, SqliteTransient) != 0) throw new IOException("bind key failed");
                            rc = sqlite3_step(update);
                            if (rc != 101) throw new IOException("SQLite update failed " + rc + " in " + path);
                        }
                        Exec(db, "COMMIT;");
                    }
                    catch
                    {
                        try { Exec(db, "ROLLBACK;"); } catch { }
                        throw;
                    }
                }
                finally
                {
                    sqlite3_finalize(select);
                    sqlite3_finalize(update);
                }
                if (QueryLong(db, "PRAGMA user_version;") > 416) Exec(db, "PRAGMA user_version=416;");
            }
            finally { sqlite3_close(db); }
        }

        private static byte[] ConvertCloneBlob(byte[] blob)
        {
            byte[] raw = SnappyDecompress(blob, 0, blob.Length);
            if (raw == null || raw.Length < 8) return null;
            if (raw[4] != 0 || raw[5] != 0 || raw[6] != 0xF1 || raw[7] != 0xFF) return null;
            if ((raw[2] | (raw[3] << 8)) == 0) return null;
            raw[2] = 0;
            raw[3] = 0;
            return SnappyCompressLiteral(raw);
        }

        private static byte[] SnappyDecompress(byte[] input, int offset, int length)
        {
            try
            {
                int pos = offset;
                int end = offset + length;
                long ulen = 0;
                int shift = 0;
                while (true)
                {
                    if (pos >= end || shift > 35) return null;
                    int c = input[pos++];
                    ulen |= (long)(c & 0x7F) << shift;
                    shift += 7;
                    if ((c & 0x80) == 0) break;
                }
                if (ulen < 0 || ulen > int.MaxValue) return null;
                byte[] output = new byte[(int)ulen];
                int outPos = 0;
                while (pos < end && outPos < output.Length)
                {
                    int tag = input[pos++];
                    int type = tag & 3;
                    if (type == 0)
                    {
                        int n = (tag >> 2) + 1;
                        if (n > 60)
                        {
                            int extra = n - 60;
                            if (pos + extra > end) return null;
                            long val = 0;
                            for (int i = 0; i < extra; i++) val |= (long)input[pos++] << (8 * i);
                            if (val >= int.MaxValue) return null;
                            n = (int)val + 1;
                        }
                        if (n < 0 || pos + n > end || outPos + n > output.Length) return null;
                        Buffer.BlockCopy(input, pos, output, outPos, n);
                        pos += n;
                        outPos += n;
                    }
                    else
                    {
                        int n;
                        long off;
                        if (type == 1)
                        {
                            n = 4 + ((tag >> 2) & 7);
                            if (pos >= end) return null;
                            off = ((tag & 0xE0) << 3) | input[pos++];
                        }
                        else if (type == 2)
                        {
                            n = (tag >> 2) + 1;
                            if (pos + 2 > end) return null;
                            off = (long)(input[pos] | (input[pos + 1] << 8));
                            pos += 2;
                        }
                        else
                        {
                            n = (tag >> 2) + 1;
                            if (pos + 4 > end) return null;
                            off = (long)(uint)(input[pos] | (input[pos + 1] << 8) | (input[pos + 2] << 16) | (input[pos + 3] << 24));
                            pos += 4;
                        }
                        if (off <= 0 || off > outPos || outPos + n > output.Length) return null;
                        int src = outPos - (int)off;
                        for (int i = 0; i < n; i++)
                        {
                            output[outPos++] = output[src + i];
                        }
                    }
                }
                if (outPos != output.Length) return null;
                return output;
            }
            catch { return null; }
        }

        private static void WriteVarint(MemoryStream ms, long value)
        {
            ulong v = (ulong)value;
            while (v >= 0x80)
            {
                ms.WriteByte((byte)((v & 0x7F) | 0x80));
                v >>= 7;
            }
            ms.WriteByte((byte)v);
        }

        private static byte[] SnappyCompressLiteral(byte[] data)
        {
            using (MemoryStream ms = new MemoryStream(data.Length + data.Length / 64 + 16))
            {
                WriteVarint(ms, data.Length);
                int offset = 0;
                while (offset < data.Length)
                {
                    int chunk = Math.Min(65536, data.Length - offset);
                    int n = chunk - 1;
                    if (n < 60)
                    {
                        ms.WriteByte((byte)(n << 2));
                    }
                    else
                    {
                        int extra = n <= 0xFF ? 1 : (n <= 0xFFFF ? 2 : (n <= 0xFFFFFF ? 3 : 4));
                        ms.WriteByte((byte)((59 + extra) << 2));
                        for (int i = 0; i < extra; i++) ms.WriteByte((byte)(n >> (8 * i)));
                    }
                    ms.Write(data, offset, chunk);
                    offset += chunk;
                }
                return ms.ToArray();
            }
        }

        private static void InitCrc()
        {
            if (crcTable != null) return;
            uint[] table = new uint[256];
            for (uint i = 0; i < 256; i++)
            {
                uint c = i;
                for (int k = 0; k < 8; k++) c = ((c & 1) != 0) ? (0x82F63B78u ^ (c >> 1)) : (c >> 1);
                table[i] = c;
            }
            crcTable = table;
        }

        private static uint FirefoxMaskedCrc(byte[] data, int offset, int length)
        {
            InitCrc();
            uint crc = 0xFFFFFFFFu;
            for (int i = offset; i < offset + length; i++) crc = crcTable[(crc ^ data[i]) & 0xFF] ^ (crc >> 8);
            // Firefox writes ComputeCrc32c(~0, data, len) without the final inversion.
            return unchecked(((crc >> 15) | (crc << 17)) + 0xA282EAD8u);
        }

        private static void ConvertExternalFiles(string storageDir)
        {
            foreach (string dir in Directory.GetDirectories(storageDir, "*.files", SearchOption.AllDirectories))
            {
                if (!string.Equals(Path.GetFileName(Path.GetDirectoryName(dir)), "idb", StringComparison.OrdinalIgnoreCase)) continue;
                foreach (string file in Directory.GetFiles(dir))
                {
                    try { ConvertSnappyFramedFile(file); } catch { }
                }
            }
        }

        private static void ConvertSnappyFramedFile(string path)
        {
            byte[] data = File.ReadAllBytes(path);
            if (data.Length < 10) return;
            byte[] magic = new byte[] { 0xFF, 0x06, 0x00, 0x00, 0x73, 0x4E, 0x61, 0x50, 0x70, 0x59 };
            for (int i = 0; i < magic.Length; i++) if (data[i] != magic[i]) return;
            int pos = 10;
            bool changed = false;
            List<byte[]> chunks = new List<byte[]>();
            while (pos < data.Length)
            {
                if (pos + 4 > data.Length) return;
                int type = data[pos];
                int clen = data[pos + 1] | (data[pos + 2] << 8) | (data[pos + 3] << 16);
                pos += 4;
                if (clen < 0 || pos + clen > data.Length) return;
                byte[] raw;
                if (type == 0)
                {
                    if (clen < 4) return;
                    raw = SnappyDecompress(data, pos + 4, clen - 4);
                    if (raw == null) return;
                }
                else if (type == 1)
                {
                    if (clen < 4) return;
                    raw = new byte[clen - 4];
                    Buffer.BlockCopy(data, pos + 4, raw, 0, raw.Length);
                }
                else if (type == 0xFF || type >= 0x80)
                {
                    pos += clen;
                    continue;
                }
                else
                {
                    return;
                }
                pos += clen;
                if (raw.Length >= 8 && raw[4] == 0 && raw[5] == 0 && raw[6] == 0xF1 && raw[7] == 0xFF && (raw[2] | (raw[3] << 8)) != 0)
                {
                    raw[2] = 0;
                    raw[3] = 0;
                    changed = true;
                }
                chunks.Add(raw);
            }
            if (!changed) return;
            using (MemoryStream ms = new MemoryStream(data.Length + 4096))
            {
                ms.Write(magic, 0, magic.Length);
                foreach (byte[] raw in chunks)
                {
                    byte[] compressed = SnappyCompressLiteral(raw);
                    int payloadLen = 4 + compressed.Length;
                    if (payloadLen > 0xFFFFFF) throw new IOException("Snappy chunk too large");
                    ms.WriteByte(0);
                    ms.WriteByte((byte)(payloadLen & 0xFF));
                    ms.WriteByte((byte)((payloadLen >> 8) & 0xFF));
                    ms.WriteByte((byte)((payloadLen >> 16) & 0xFF));
                    uint crc = FirefoxMaskedCrc(raw, 0, raw.Length);
                    ms.WriteByte((byte)(crc & 0xFF));
                    ms.WriteByte((byte)((crc >> 8) & 0xFF));
                    ms.WriteByte((byte)((crc >> 16) & 0xFF));
                    ms.WriteByte((byte)((crc >> 24) & 0xFF));
                    ms.Write(compressed, 0, compressed.Length);
                }
                string tmp = path + ".vf-tmp";
                File.WriteAllBytes(tmp, ms.ToArray());
                try { File.Replace(tmp, path, null); }
                catch
                {
                    File.Delete(path);
                    File.Move(tmp, path);
                }
            }
        }

        private static void RemoveIncompatibleCaches(string storageDir)
        {
            foreach (string repo in new string[] { "default", "permanent", "temporary" })
            {
                string repoDir = Path.Combine(storageDir, repo);
                if (!Directory.Exists(repoDir)) continue;
                foreach (string originDir in Directory.GetDirectories(repoDir))
                {
                    string cache = Path.Combine(originDir, "cache");
                    if (Directory.Exists(cache)) try { Directory.Delete(cache, true); } catch { }
                }
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct VeilfinchPropertyKey
    {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct VeilfinchPropVariant
    {
        public ushort vt;
        public ushort r1;
        public ushort r2;
        public ushort r3;
        public IntPtr p;
        public IntPtr p2;
    }

    [ComImport]
    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IVeilfinchPropertyStore
    {
        [PreserveSig] int GetCount(out uint cProps);
        [PreserveSig] int GetAt(uint iProp, out VeilfinchPropertyKey pkey);
        [PreserveSig] int GetValue(ref VeilfinchPropertyKey key, out VeilfinchPropVariant pv);
        [PreserveSig] int SetValue(ref VeilfinchPropertyKey key, ref VeilfinchPropVariant pv);
        [PreserveSig] int Commit();
    }

    internal static class VeilfinchShortcutIdentity
    {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SHGetPropertyStoreFromParsingName(
            string pszPath, IntPtr pbc, uint flags, ref Guid riid,
            [MarshalAs(UnmanagedType.Interface)] out IVeilfinchPropertyStore ppv);

        private static void SetString(IVeilfinchPropertyStore store, uint pid, string value)
        {
            IntPtr text = Marshal.StringToCoTaskMemUni(value);
            try
            {
                VeilfinchPropertyKey key = new VeilfinchPropertyKey();
                key.fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
                key.pid = pid;
                VeilfinchPropVariant pv = new VeilfinchPropVariant();
                pv.vt = 31; // VT_LPWSTR
                pv.p = text;
                store.SetValue(ref key, ref pv);
            }
            finally { Marshal.FreeCoTaskMem(text); }
        }

        public static void SetAppUserModelId(string lnkPath, string appId, string exePath, string iconPath)
        {
            try
            {
                Guid iid = typeof(IVeilfinchPropertyStore).GUID;
                IVeilfinchPropertyStore store;
                int hr = SHGetPropertyStoreFromParsingName(lnkPath, IntPtr.Zero, 2, ref iid, out store);
                if (hr != 0 || store == null) return;
                try
                {
                    SetString(store, 5, appId);
                    // 0.4.15: also set the relaunch data so the taskbar group and its
                    // tooltip name/icon are Veilfinch, not the Firefox engine defaults.
                    if (!string.IsNullOrEmpty(exePath))
                    {
                        SetString(store, 2, "\"" + exePath + "\"");
                        SetString(store, 4, "Veilfinch");
                    }
                    if (!string.IsNullOrEmpty(iconPath)) SetString(store, 3, iconPath + ",0");
                    store.Commit();
                }
                finally
                {
                    try { Marshal.ReleaseComObject(store); } catch { }
                }
            }
            catch { }
        }
    }

    // 0.4.16: keeps the Veilfinch identity on every engine window while the launcher
    // runs. It is a safety net for the in-window veilfinch-brand.js helper and also
    // covers processes that inherited an old engine AppUserModelID during an update.
    internal static class VeilfinchWindowBranding
    {
        public const string AppId = "Veilfinch.Browser";
        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SHGetPropertyStoreForWindow(
            IntPtr hwnd, ref Guid riid,
            [MarshalAs(UnmanagedType.Interface)] out IVeilfinchPropertyStore ppv);
        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SendMessageTimeout(
            IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam,
            uint flags, uint timeout, out IntPtr result);
        [DllImport("ole32.dll")]
        private static extern int PropVariantClear(ref VeilfinchPropVariant pv);

        private const uint WM_GETICON = 0x007F;
        private const uint WM_SETICON = 0x0080;
        private const uint SMTO_ABORTIFHUNG = 0x0002;
        private static readonly Guid PkeyFmtId = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
        private static readonly object IconLock = new object();
        private static Icon bigIcon;
        private static Icon smallIcon;
        private static IntPtr bigHandle;
        private static IntPtr smallHandle;
        private static bool iconsTried;

        public static void SetProcessIdentity()
        {
            try { SetCurrentProcessExplicitAppUserModelID(AppId); } catch { }
        }

        public static void Start(string appDir, string engineDir)
        {
            try
            {
                string launcherExe = Path.Combine(Path.GetFullPath(appDir).TrimEnd('\\'), "Veilfinch.exe");
                string iconPath = Path.Combine(engineDir, "veilfinch.ico");
                string engineRoot = Path.GetFullPath(engineDir).TrimEnd('\\').ToLowerInvariant() + "\\";
                Thread thread = new Thread(delegate() { Watch(launcherExe, iconPath, engineRoot); });
                thread.IsBackground = true;
                thread.Name = "VeilfinchWindowBranding";
                thread.Start();
            }
            catch { }
        }

        private static void Watch(string launcherExe, string iconPath, string engineRoot)
        {
            DateTime start = DateTime.UtcNow;
            int idle = 0;
            while (true)
            {
                bool found = false;
                try { found = ApplyAll(launcherExe, iconPath, engineRoot); } catch { }
                if (found) idle = 0;
                else
                {
                    idle++;
                    if (idle > 8 && !IsEngineAlive(engineRoot)) return;
                }
                bool early = (DateTime.UtcNow - start).TotalSeconds < 20;
                try { Thread.Sleep(early ? 100 : 750); } catch { return; }
            }
        }

        private static bool ApplyAll(string launcherExe, string iconPath, string engineRoot)
        {
            bool found = false;
            EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                try
                {
                    uint pid;
                    GetWindowThreadProcessId(hWnd, out pid);
                    if (pid == 0) return true;
                    StringBuilder cls = new StringBuilder(64);
                    GetClassName(hWnd, cls, cls.Capacity);
                    if (cls.ToString() != "MozillaWindowClass") return true;
                    string path = GetProcessPath(pid);
                    if (string.IsNullOrEmpty(path) || !path.ToLowerInvariant().StartsWith(engineRoot, StringComparison.Ordinal)) return true;
                    found = true;
                    BrandWindow(hWnd, launcherExe, iconPath);
                }
                catch { }
                return true;
            }, IntPtr.Zero);
            return found;
        }

        private static string GetProcessPath(uint pid)
        {
            try
            {
                using (Process p = Process.GetProcessById((int)pid))
                {
                    return p.MainModule.FileName;
                }
            }
            catch { return null; }
        }

        private static bool IsEngineAlive(string engineRoot)
        {
            foreach (string procName in new string[] { "veilfinch-engine", "firefox" })
            {
                try
                {
                    foreach (Process p in Process.GetProcessesByName(procName))
                    {
                        try
                        {
                            if (p.MainModule.FileName.ToLowerInvariant().StartsWith(engineRoot, StringComparison.Ordinal)) return true;
                        }
                        catch { }
                        finally { try { p.Dispose(); } catch { } }
                    }
                }
                catch { }
            }
            return false;
        }

        private static void BrandWindow(IntPtr hWnd, string launcherExe, string iconPath)
        {
            try
            {
                string command = "\"" + launcherExe + "\"";
                string iconRes = iconPath + ",0";
                Guid iid = typeof(IVeilfinchPropertyStore).GUID;
                IVeilfinchPropertyStore store;
                if (SHGetPropertyStoreForWindow(hWnd, ref iid, out store) == 0 && store != null)
                {
                    try
                    {
                        bool need = GetString(store, 5) != AppId
                            || GetString(store, 2) != command
                            || GetString(store, 4) != "Veilfinch"
                            || GetString(store, 3) != iconRes;
                        if (need)
                        {
                            SetString(store, 5, AppId);
                            SetString(store, 2, command);
                            SetString(store, 4, "Veilfinch");
                            SetString(store, 3, iconRes);
                            store.Commit();
                        }
                    }
                    finally { try { Marshal.ReleaseComObject(store); } catch { } }
                }
            }
            catch { }
            try
            {
                EnsureIcons(iconPath);
                if (bigHandle != IntPtr.Zero && IconMessage(hWnd, WM_GETICON, 1) != bigHandle)
                    IconMessage(hWnd, WM_SETICON, 1, bigHandle);
                if (smallHandle != IntPtr.Zero && IconMessage(hWnd, WM_GETICON, 0) != smallHandle)
                    IconMessage(hWnd, WM_SETICON, 0, smallHandle);
            }
            catch { }
        }

        private static IntPtr IconMessage(IntPtr hWnd, uint msg, int which)
        {
            return IconMessage(hWnd, msg, which, IntPtr.Zero);
        }

        private static IntPtr IconMessage(IntPtr hWnd, uint msg, int which, IntPtr icon)
        {
            IntPtr result = IntPtr.Zero;
            IntPtr lParam = msg == WM_SETICON ? icon : IntPtr.Zero;
            SendMessageTimeout(hWnd, msg, new IntPtr(which), lParam, SMTO_ABORTIFHUNG, 250, out result);
            return result;
        }

        private static void EnsureIcons(string iconPath)
        {
            lock (IconLock)
            {
                if (iconsTried) return;
                iconsTried = true;
                try
                {
                    if (!File.Exists(iconPath)) return;
                    bigIcon = new Icon(iconPath, 64, 64);
                    smallIcon = new Icon(iconPath, 32, 32);
                    bigHandle = bigIcon.Handle;
                    smallHandle = smallIcon.Handle;
                }
                catch { }
            }
        }

        private static string GetString(IVeilfinchPropertyStore store, uint pid)
        {
            try
            {
                VeilfinchPropertyKey key = new VeilfinchPropertyKey();
                key.fmtid = PkeyFmtId;
                key.pid = pid;
                VeilfinchPropVariant pv;
                if (store.GetValue(ref key, out pv) != 0) return null;
                try
                {
                    if (pv.vt == 31) return Marshal.PtrToStringUni(pv.p);
                    return null;
                }
                finally
                {
                    try { PropVariantClear(ref pv); } catch { }
                }
            }
            catch { return null; }
        }

        private static void SetString(IVeilfinchPropertyStore store, uint pid, string value)
        {
            IntPtr text = Marshal.StringToCoTaskMemUni(value);
            try
            {
                VeilfinchPropertyKey key = new VeilfinchPropertyKey();
                key.fmtid = PkeyFmtId;
                key.pid = pid;
                VeilfinchPropVariant pv = new VeilfinchPropVariant();
                pv.vt = 31;
                pv.p = text;
                store.SetValue(ref key, ref pv);
            }
            finally { Marshal.FreeCoTaskMem(text); }
        }
    }

}
