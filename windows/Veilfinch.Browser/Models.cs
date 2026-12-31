namespace Veilfinch.Browser;

internal sealed record TrackerRule(string Host, string Name, string Category);

internal sealed class BlockedEvent
{
    public DateTime Time { get; init; }
    public string Tracker { get; init; } = "";
    public string Category { get; init; } = "";
    public string Host { get; init; } = "";
    public string PageHost { get; init; } = "";
}

internal sealed class CleanEvent
{
    public DateTime Time { get; init; }
    public string[] Params { get; init; } = Array.Empty<string>();
    public string PageHost { get; init; } = "";
}

/// <summary>
/// In-memory record of what the shield stopped in this session. It lives only
/// in RAM: nothing is written to disk, and the lists are cleared on wipe/exit.
/// </summary>
internal sealed class SessionState
{
    private readonly object _gate = new();
    private readonly List<BlockedEvent> _blocked = new();
    private readonly List<CleanEvent> _clean = new();
    private int _permissionsDenied;

    public event Action? Changed;

    public int TotalBlocked
    {
        get { lock (_gate) return _blocked.Count; }
    }

    public int TotalCleaned
    {
        get { lock (_gate) return _clean.Sum(c => c.Params.Length); }
    }

    public int PermissionsDenied
    {
        get { lock (_gate) return _permissionsDenied; }
    }

    public void AddBlocked(TrackerRule rule, string host, string pageHost)
    {
        lock (_gate)
        {
            _blocked.Add(new BlockedEvent
            {
                Time = DateTime.Now,
                Tracker = rule.Name,
                Category = rule.Category,
                Host = host,
                PageHost = pageHost,
            });
        }
        Changed?.Invoke();
    }

    public void AddCleaned(IEnumerable<string> names, string pageHost)
    {
        var distinct = names.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if (distinct.Length == 0) return;
        lock (_gate)
        {
            _clean.Add(new CleanEvent { Time = DateTime.Now, Params = distinct, PageHost = pageHost });
        }
        Changed?.Invoke();
    }

    public void AddPermissionDenied()
    {
        lock (_gate) _permissionsDenied++;
        Changed?.Invoke();
    }

    public List<BlockedEvent> RecentBlocked(int max = 40)
    {
        lock (_gate) return _blocked.AsEnumerable().Reverse().Take(max).ToList();
    }

    public List<string> CleanedParamNames()
    {
        lock (_gate)
        {
            return _clean
                .SelectMany(c => c.Params)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(s => s, StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _blocked.Clear();
            _clean.Clear();
            _permissionsDenied = 0;
        }
        Changed?.Invoke();
    }
}
