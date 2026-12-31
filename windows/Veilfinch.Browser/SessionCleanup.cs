namespace Veilfinch.Browser;

internal static class SessionCleanup
{
    /// <summary>Deletes a temporary session folder, retrying while WebView2 child processes exit.</summary>
    public static bool TryDelete(string? dir, int attempts = 24)
    {
        if (string.IsNullOrEmpty(dir)) return true;
        for (var attempt = 0; attempt < attempts; attempt++)
        {
            try
            {
                if (Directory.Exists(dir))
                {
                    foreach (var file in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                    {
                        try { File.SetAttributes(file, FileAttributes.Normal); } catch { }
                    }
                    Directory.Delete(dir, true);
                }
                if (!Directory.Exists(dir)) return true;
            }
            catch
            {
                // Files may still be held by the WebView2 browser process; wait and retry.
            }
            if (attempt < attempts - 1) Thread.Sleep(250);
        }
        return !Directory.Exists(dir);
    }

    /// <summary>
    /// Removes session folders left behind by a crash or forced shutdown. Recent folders
    /// are never touched, so a second running Veilfinch window keeps its own session.
    /// </summary>
    public static void SweepStale(string root, TimeSpan minAge)
    {
        try
        {
            if (!Directory.Exists(root)) return;
            foreach (var dir in Directory.EnumerateDirectories(root, "session-*"))
            {
                try
                {
                    if (DateTime.UtcNow - Directory.GetCreationTimeUtc(dir) < minAge) continue;
                    TryDelete(dir, 2);
                }
                catch
                {
                    // Best-effort cleanup only.
                }
            }
        }
        catch
        {
            // Best-effort cleanup only.
        }
    }
}
