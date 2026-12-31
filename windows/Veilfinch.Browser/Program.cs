namespace Veilfinch.Browser;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        var smoke = args.Any(a => string.Equals(a, "--smoke-test", StringComparison.OrdinalIgnoreCase));
        string? logPath = null;
        var logIndex = Array.FindIndex(args, a => string.Equals(a, "--smoke-log", StringComparison.OrdinalIgnoreCase));
        if (logIndex >= 0 && logIndex + 1 < args.Length) logPath = args[logIndex + 1];
        if (smoke && string.IsNullOrEmpty(logPath))
            logPath = Path.Combine(Path.GetTempPath(), "veilfinch-smoke.log");

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);

        if (!smoke)
        {
            // Clear session folders left by an earlier crash or forced shutdown.
            SessionCleanup.SweepStale(Path.Combine(Path.GetTempPath(), "Veilfinch"), TimeSpan.FromHours(6));
        }

        // Must be set before any window is created on this thread.
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        MainForm? form = null;
        Application.ThreadException += (_, e) =>
        {
            if (form != null)
            {
                form.SmokeLog("Unhandled UI exception", false, e.Exception.GetType().Name + ": " + e.Exception.Message);
                form.SmokePassed = false;
                try { form.Close(); } catch { }
            }
            else if (smoke && !string.IsNullOrEmpty(logPath))
            {
                try { File.AppendAllText(logPath, "FATAL  " + e.Exception + Environment.NewLine); } catch { }
            }
        };

        try
        {
            form = new MainForm(smoke, logPath);
        }
        catch (Exception ex)
        {
            if (smoke && !string.IsNullOrEmpty(logPath))
            {
                try { File.AppendAllText(logPath, "FATAL  MainForm constructor failed: " + ex + Environment.NewLine); } catch { }
            }
            return 2;
        }

        using var ownedForm = form;
        Application.Run(form);

        // The form is closed; remove the temporary WebView2 profile folder.
        var removed = SessionCleanup.TryDelete(form.SessionDir);

        if (smoke)
        {
            var ok = form.SmokePassed && removed;
            var lines = new List<string>(form.SmokeLines)
            {
                $"{(removed ? "PASS" : "FAIL")}  Temporary profile folder removed after exit — {form.SessionDir}",
                ok ? "SMOKE TEST PASSED" : "SMOKE TEST FAILED",
            };
            try
            {
                if (!string.IsNullOrEmpty(logPath))
                {
                    // Keep the incremental trace and append the closing lines.
                    File.AppendAllLines(logPath, lines.Skip(form.SmokeLines.Count));
                }
            }
            catch
            {
                // Nothing else we can do in a windowless process.
            }
            return ok ? 0 : 1;
        }

        return 0;
    }
}
