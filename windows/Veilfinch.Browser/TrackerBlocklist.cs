namespace Veilfinch.Browser;

/// <summary>
/// Curated host list of well-known advertising, analytics, social-widget and
/// session-replay endpoints. A host matches its exact name and any subdomain.
/// Top-level page loads are never blocked by the shield (see MainForm); only
/// subresources such as scripts, pixels, beacons and iframes.
/// </summary>
internal static class TrackerBlocklist
{
    private static readonly Dictionary<string, TrackerRule> Rules = Build();

    public static int Count => Rules.Count;

    public static bool TryMatch(string? host, out TrackerRule rule)
    {
        rule = null!;
        if (string.IsNullOrWhiteSpace(host)) return false;
        var current = host.Trim().TrimEnd('.').ToLowerInvariant();
        while (true)
        {
            if (Rules.TryGetValue(current, out var found))
            {
                rule = found;
                return true;
            }
            var dot = current.IndexOf('.');
            if (dot < 0) return false;
            current = current[(dot + 1)..];
        }
    }

    private static Dictionary<string, TrackerRule> Build()
    {
        // (host, display name, category)
        var list = new (string Host, string Name, string Category)[]
        {
            // ----- Advertising -----
            ("doubleclick.net", "Google DoubleClick", "Advertising"),
            ("googlesyndication.com", "Google AdSense", "Advertising"),
            ("googleadservices.com", "Google Ads", "Advertising"),
            ("adservice.google.com", "Google Ads", "Advertising"),
            ("2mdn.net", "Google Marketing Platform", "Advertising"),
            ("amazon-adsystem.com", "Amazon Ads", "Advertising"),
            ("fls-na.amazon.com", "Amazon Ads", "Advertising"),
            ("adnxs.com", "Xandr (AppNexus)", "Advertising"),
            ("rubiconproject.com", "Magnite", "Advertising"),
            ("pubmatic.com", "PubMatic", "Advertising"),
            ("casalemedia.com", "Index Exchange", "Advertising"),
            ("indexww.com", "Index Exchange", "Advertising"),
            ("openx.net", "OpenX", "Advertising"),
            ("criteo.com", "Criteo", "Advertising"),
            ("criteo.net", "Criteo", "Advertising"),
            ("taboola.com", "Taboola", "Advertising"),
            ("outbrain.com", "Outbrain", "Advertising"),
            ("adsrvr.org", "The Trade Desk", "Advertising"),
            ("bidswitch.net", "BidSwitch", "Advertising"),
            ("adform.net", "Adform", "Advertising"),
            ("smartadserver.com", "Equativ", "Advertising"),
            ("teads.tv", "Teads", "Advertising"),
            ("sharethrough.com", "Sharethrough", "Advertising"),
            ("media.net", "Media.net", "Advertising"),
            ("revcontent.com", "RevContent", "Advertising"),
            ("mgid.com", "MGID", "Advertising"),
            ("gumgum.com", "GumGum", "Advertising"),
            ("sovrn.com", "Sovrn", "Advertising"),
            ("lijit.com", "Sovrn Commerce", "Advertising"),
            ("adroll.com", "AdRoll", "Advertising"),
            ("nextroll.com", "NextRoll", "Advertising"),
            ("yieldmo.com", "Yieldmo", "Advertising"),
            ("ads-twitter.com", "X Ads", "Advertising"),
            ("ct.pinterest.com", "Pinterest Ads", "Advertising"),
            ("ads.linkedin.com", "LinkedIn Ads", "Advertising"),
            ("px.ads.linkedin.com", "LinkedIn Ads", "Advertising"),
            ("snap.licdn.com", "LinkedIn Ads", "Advertising"),
            ("alb.reddit.com", "Reddit Ads", "Advertising"),
            ("analytics.tiktok.com", "TikTok Ads", "Advertising"),
            ("business-api.tiktok.com", "TikTok Ads", "Advertising"),
            ("bat.bing.com", "Microsoft Advertising", "Advertising"),
            ("an.yandex.ru", "Yandex Ads", "Advertising"),

            // ----- Analytics -----
            ("google-analytics.com", "Google Analytics", "Analytics"),
            ("analytics.google.com", "Google Analytics", "Analytics"),
            ("googletagmanager.com", "Google Tag Manager", "Analytics"),
            ("googletagservices.com", "Google Publisher Tags", "Analytics"),
            ("segment.io", "Twilio Segment", "Analytics"),
            ("segment.com", "Twilio Segment", "Analytics"),
            ("mixpanel.com", "Mixpanel", "Analytics"),
            ("amplitude.com", "Amplitude", "Analytics"),
            ("heap.io", "Heap", "Analytics"),
            ("heapanalytics.com", "Heap", "Analytics"),
            ("clarity.ms", "Microsoft Clarity", "Analytics"),
            ("quantserve.com", "Quantcast", "Analytics"),
            ("quantcount.com", "Quantcast", "Analytics"),
            ("scorecardresearch.com", "Comscore", "Analytics"),
            ("imrworldwide.com", "Nielsen", "Analytics"),
            ("chartbeat.com", "Chartbeat", "Analytics"),
            ("chartbeat.net", "Chartbeat", "Analytics"),
            ("parsely.com", "Parse.ly", "Analytics"),
            ("newrelic.com", "New Relic", "Analytics"),
            ("nr-data.net", "New Relic", "Analytics"),
            ("datadoghq-browser-agent.com", "Datadog RUM", "Analytics"),
            ("hubspot.com", "HubSpot", "Analytics"),
            ("hs-analytics.net", "HubSpot", "Analytics"),
            ("hs-scripts.com", "HubSpot", "Analytics"),
            ("hsforms.net", "HubSpot Forms", "Analytics"),
            ("marketo.com", "Adobe Marketo", "Analytics"),
            ("munchkin.marketo.net", "Adobe Marketo", "Analytics"),
            ("mktoresp.com", "Adobe Marketo", "Analytics"),
            ("pardot.com", "Salesforce Pardot", "Analytics"),
            ("statcounter.com", "Statcounter", "Analytics"),
            ("clicky.com", "Clicky", "Analytics"),
            ("getclicky.com", "Clicky", "Analytics"),
            ("mc.yandex.ru", "Yandex Metrica", "Analytics"),
            ("analytics.twitter.com", "X Analytics", "Analytics"),

            // ----- Social widgets and pixels -----
            ("connect.facebook.net", "Meta Pixel", "Social"),
            ("platform.twitter.com", "X Widgets", "Social"),
            ("platform.linkedin.com", "LinkedIn Widgets", "Social"),
            ("widgets.pinterest.com", "Pinterest Widget", "Social"),
            ("addthis.com", "AddThis", "Social"),
            ("sharethis.com", "ShareThis", "Social"),

            // ----- Session replay -----
            ("hotjar.com", "Hotjar", "Session replay"),
            ("fullstory.com", "FullStory", "Session replay"),
            ("mouseflow.com", "Mouseflow", "Session replay"),
            ("smartlook.com", "Smartlook", "Session replay"),
            ("logrocket.com", "LogRocket", "Session replay"),
            ("lr-ingest.com", "LogRocket", "Session replay"),
        };

        return list
            .GroupBy(r => r.Host, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g => new TrackerRule(g.Key, g.First().Name, g.First().Category),
                StringComparer.OrdinalIgnoreCase);
    }
}
