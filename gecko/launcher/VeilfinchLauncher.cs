using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Veilfinch")]
[assembly: AssemblyDescription("Veilfinch - private browser and launcher (Firefox engine prototype)")]
[assembly: AssemblyProduct("Veilfinch")]
[assembly: AssemblyCompany("Veilfinch prototype")]
[assembly: AssemblyFileVersion("0.3.2.0")]
[assembly: AssemblyVersion("0.3.2.0")]
[assembly: AssemblyInformationalVersion("0.3.2 Firefox-engine prototype")]

namespace Veilfinch
{
    internal static class Program
    {
        internal const string AppVersion = "0.3.2";
        private const string DefaultUpdateUrl = "https://veilfinch.com/updates/stable.json";

        [STAThread]
        private static int Main(string[] args)
        {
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
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string engineDir = Path.Combine(appDir, "engine");
            string engineExe = Path.Combine(engineDir, "veilfinch-engine.exe");

            // A previous self-update renamed the old launcher to Veilfinch.exe.old.
            try
            {
                string oldLauncher = Path.Combine(appDir, "Veilfinch.exe.old");
                if (File.Exists(oldLauncher)) File.Delete(oldLauncher);
            }
            catch { }

            // Update helper modes (used by the in-app updater and by the tests).
            if (HasFlag(args, "--check-update")) return RunCheckUpdate(appDir);
            if (HasFlag(args, "--apply-update")) return RunApplyUpdate(appDir);
            if (HasFlag(args, "--download-update")) return RunDownloadUpdate(appDir);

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

            // --prepare-only does the first-run setup (policies, hidden priming, theme,
            // user.js) and then returns without opening the browser. Used by verify-gecko.mjs.
            bool prepareOnly = HasFlag(args, "--prepare-only");

            // A downloaded update is applied here, before the browser starts.
            string appliedVersion;
            ApplyPendingUpdateIfAny(appDir, out appliedVersion);

            string profileDir = ResolveProfileDir(appDir);
            Directory.CreateDirectory(profileDir);
            WritePolicies(engineDir);

            // On the very first start, let the engine prepare the profile and install the
            // bundled add-ons hidden (headless), so the first visible window already has
            // the Veilfinch start page and no LibreWolf first-run tabs.
            PrimeProfileIfNeeded(engineExe, engineDir, profileDir);

            SyncBrandingFiles(engineDir, profileDir);
            WriteUserJs(profileDir, engineDir);
            if (prepareOnly) return 0;

            StringBuilder argLine = new StringBuilder();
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
            return RunUpdateSession(engine, appDir, engineExe, engineDir, argLine.ToString());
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

        private static void CloseEngine(Process engine)
        {
            try
            {
                if (engine == null || engine.HasExited) return;
                engine.CloseMainWindow();
                if (!engine.WaitForExit(20000))
                {
                    try { engine.Kill(); } catch { }
                }
            }
            catch
            {
                // Best effort: if the browser cannot be closed, the update stays pending.
            }
        }

        /* ------------------------------------------------------------------ */
        /* Restart-to-update session                                           */
        /* ------------------------------------------------------------------ */

        private static int RunUpdateSession(Process engine, string appDir, string engineExe, string engineDir, string engineArgs)
        {
            string checkEnv = Environment.GetEnvironmentVariable("VEILFINCH_NO_UPDATE_CHECK");
            if (checkEnv != "1" && ReadPendingNewerVersion(appDir) == null)
            {
                // The download runs in its own process, so it can finish even when the
                // browser closes before a large update zip is complete. The next start
                // applies it before the browser opens.
                StartDownloadHelper(appDir);
            }

            while (!engine.HasExited)
            {
                string pendingVersion = ReadPendingNewerVersion(appDir);
                if (pendingVersion != null)
                {
                    return RunTray(engine, appDir, engineExe, engineDir, engineArgs, pendingVersion);
                }
                try { engine.WaitForExit(400); } catch { Thread.Sleep(400); }
            }

            // Browser already closed: apply an update that finished in time. If the helper
            // is still downloading, it keeps going and the next start applies the update.
            string appliedVersion;
            ApplyPendingUpdateIfAny(appDir, out appliedVersion);
            return 0;
        }

        /** Version of an update that is fully downloaded (pending.txt + pending.zip) and newer. */
        private static string ReadPendingNewerVersion(string appDir)
        {
            string version = ReadPendingVersion(appDir);
            if (string.IsNullOrEmpty(version)) return null;
            if (!File.Exists(Path.Combine(appDir, "updates", "pending.zip"))) return null;
            return CompareVersions(version, AppVersion) > 0 ? version : null;
        }

        private static void StartDownloadHelper(string appDir)
        {
            try
            {
                string exe = GetRunningExePath();
                if (string.IsNullOrEmpty(exe)) exe = Application.ExecutablePath;
                ProcessStartInfo start = new ProcessStartInfo();
                start.FileName = exe;
                start.Arguments = "--download-update";
                start.WorkingDirectory = appDir;
                start.UseShellExecute = false;
                start.CreateNoWindow = true;
                Process.Start(start);
            }
            catch
            {
                // The update check is best effort; the browser still starts.
            }
        }

        // Background helper mode: checks the feed and downloads a newer update on its own,
        // so a slow download is not cut off when the browser closes. Only one helper runs
        // at a time (named mutex). The result is written to updates\status.txt.
        private static int RunDownloadUpdate(string appDir)
        {
            Mutex mutex = null;
            bool owned = false;
            try
            {
                mutex = new Mutex(true, "Local\\VeilfinchUpdater", out owned);
            }
            catch
            {
                // Abandoned or unavailable mutex: run without it rather than skip the update.
                owned = true;
            }
            if (!owned) return 0;
            try
            {
                if (ReadPendingNewerVersion(appDir) != null) return 0;
                string status = CheckForUpdate(appDir);
                try
                {
                    string updatesDir = Path.Combine(appDir, "updates");
                    Directory.CreateDirectory(updatesDir);
                    File.WriteAllText(Path.Combine(updatesDir, "status.txt"), status, new UTF8Encoding(false));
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
                // Older builds shipped the engine as librewolf.exe; the launcher now starts
                // veilfinch-engine.exe, so the old file is unused.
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

        // Removes "LibreWolf.lnk" / "LibreWolf Private Browsing.lnk" shortcuts that start this
        // app (old installed copy or an old build folder in %TEMP%), plus a test leftover
        // "Veilfinch Private Browsing.lnk" that points into %TEMP%. Candidates are the
        // Desktop, the Start menu, and the taskbar / Start pins ("User Pinned"). Shortcuts
        // of a separate LibreWolf or Firefox install are never touched.
        // VEILFINCH_SHORTCUT_ROOT points the scan at a test folder (with Desktop, Programs
        // and TaskBar subfolders) so verify-gecko.mjs can test it without touching real pins.
        private static void CleanupOldShortcuts(string appDir)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            List<string> candidates = new List<string>();
            string testRoot = Environment.GetEnvironmentVariable("VEILFINCH_SHORTCUT_ROOT");
            if (!string.IsNullOrEmpty(testRoot))
            {
                foreach (string sub in new string[] { "Desktop", "Programs", "TaskBar" })
                {
                    string dir = Path.Combine(testRoot, sub);
                    if (Directory.Exists(dir)) candidates.AddRange(Directory.GetFiles(dir, "*.lnk"));
                }
            }
            else
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                string[] dirs = new string[] {
                    Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    Path.Combine(appData, @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"),
                    Path.Combine(appData, @"Microsoft\Internet Explorer\Quick Launch\User Pinned\StartMenu")
                };
                foreach (string dir in dirs)
                {
                    if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) continue;
                    try { candidates.AddRange(Directory.GetFiles(dir, "*.lnk")); } catch { }
                }
                // Pins made by an installer ("ImplicitAppShortcuts") sit in hashed subfolders.
                string implicitDir = Path.Combine(appData, @"Microsoft\Internet Explorer\Quick Launch\User Pinned\ImplicitAppShortcuts");
                if (Directory.Exists(implicitDir))
                {
                    try { candidates.AddRange(Directory.GetFiles(implicitDir, "*.lnk", SearchOption.AllDirectories)); } catch { }
                }
            }
            string appLower = Path.GetFullPath(appDir).TrimEnd('\\').ToLowerInvariant() + "\\";
            string tempLower = Path.GetTempPath().TrimEnd('\\').ToLowerInvariant() + "\\vf-";
            string[] oldNames = new string[] { "LibreWolf.lnk", "LibreWolf Private Browsing.lnk" };
            foreach (string lnk in candidates)
            {
                string name = Path.GetFileName(lnk);
                bool isOldName = false;
                foreach (string oldName in oldNames)
                {
                    if (string.Equals(name, oldName, StringComparison.OrdinalIgnoreCase)) { isOldName = true; break; }
                }
                bool isStalePrivate = string.Equals(name, "Veilfinch Private Browsing.lnk", StringComparison.OrdinalIgnoreCase);
                if (!isOldName && !isStalePrivate) continue;
                string target = ReadShortcutTarget(shell, lnk);
                if (string.IsNullOrEmpty(target)) continue;
                string t = target.ToLowerInvariant();
                bool ours = t.StartsWith(appLower) || t.IndexOf("\\veilfinch\\engine\\", StringComparison.Ordinal) >= 0 || t.StartsWith(tempLower);
                if (isOldName ? ours : t.StartsWith(tempLower))
                {
                    try { File.Delete(lnk); } catch { }
                }
            }
        }

        // Shows the "Restart to update" notification-area icon while the browser runs.
        private static int RunTray(Process engine, string appDir, string engineExe, string engineDir, string engineArgs, string version)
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

            bool decided = false;
            EventHandler onRestart = delegate
            {
                restart = true;
                decided = true;
                tray.Visible = false;
                Application.ExitThread();
            };
            restartItem.Click += onRestart;
            tray.DoubleClick += onRestart;
            EventHandler onLater = delegate
            {
                decided = true;
                tray.Visible = false;
                Application.ExitThread();
            };
            laterItem.Click += onLater;

            System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
            timer.Interval = 1500;
            timer.Tick += delegate
            {
                if (!engine.HasExited) return;
                if (!decided)
                {
                    // The user closed the browser while the update was ready: apply it now
                    // and do not reopen the browser.
                    restart = true;
                    decided = true;
                }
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

            bool engineWasRunning = !engine.HasExited;
            if (restart)
            {
                if (engineWasRunning) CloseEngine(engine);
                string appliedVersion;
                ApplyPendingUpdateIfAny(appDir, out appliedVersion);
                if (engineWasRunning)
                {
                    // Reopen with the new version when the update was applied, or with the
                    // existing one if nothing could be applied (failure is in updates\apply.log).
                    StartEngine(engineExe, engineDir, engineArgs);
                }
                // If the browser was already closed by the user, nothing to reopen: the next
                // start uses the updated files (or the old ones if applying failed).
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
                string updatesDir = Path.Combine(appDir, "updates");
                Directory.CreateDirectory(updatesDir);
                File.WriteAllText(Path.Combine(updatesDir, "status.txt"), status, new UTF8Encoding(false));
            }
            catch { }
            return status.StartsWith("error:") ? 2 : 0;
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
                status = ok ? "applied:" + version : "failed";
            }
            try
            {
                string updatesDir = Path.Combine(appDir, "updates");
                Directory.CreateDirectory(updatesDir);
                File.WriteAllText(Path.Combine(updatesDir, "apply-status.txt"), status, new UTF8Encoding(false));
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

        private static string HttpGetString(string url, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.UserAgent = "Veilfinch-Updater/" + AppVersion;
            req.AllowAutoRedirect = true;
            req.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            using (WebResponse resp = req.GetResponse())
            using (Stream s = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(s, Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        // Downloads url to path. With allowResume and an existing part file it asks the
        // server for the rest (HTTP Range) and appends a 206 answer, so an interrupted
        // update download continues on the next start instead of starting over.
        private static void DownloadFile(string url, string path, int timeoutMs, bool allowResume)
        {
            long existing = 0;
            if (allowResume)
            {
                try { FileInfo fi = new FileInfo(path); if (fi.Exists) existing = fi.Length; } catch { existing = 0; }
            }
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = 30000;
            req.ReadWriteTimeout = timeoutMs;
            req.UserAgent = "Veilfinch-Updater/" + AppVersion;
            req.AllowAutoRedirect = true;
            if (existing > 0) req.AddRange(existing);
            try
            {
                using (WebResponse resp = req.GetResponse())
                using (Stream s = resp.GetResponseStream())
                {
                    // Only 206 Partial Content continues the part file; any other answer
                    // (for example a server that ignores Range) starts the file again.
                    HttpWebResponse httpResp = resp as HttpWebResponse;
                    bool append = existing > 0 && httpResp != null && httpResp.StatusCode == HttpStatusCode.PartialContent;
                    using (FileStream fs = new FileStream(path, append ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        byte[] buffer = new byte[65536];
                        int read;
                        while ((read = s.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            fs.Write(buffer, 0, read);
                        }
                    }
                }
            }
            catch (WebException ex)
            {
                HttpWebResponse hr = ex.Response as HttpWebResponse;
                if (existing > 0 && hr != null && hr.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable)
                {
                    // The part file is already as large as the file on the server; the
                    // SHA-256 check in CheckForUpdate decides whether it is complete.
                    try { hr.Close(); } catch { }
                    return;
                }
                throw;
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

        // Returns "uptodate:<version>", "pending:<version>", "error:<reason>" or "disabled".
        private static string CheckForUpdate(string appDir)
        {
            string updatesDir = Path.Combine(appDir, "updates");
            try
            {
                Directory.CreateDirectory(updatesDir);
                string manifestUrl = Environment.GetEnvironmentVariable("VEILFINCH_UPDATE_URL");
                if (string.IsNullOrEmpty(manifestUrl)) manifestUrl = DefaultUpdateUrl;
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
                // https only; plain http is allowed just for loopback addresses (local tests).
                if (!(updateUri.Scheme == Uri.UriSchemeHttps || (updateUri.Scheme == Uri.UriSchemeHttp && updateUri.IsLoopback))) return "error:bad-manifest";
                if (CompareVersions(version, AppVersion) <= 0) return "uptodate:" + AppVersion;
                if (ReadPendingVersion(appDir) == version && File.Exists(Path.Combine(updatesDir, "pending.zip")))
                {
                    return "pending:" + version;
                }
                string partPath = Path.Combine(updatesDir, "pending.zip.part");
                bool hadPart = false;
                try { hadPart = File.Exists(partPath) && new FileInfo(partPath).Length > 0; } catch { hadPart = false; }
                DownloadFile(url, partPath, 240000, hadPart);
                string actual = Sha256File(partPath);
                if (!string.Equals(actual, sha, StringComparison.OrdinalIgnoreCase) && hadPart)
                {
                    // The earlier part came from an older or broken download: start over once.
                    try { File.Delete(partPath); } catch { }
                    DownloadFile(url, partPath, 240000, false);
                    actual = Sha256File(partPath);
                }
                if (!string.Equals(actual, sha, StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Delete(partPath); } catch { }
                    return "error:sha-mismatch";
                }
                File.Copy(partPath, Path.Combine(updatesDir, "pending.zip"), true);
                try { File.Delete(partPath); } catch { }
                File.WriteAllText(Path.Combine(updatesDir, "pending.txt"), version, new UTF8Encoding(false));
                return "pending:" + version;
            }
            catch (Exception ex)
            {
                return "error:" + OneLine(ex.Message);
            }
        }

        // Copies an update payload over the app folder, skipping user data (Profiles) and
        // the updates folder itself. Returns true when nothing is pending or it was applied.
        private static bool ApplyPendingUpdateIfAny(string appDir, out string version)
        {
            version = null;
            string updatesDir = Path.Combine(appDir, "updates");
            string pendingTxt = Path.Combine(updatesDir, "pending.txt");
            string pendingZip = Path.Combine(updatesDir, "pending.zip");
            if (!File.Exists(pendingTxt) || !File.Exists(pendingZip)) return false;

            string logPath = Path.Combine(updatesDir, "apply.log");
            string unpackDir = Path.Combine(updatesDir, "unpack");
            try
            {
                version = File.ReadAllText(pendingTxt, Encoding.UTF8).Trim();
                if (Directory.Exists(unpackDir)) Directory.Delete(unpackDir, true);
                ZipFile.ExtractToDirectory(pendingZip, unpackDir);
                CopyTree(unpackDir, appDir, 0);
                Directory.Delete(unpackDir, true);
                try { File.Delete(pendingZip); } catch { }
                try { File.Delete(pendingTxt); } catch { }
                File.WriteAllText(Path.Combine(updatesDir, "applied.txt"),
                    version + " " + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"), new UTF8Encoding(false));
                File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " applied " + version + Environment.NewLine);
                return true;
            }
            catch (Exception ex)
            {
                try { File.AppendAllText(logPath, DateTime.UtcNow.ToString("s") + " apply failed: " + OneLine(ex.Message) + Environment.NewLine); } catch { }
                version = null;
                return false;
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
        // The running launcher is moved to Veilfinch.exe.old, the new launcher is copied
        // into place, and the old file is deleted on the next start.
        private static void ReplaceRunningExe(string sourceFile, string destFile)
        {
            string oldFile = destFile + ".old";
            if (File.Exists(oldFile))
            {
                try { File.Delete(oldFile); } catch { }
            }
            File.Move(destFile, oldFile);
            try
            {
                File.Copy(sourceFile, destFile, true);
            }
            catch
            {
                try { if (!File.Exists(destFile)) File.Move(oldFile, destFile); } catch { }
                throw;
            }
        }

        private static void CopyTree(string fromDir, string toDir, int depth)
        {
            string runningExe = GetRunningExePath();
            foreach (string file in Directory.GetFiles(fromDir))
            {
                string name = Path.GetFileName(file);
                string dest = Path.Combine(toDir, name);
                if (runningExe != null && IsSamePath(dest, runningExe))
                {
                    ReplaceRunningExe(file, dest);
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
            json = json.Replace("__VF_CLEARURLS__", new Uri(Path.Combine(extensionDir, "clearurls.xpi")).AbsoluteUri);
            json = json.Replace("__VF_START__", new Uri(Path.Combine(extensionDir, "veilfinch-start.xpi")).AbsoluteUri);

            string policiesPath = Path.Combine(distributionDir, "policies.json");
            try
            {
                File.WriteAllText(policiesPath, json, new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                throw new IOException(
                    "Veilfinch cannot write its settings next to the engine.\n" +
                    "Run the Veilfinch installer again, or move the folder to a place you can write to, such as Documents.\n\n" +
                    ex.Message);
            }
        }

        // Runs the engine hidden (headless) on a privileged helper page that quits cleanly
        // as soon as the bundled add-ons are active. Only happens on the first start.
        private static void PrimeProfileIfNeeded(string engineExe, string engineDir, string profileDir)
        {
            // Done only when the add-ons file exists AND prefs.js has the start-page UUID.
            // If a previous primer was killed part-way, the next start primes again.
            if (File.Exists(Path.Combine(profileDir, "extensions.json")) &&
                ReadStartPageUuid(Path.Combine(profileDir, "prefs.js")) != null) return;

            try
            {
                ProcessStartInfo prime = new ProcessStartInfo();
                prime.FileName = engineExe;
                prime.Arguments = "-headless -profile \"" + profileDir.TrimEnd('\\') +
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

        // Reads the Gecko version from engine/application.ini (for example 162.0.1).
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

        // Browser name shown by websites ("Device: PC Firefox - Web Browser" on sign-in
        // pages) comes from the user agent. Keep the Firefox token for compatibility and
        // add the Veilfinch name and version, for example:
        //   Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0 Veilfinch/0.3.2
        private static string BuildUserAgent(string engineDir)
        {
            string engineVersion = ReadEngineVersion(engineDir);
            string rv = "162.0";
            if (!string.IsNullOrEmpty(engineVersion))
            {
                string[] parts = engineVersion.Split('.');
                if (parts.Length >= 2) rv = parts[0] + "." + parts[1];
            }
            return "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:" + rv + ") Gecko/20100101 Firefox/" + rv + " Veilfinch/" + AppVersion;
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
            sb.AppendLine("user_pref(\"network.cookie.lifetimePolicy\", 0);");
            sb.AppendLine("user_pref(\"general.useragent.override\", \"" + BuildUserAgent(engineDir) + "\");");
            File.WriteAllText(Path.Combine(profileDir, "user.js"), sb.ToString(), new UTF8Encoding(false));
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
}
