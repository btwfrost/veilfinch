using System.Text.RegularExpressions;

namespace Veilfinch.Browser;

internal sealed record ResolveResult(string Url, bool IsSearch, IReadOnlyList<string> RemovedParams, bool UpgradedToHttps);

/// <summary>
/// Turns whatever the user types in the address bar into a safe destination:
/// plain words become a DuckDuckGo search, host names get HTTPS first, and
/// tracking parameters are stripped before the request leaves the app.
/// </summary>
internal static class AddressResolver
{
    private const string SearchTemplate = "https://duckduckgo.com/?q={0}&ia=web";

    private static readonly HashSet<string> ExactTrackingParams = new(StringComparer.OrdinalIgnoreCase)
    {
        "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid",
        "mc_cid", "mc_eid", "igshid", "twclid", "ttclid", "yclid", "li_fat_id",
        "_hsenc", "_hsmi", "mkt_tok", "vero_id", "oly_enc_id", "oly_anon_id",
        "srsltid", "sc_cid", "sc_src", "sc_medium", "sc_campaign",
    };

    private static readonly string[] TrackingPrefixes = { "utm_", "pk_", "mtm_", "hsa_" };

    private static readonly Regex HostLike = new(
        @"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?([/?#].*)?$",
        RegexOptions.IgnoreCase | RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly Regex LocalhostLike = new(
        @"^localhost(:[0-9]{1,5})?([/?#].*)?$",
        RegexOptions.IgnoreCase | RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static readonly Regex SchemeLike = new(
        @"^[a-z][a-z0-9+.-]*://",
        RegexOptions.IgnoreCase | RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static string SearchUrl(string query) =>
        string.Format(SearchTemplate, Uri.EscapeDataString(query.Trim()));

    public static bool IsTrackingParam(string key)
    {
        var k = key.Trim();
        if (k.Length == 0) return false;
        if (ExactTrackingParams.Contains(k)) return true;
        foreach (var prefix in TrackingPrefixes)
        {
            if (k.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    /// <summary>
    /// Removes known tracking tags from an http(s) URL. Returns the input
    /// unchanged when nothing was removed.
    /// </summary>
    public static string CleanUrl(string rawUrl, out List<string> removed)
    {
        removed = new List<string>();
        if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri)) return rawUrl;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return rawUrl;

        var query = uri.Query;
        if (query.Length <= 1) return rawUrl;

        var parts = query[1..].Split('&', StringSplitOptions.RemoveEmptyEntries);
        var kept = new List<string>(parts.Length);
        foreach (var part in parts)
        {
            var eq = part.IndexOf('=');
            var rawKey = eq >= 0 ? part[..eq] : part;
            string key;
            try
            {
                key = Uri.UnescapeDataString(rawKey.Replace('+', ' '));
            }
            catch
            {
                key = rawKey;
            }

            if (IsTrackingParam(key))
            {
                var name = key.Trim();
                if (!removed.Any(r => string.Equals(r, name, StringComparison.OrdinalIgnoreCase))) removed.Add(name);
            }
            else
            {
                kept.Add(part);
            }
        }

        if (removed.Count == 0) return rawUrl;

        var builder = new UriBuilder(uri) { Query = kept.Count > 0 ? string.Join("&", kept) : string.Empty };
        return builder.Uri.AbsoluteUri;
    }

    public static ResolveResult Resolve(string? rawInput)
    {
        var raw = (rawInput ?? string.Empty).Trim();
        if (raw.Length == 0) return new ResolveResult("", false, Array.Empty<string>(), false);
        if (raw.StartsWith("veilfinch://", StringComparison.OrdinalIgnoreCase))
            return new ResolveResult("", false, Array.Empty<string>(), false);

        var hasScheme = SchemeLike.IsMatch(raw);
        var looksLikeHost = !raw.Any(char.IsWhiteSpace) && (HostLike.IsMatch(raw) || LocalhostLike.IsMatch(raw));
        if (!hasScheme && !looksLikeHost)
            return new ResolveResult(SearchUrl(raw), true, Array.Empty<string>(), false);

        var upgraded = false;
        if (hasScheme && raw.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
        {
            var rest = raw[7..];
            var hostPart = rest.Split('/', '?', '#')[0];
            if (!IsLocalHostName(hostPart))
            {
                raw = "https://" + rest;
                upgraded = true;
            }
        }

        string candidate;
        if (hasScheme)
        {
            candidate = raw;
        }
        else if (LocalhostLike.IsMatch(raw))
        {
            candidate = "http://" + raw;
        }
        else
        {
            candidate = "https://" + raw;
            upgraded = true;
        }

        if (!Uri.TryCreate(candidate, UriKind.Absolute, out var uri))
            return new ResolveResult(SearchUrl(raw), true, Array.Empty<string>(), false);

        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            return new ResolveResult(SearchUrl(raw), true, Array.Empty<string>(), false);

        // A single word such as "windows" or "news" is a search, not a host.
        var host = uri.Host;
        if (!host.Contains('.') && !host.Equals("localhost", StringComparison.OrdinalIgnoreCase) && !host.Contains(':'))
            return new ResolveResult(SearchUrl(raw), true, Array.Empty<string>(), false);

        var cleaned = CleanUrl(uri.AbsoluteUri, out var removed);
        return new ResolveResult(cleaned, false, removed, upgraded);
    }

    private static bool IsLocalHostName(string hostOrHostPort)
    {
        if (string.IsNullOrWhiteSpace(hostOrHostPort)) return true;
        var host = hostOrHostPort;
        var colon = host.LastIndexOf(':');
        if (colon > 0 && !host.EndsWith("]") && int.TryParse(host[(colon + 1)..], out _)) host = host[..colon];
        host = host.Trim('[', ']').ToLowerInvariant();
        if (host == "localhost" || host == "::1" || host.StartsWith("127.")) return true;
        if (host.StartsWith("10.") || host.StartsWith("192.168.")) return true;
        if (host.StartsWith("172."))
        {
            var parts = host.Split('.');
            if (parts.Length >= 2 && int.TryParse(parts[1], out var second) && second >= 16 && second <= 31) return true;
        }
        return false;
    }
}
