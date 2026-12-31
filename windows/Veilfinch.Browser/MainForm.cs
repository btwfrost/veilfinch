using System.Drawing.Drawing2D;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Veilfinch.Browser;

internal sealed class BrowserTab
{
    public BrowserTab(string id, Panel host, WebView2 view)
    {
        Id = id;
        Host = host;
        View = view;
    }

    public string Id { get; }
    public Panel Host { get; }
    public WebView2 View { get; }
    public TabItem Tab { get; set; } = null!;
    public int BlockedOnPage { get; set; }
    public string PageHost { get; set; } = "";
    public string MainDocumentUri { get; set; } = "";
    public string Url { get; set; } = "";
    public string Title { get; set; } = "New private tab";
    public bool IsNewTabPage { get; set; } = true;
}

internal sealed class MainForm : Form
{
    /* ---------------- Win32 helpers ---------------- */

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MINMAXINFO
    {
        public POINT ptReserved;
        public POINT ptMaxSize;
        public POINT ptMaxPosition;
        public POINT ptMinTrackSize;
        public POINT ptMaxTrackSize;
    }

    private const int WM_NCLBUTTONDOWN = 0x00A1;
    private const int WM_GETMINMAXINFO = 0x0024;
    private const int WM_NCHITTEST = 0x0084;
    private const int HTCAPTION = 0x0002;

    /* ---------------- State ---------------- */

    private readonly bool _smoke;
    private readonly string _smokeLog;
    private readonly SessionState _session = new();
    private readonly CoreWebView2CreationProperties _creation;
    private readonly List<BrowserTab> _tabs = new();
    private readonly ToolTip _tips = new();
    private BrowserTab? _active;
    private bool _initialized;
    private bool _closing;
    private bool _wiping;
    private TaskCompletionSource<bool>? _navTcs;

    public string SessionDir { get; }
    public List<string> SmokeLines { get; } = new();
    public bool SmokePassed { get; set; }

    /* ---------------- Controls ---------------- */

    private Panel _titleBar = null!, _toolbar = null!, _statusBar = null!, _body = null!, _contentHost = null!;
    private FlowLayoutPanel _tabsFlow = null!;
    private PictureBox _brandMark = null!;
    private IconButton _addBtn = null!, _minBtn = null!, _maxBtn = null!, _closeBtn = null!;
    private IconButton _backBtn = null!, _fwdBtn = null!, _reloadBtn = null!, _homeBtn = null!;
    private AddressBox _address = null!;
    private ShieldButton _shield = null!;
    private PillChip _privateChip = null!;
    private Label _statusLeft = null!, _statusRight = null!;
    private System.Windows.Forms.Timer _statusTimer = null!;

    private Panel _privacy = null!, _statsBox = null!;
    private IconButton _panelClose = null!;
    private Label _kicker = null!, _panelTitle = null!;
    private Label _panelTotal = null!, _panelTotalCaption = null!, _panelTotalSub = null!;
    private Label _panelCleaned = null!, _panelCleanedCaption = null!;
    private Label _panelDenied = null!, _panelDeniedCaption = null!;
    private Label _panelHistory = null!, _panelHistoryCaption = null!;
    private Label _panelCleanedList = null!, _listHead = null!, _listHeadRight = null!, _panelFootNote = null!;
    private FlowLayoutPanel _panelList = null!;
    private Button _wipeBtn = null!;

    /* ---------------- Construction ---------------- */

    public MainForm(bool smoke, string? smokeLog = null)
    {
        _smoke = smoke;
        _smokeLog = smokeLog ?? "";
        if (_smoke && _smokeLog.Length > 0)
        {
            try { File.WriteAllText(_smokeLog, ""); } catch { }
        }
        Trace("MainForm constructor");
        SessionDir = Path.Combine(Path.GetTempPath(), "Veilfinch", "session-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(SessionDir);
        _creation = new CoreWebView2CreationProperties
        {
            UserDataFolder = SessionDir,
            ProfileName = "VeilfinchPrivate",
            IsInPrivateModeEnabled = true,
        };

        Text = "Veilfinch";
        BackColor = Palette.Ink;
        ForeColor = Palette.Cream;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = smoke ? FormStartPosition.Manual : FormStartPosition.CenterScreen;
        if (smoke)
        {
            Location = new Point(-32000, -32000);
            ShowInTaskbar = false;
        }
        KeyPreview = true;
        AutoScaleMode = AutoScaleMode.None;
        DoubleBuffered = true;
        try
        {
            var ico = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            if (ico != null) Icon = ico;
        }
        catch
        {
            // The embedded executable icon is optional at runtime.
        }

        BuildUi();
        _session.Changed += OnSessionChanged;
        Resize += (_, _) => LayoutAll();
    }

    private static Image? LoadMark()
    {
        try
        {
            using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Veilfinch.Browser.mark.png");
            if (stream == null) return null;
            return Image.FromStream(stream);
        }
        catch
        {
            return null;
        }
    }

    private void BuildUi()
    {
        BuildTitleBar();
        BuildToolbar();
        BuildStatusBar();
        BuildBody();

        // Docking order: fill first, then bars (last added docks first).
        Controls.Add(_body);
        Controls.Add(_statusBar);
        Controls.Add(_toolbar);
        Controls.Add(_titleBar);
        LayoutAll();
    }

    private void BuildTitleBar()
    {
        _titleBar = new Panel { Dock = DockStyle.Top, Height = LogicalToDeviceUnits(42), BackColor = Palette.Strip };
        _brandMark = new PictureBox
        {
            Size = new Size(LogicalToDeviceUnits(20), LogicalToDeviceUnits(20)),
            SizeMode = PictureBoxSizeMode.Zoom,
            BackColor = Color.Transparent,
            Image = LoadMark(),
        };
        _tabsFlow = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.LeftToRight,
            WrapContents = false,
            AutoScroll = false,
            BackColor = Color.Transparent,
            Margin = Padding.Empty,
            Padding = new Padding(0),
        };
        _addBtn = new IconButton { Glyph = "\uE710", GlyphSize = 9.5f, Size = new Size(30, 30) };
        _addBtn.Click += (_, _) => { if (!_wiping && !_closing) _ = CreateTabAsync(null, true, true); };
        _minBtn = new IconButton { Glyph = "\uE921", GlyphSize = 8f, SquareHover = true, Size = new Size(44, 42) };
        _maxBtn = new IconButton { Glyph = "\uE922", GlyphSize = 8f, SquareHover = true, Size = new Size(44, 42) };
        _closeBtn = new IconButton { Glyph = "\uE8BB", GlyphSize = 8.5f, Danger = true, SquareHover = true, Size = new Size(44, 42) };
        _minBtn.Click += (_, _) => WindowState = FormWindowState.Minimized;
        _maxBtn.Click += (_, _) => ToggleMaximize();
        _closeBtn.Click += (_, _) => Close();

        _titleBar.Controls.AddRange(new Control[] { _brandMark, _tabsFlow, _addBtn, _minBtn, _maxBtn, _closeBtn });
        _titleBar.MouseDown += TitleMouseDown;
        _brandMark.MouseDown += TitleMouseDown;
        _tabsFlow.MouseDown += TitleMouseDown;

        _tips.SetToolTip(_addBtn, "New private tab (Ctrl+T)");
        _tips.SetToolTip(_minBtn, "Minimize");
        _tips.SetToolTip(_maxBtn, "Maximize");
        _tips.SetToolTip(_closeBtn, "Close — wipes this session");
    }

    private void BuildToolbar()
    {
        _toolbar = new Panel { Dock = DockStyle.Top, Height = LogicalToDeviceUnits(50), BackColor = Palette.Bar };
        _toolbar.Paint += (_, e) =>
        {
            using var pen = new Pen(Palette.Strip);
            e.Graphics.DrawLine(pen, 0, _toolbar.Height - 1, _toolbar.Width, _toolbar.Height - 1);
        };

        _backBtn = new IconButton { Glyph = "\uE72B", GlyphSize = 10f };
        _fwdBtn = new IconButton { Glyph = "\uE72A", GlyphSize = 10f };
        _reloadBtn = new IconButton { Glyph = "\uE72C", GlyphSize = 9.5f };
        _homeBtn = new IconButton { Glyph = "\uE80F", GlyphSize = 10f };
        _backBtn.Click += (_, _) => GoBack();
        _fwdBtn.Click += (_, _) => GoForward();
        _reloadBtn.Click += (_, _) => ReloadActive();
        _homeBtn.Click += (_, _) => GoHome();
        _tips.SetToolTip(_backBtn, "Back (Alt+Left)");
        _tips.SetToolTip(_fwdBtn, "Forward (Alt+Right)");
        _tips.SetToolTip(_reloadBtn, "Reload (Ctrl+R)");
        _tips.SetToolTip(_homeBtn, "New private tab page");

        _address = new AddressBox();
        _address.Submitted += (_, _) => SubmitAddress();
        _address.Cancelled += (_, _) => CancelAddressEdit();

        _shield = new ShieldButton();
        _shield.Click += (_, _) => SetPrivacyOpen(!_privacy.Visible);
        _tips.SetToolTip(_shield, "Open the privacy report");

        _privateChip = new PillChip();

        _toolbar.Controls.AddRange(new Control[] { _backBtn, _fwdBtn, _reloadBtn, _homeBtn, _address, _shield, _privateChip });
    }

    private void BuildStatusBar()
    {
        _statusBar = new Panel { Dock = DockStyle.Bottom, Height = LogicalToDeviceUnits(26), BackColor = Palette.Strip };
        _statusLeft = new Label
        {
            AutoSize = false,
            Font = Ui.Font(8.25f),
            ForeColor = Palette.Muted,
            BackColor = Color.Transparent,
            AutoEllipsis = true,
            TextAlign = ContentAlignment.MiddleLeft,
            Text = "Private session",
        };
        _statusRight = new Label
        {
            AutoSize = false,
            Font = Ui.Font(8f),
            ForeColor = Palette.Dim,
            BackColor = Color.Transparent,
            AutoEllipsis = true,
            TextAlign = ContentAlignment.MiddleRight,
            Text = BuildStatusRight(),
        };
        _statusBar.Controls.AddRange(new Control[] { _statusLeft, _statusRight });

        _statusTimer = new System.Windows.Forms.Timer { Interval = 5200 };
        _statusTimer.Tick += (_, _) =>
        {
            _statusTimer.Stop();
            _statusLeft.ForeColor = Palette.Muted;
            _statusLeft.Text = "Private session";
        };
    }

    private void BuildBody()
    {
        _body = new Panel { Dock = DockStyle.Fill, BackColor = Palette.Ink };
        _contentHost = new Panel { BackColor = Palette.Ink };
        _body.Controls.Add(_contentHost);
        BuildPrivacyPanel();
        _body.Controls.Add(_privacy);
        _body.Resize += (_, _) => LayoutBody();
    }

    private void BuildPrivacyPanel()
    {
        _privacy = new Panel { BackColor = Palette.PanelDeep, Visible = false };
        _privacy.Paint += (_, e) =>
        {
            using var pen = new Pen(Palette.Line);
            e.Graphics.DrawLine(pen, 0, 0, 0, _privacy.Height);
        };

        _panelClose = new IconButton { Glyph = "\uE8BB", GlyphSize = 8.5f };
        _panelClose.Click += (_, _) => SetPrivacyOpen(false);

        _kicker = MakeLabel("PRIVATE SESSION", 7.5f, Palette.Mist, FontStyle.Bold);
        _panelTitle = MakeLabel("Privacy report", 15f, Palette.Cream, FontStyle.Bold);

        _statsBox = new Panel { BackColor = Palette.Panel };
        _statsBox.Paint += (_, e) =>
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using var border = new Pen(Palette.Line);
            using var path = Gfx.RoundRect(new RectangleF(0.5f, 0.5f, _statsBox.Width - 1f, _statsBox.Height - 1f), LogicalToDeviceUnits(12));
            g.DrawPath(border, path);
            var dividerY = LogicalToDeviceUnits(70);
            using var divider = new Pen(Color.FromArgb(0x20, 0x33, 0x2b));
            g.DrawLine(divider, LogicalToDeviceUnits(14), dividerY, _statsBox.Width - LogicalToDeviceUnits(14), dividerY);
        };
        _statsBox.Resize += (_, _) => UpdateStatsRegion();

        _panelTotal = MakeLabel("0", 30f, Palette.Cream, FontStyle.Bold);
        _panelTotal.BackColor = Palette.Panel;
        _panelTotalCaption = MakeLabel("trackers blocked", 10f, Palette.Cream, FontStyle.Bold);
        _panelTotalCaption.BackColor = Palette.Panel;
        _panelTotalSub = MakeLabel("this session", 8.5f, Palette.Muted);
        _panelTotalSub.BackColor = Palette.Panel;

        _panelCleaned = MakeLabel("0", 11f, Palette.Lime, FontStyle.Bold);
        _panelCleaned.BackColor = Palette.Panel;
        _panelCleanedCaption = MakeLabel("tags removed", 7.5f, Palette.Muted);
        _panelCleanedCaption.BackColor = Palette.Panel;
        _panelDenied = MakeLabel("0", 11f, Palette.Cream, FontStyle.Bold);
        _panelDenied.BackColor = Palette.Panel;
        _panelDeniedCaption = MakeLabel("permissions denied", 7.5f, Palette.Muted);
        _panelDeniedCaption.BackColor = Palette.Panel;
        _panelHistory = MakeLabel("0", 11f, Palette.Cream, FontStyle.Bold);
        _panelHistory.BackColor = Palette.Panel;
        _panelHistoryCaption = MakeLabel("history saved", 7.5f, Palette.Muted);
        _panelHistoryCaption.BackColor = Palette.Panel;

        _statsBox.Controls.AddRange(new Control[]
        {
            _panelTotal, _panelTotalCaption, _panelTotalSub,
            _panelCleaned, _panelCleanedCaption, _panelDenied, _panelDeniedCaption, _panelHistory, _panelHistoryCaption,
        });

        _panelCleanedList = MakeLabel("", 8.25f, Palette.Mist);
        _panelCleanedList.AutoEllipsis = true;
        _listHead = MakeLabel("BLOCKED REQUESTS", 7.5f, Palette.Muted, FontStyle.Bold);
        _listHeadRight = MakeLabel("Newest first", 7.5f, Palette.Dim, FontStyle.Regular, ContentAlignment.MiddleRight);

        _panelList = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
            BackColor = Palette.Panel,
            Padding = new Padding(LogicalToDeviceUnits(6)),
        };
        _panelList.Resize += (_, _) => ResizeRows();

        _panelFootNote = MakeLabel(
            "Nothing here is saved to a history file. Closing Veilfinch wipes the session, its cookies and its cache.",
            8.25f, Palette.Muted);
        _panelFootNote.AutoEllipsis = true;

        _wipeBtn = new Button
        {
            Text = "Wipe session now",
            FlatStyle = FlatStyle.Flat,
            BackColor = Palette.Lime,
            ForeColor = Palette.Ink,
            Font = Ui.Font(9.5f, FontStyle.Bold),
            Cursor = Cursors.Hand,
            TabStop = false,
            UseVisualStyleBackColor = false,
        };
        _wipeBtn.FlatAppearance.BorderSize = 0;
        _wipeBtn.FlatAppearance.MouseOverBackColor = Palette.LimeHover;
        _wipeBtn.FlatAppearance.MouseDownBackColor = Color.FromArgb(0xbf, 0xdc, 0x55);
        _wipeBtn.Click += async (_, _) => await WipeSessionAsync();

        _privacy.Controls.AddRange(new Control[]
        {
            _panelClose, _kicker, _panelTitle, _statsBox, _panelCleanedList,
            _listHead, _listHeadRight, _panelList, _panelFootNote, _wipeBtn,
        });
    }

    private static Label MakeLabel(string text, float size, Color color, FontStyle style = FontStyle.Regular, ContentAlignment align = ContentAlignment.MiddleLeft) =>
        new()
        {
            Text = text,
            Font = Ui.Font(size, style),
            ForeColor = color,
            BackColor = Color.Transparent,
            AutoSize = false,
            TextAlign = align,
        };

    private void UpdateStatsRegion()
    {
        using var path = Gfx.RoundRect(new RectangleF(0, 0, _statsBox.Width, _statsBox.Height), LogicalToDeviceUnits(12));
        var old = _statsBox.Region;
        _statsBox.Region = new Region(path);
        old?.Dispose();
    }

    /* ---------------- Layout ---------------- */

    private void LayoutAll()
    {
        if (_titleBar == null) return;
        LayoutTitleBar();
        LayoutToolbar();
        LayoutStatusBar();
        LayoutBody();
        LayoutPrivacy();
    }

    private void LayoutTitleBar()
    {
        var w = _titleBar.ClientSize.Width;
        var h = _titleBar.ClientSize.Height;
        var wbW = LogicalToDeviceUnits(44);
        _closeBtn.SetBounds(w - wbW, 0, wbW, h);
        _maxBtn.SetBounds(w - wbW * 2, 0, wbW, h);
        _minBtn.SetBounds(w - wbW * 3, 0, wbW, h);

        var addSize = LogicalToDeviceUnits(30);
        _addBtn.SetBounds(w - wbW * 3 - addSize - LogicalToDeviceUnits(6), (h - addSize) / 2, addSize, addSize);

        var mark = LogicalToDeviceUnits(20);
        _brandMark.SetBounds(LogicalToDeviceUnits(12), (h - mark) / 2, mark, mark);

        var tabsX = LogicalToDeviceUnits(42);
        var tabsW = Math.Max(LogicalToDeviceUnits(100), w - wbW * 3 - addSize - LogicalToDeviceUnits(10) - tabsX);
        _tabsFlow.SetBounds(tabsX, 1, tabsW, h - 1);
        RelayoutTabs();
    }

    private void RelayoutTabs()
    {
        if (_tabsFlow == null || _tabs.Count == 0) return;
        var available = _tabsFlow.ClientSize.Width;
        if (available <= 0) return;
        var tabW = Math.Min(LogicalToDeviceUnits(204), Math.Max(LogicalToDeviceUnits(112), available / _tabs.Count));
        foreach (var tab in _tabs)
        {
            tab.Tab.Width = tabW;
            tab.Tab.Height = _tabsFlow.ClientSize.Height;
        }
    }

    private void LayoutToolbar()
    {
        var w = _toolbar.ClientSize.Width;
        var h = _toolbar.ClientSize.Height;
        var btn = LogicalToDeviceUnits(34);
        var x = LogicalToDeviceUnits(8);
        var y = (h - btn) / 2;
        foreach (var b in new[] { _backBtn, _fwdBtn, _reloadBtn, _homeBtn })
        {
            b.SetBounds(x, y, btn, btn);
            x += btn;
        }

        var chipW = LogicalToDeviceUnits(92);
        var chipH = LogicalToDeviceUnits(28);
        _privateChip.SetBounds(w - LogicalToDeviceUnits(12) - chipW, (h - chipH) / 2, chipW, chipH);

        var shieldW = LogicalToDeviceUnits(64);
        var shieldH = LogicalToDeviceUnits(30);
        _shield.SetBounds(_privateChip.Left - LogicalToDeviceUnits(8) - shieldW, (h - shieldH) / 2, shieldW, shieldH);

        var addrX = x + LogicalToDeviceUnits(6);
        var addrH = LogicalToDeviceUnits(34);
        _address.SetBounds(addrX, (h - addrH) / 2, Math.Max(LogicalToDeviceUnits(160), _shield.Left - LogicalToDeviceUnits(8) - addrX), addrH);
    }

    private void LayoutStatusBar()
    {
        var w = _statusBar.ClientSize.Width;
        var h = _statusBar.ClientSize.Height;
        var pad = LogicalToDeviceUnits(14);
        var rightW = Math.Min(LogicalToDeviceUnits(430), w / 2);
        _statusRight.SetBounds(w - pad - rightW, 0, rightW, h);
        _statusLeft.SetBounds(pad, 0, Math.Max(LogicalToDeviceUnits(40), w - rightW - pad * 2), h);
    }

    private void LayoutBody()
    {
        if (_body == null || _privacy == null) return;
        var w = _body.ClientSize.Width;
        var h = _body.ClientSize.Height;
        var panelW = LogicalToDeviceUnits(352);
        var pw = _privacy.Visible ? panelW : 0;
        _contentHost.SetBounds(0, 0, Math.Max(0, w - pw), h);
        _privacy.SetBounds(w - pw, 0, panelW, h);
    }

    private void LayoutPrivacy()
    {
        if (_privacy == null) return;
        var w = _privacy.ClientSize.Width;
        var h = _privacy.ClientSize.Height;
        if (w <= LogicalToDeviceUnits(100) || h <= LogicalToDeviceUnits(100)) return;

        var pad = LogicalToDeviceUnits(18);
        var close = LogicalToDeviceUnits(28);
        _panelClose.SetBounds(w - pad - close, LogicalToDeviceUnits(11), close, close);
        _kicker.SetBounds(pad + LogicalToDeviceUnits(2), LogicalToDeviceUnits(16), w - pad * 2 - close - LogicalToDeviceUnits(8), LogicalToDeviceUnits(16));
        _panelTitle.SetBounds(pad, LogicalToDeviceUnits(31), w - pad * 2 - close, LogicalToDeviceUnits(32));

        var boxY = LogicalToDeviceUnits(76);
        var boxH = LogicalToDeviceUnits(116);
        _statsBox.SetBounds(pad, boxY, w - pad * 2, boxH);

        // Children of the stats box
        var boxW = _statsBox.Width;
        _panelTotal.SetBounds(LogicalToDeviceUnits(14), LogicalToDeviceUnits(7), LogicalToDeviceUnits(96), LogicalToDeviceUnits(56));
        _panelTotalCaption.SetBounds(LogicalToDeviceUnits(112), LogicalToDeviceUnits(22), boxW - LogicalToDeviceUnits(120), LogicalToDeviceUnits(20));
        _panelTotalSub.SetBounds(LogicalToDeviceUnits(112), LogicalToDeviceUnits(41), boxW - LogicalToDeviceUnits(120), LogicalToDeviceUnits(16));
        var rowY = LogicalToDeviceUnits(77);
        var capY = LogicalToDeviceUnits(93);
        _panelCleaned.SetBounds(LogicalToDeviceUnits(14), rowY, LogicalToDeviceUnits(46), LogicalToDeviceUnits(18));
        _panelCleanedCaption.SetBounds(LogicalToDeviceUnits(14), capY, LogicalToDeviceUnits(96), LogicalToDeviceUnits(14));
        _panelDenied.SetBounds(LogicalToDeviceUnits(112), rowY, LogicalToDeviceUnits(46), LogicalToDeviceUnits(18));
        _panelDeniedCaption.SetBounds(LogicalToDeviceUnits(112), capY, LogicalToDeviceUnits(112), LogicalToDeviceUnits(14));
        _panelHistory.SetBounds(LogicalToDeviceUnits(230), rowY, LogicalToDeviceUnits(46), LogicalToDeviceUnits(18));
        _panelHistoryCaption.SetBounds(LogicalToDeviceUnits(230), capY, Math.Max(LogicalToDeviceUnits(50), boxW - LogicalToDeviceUnits(238)), LogicalToDeviceUnits(14));

        var cleanY = boxY + boxH + LogicalToDeviceUnits(11);
        _panelCleanedList.SetBounds(pad, cleanY, w - pad * 2, LogicalToDeviceUnits(30));

        var headY = cleanY + LogicalToDeviceUnits(38);
        _listHead.SetBounds(pad + LogicalToDeviceUnits(2), headY, LogicalToDeviceUnits(170), LogicalToDeviceUnits(16));
        _listHeadRight.SetBounds(w - pad - LogicalToDeviceUnits(94), headY, LogicalToDeviceUnits(92), LogicalToDeviceUnits(16));

        var listY = headY + LogicalToDeviceUnits(20);
        var wipeH = LogicalToDeviceUnits(36);
        var wipeY = h - pad - wipeH;
        _wipeBtn.SetBounds(pad, wipeY, w - pad * 2, wipeH);
        _panelFootNote.SetBounds(pad, wipeY - LogicalToDeviceUnits(48), w - pad * 2, LogicalToDeviceUnits(40));

        var listH = Math.Max(LogicalToDeviceUnits(54), wipeY - LogicalToDeviceUnits(56) - listY);
        _panelList.SetBounds(pad, listY, w - pad * 2, listH);
        ResizeRows();
    }

    private void ResizeRows()
    {
        if (_panelList == null) return;
        var width = RowWidth();
        foreach (Control control in _panelList.Controls) control.Width = width;
    }

    private int RowWidth() =>
        Math.Max(LogicalToDeviceUnits(120), _panelList.ClientSize.Width - LogicalToDeviceUnits(SystemInformation.VerticalScrollBarWidth + 12));

    /* ---------------- Window chrome ---------------- */

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        try
        {
            var pref = 2; // DWMWCP_ROUND
            DwmSetWindowAttribute(Handle, 33, ref pref, sizeof(int));
        }
        catch
        {
            // Rounded corners need Windows 11; older versions simply ignore this.
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        if (WindowState == FormWindowState.Normal)
        {
            using var pen = new Pen(Color.FromArgb(0x1f, 0x33, 0x2a));
            e.Graphics.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
        }
    }

    private void TitleMouseDown(object? sender, MouseEventArgs e)
    {
        if (e.Button != MouseButtons.Left) return;
        if (e.Clicks == 2)
        {
            ToggleMaximize();
            return;
        }
        ReleaseCapture();
        SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
    }

    private void ToggleMaximize()
    {
        if (WindowState == FormWindowState.Maximized)
        {
            WindowState = FormWindowState.Normal;
            _maxBtn.Glyph = "\uE922";
        }
        else
        {
            WindowState = FormWindowState.Maximized;
            _maxBtn.Glyph = "\uE923";
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_GETMINMAXINFO)
        {
            var mmi = Marshal.PtrToStructure<MINMAXINFO>(m.LParam);
            var screen = Screen.FromHandle(Handle);
            var wa = screen.WorkingArea;
            var b = screen.Bounds;
            mmi.ptMaxPosition.X = wa.Left - b.Left;
            mmi.ptMaxPosition.Y = wa.Top - b.Top;
            mmi.ptMaxSize.X = wa.Width;
            mmi.ptMaxSize.Y = wa.Height;
            Marshal.StructureToPtr(mmi, m.LParam, false);
            m.Result = IntPtr.Zero;
            return;
        }

        if (m.Msg == WM_NCHITTEST && WindowState == FormWindowState.Normal)
        {
            var x = unchecked((short)(long)m.LParam);
            var y = unchecked((short)((long)m.LParam >> 16));
            var pt = PointToClient(new Point(x, y));
            var b = LogicalToDeviceUnits(6);
            var left = pt.X < b;
            var right = pt.X >= ClientSize.Width - b;
            var top = pt.Y < b;
            var bottom = pt.Y >= ClientSize.Height - b;
            if (left || right || top || bottom)
            {
                int hit;
                if (left && top) hit = 13;
                else if (right && top) hit = 14;
                else if (left && bottom) hit = 16;
                else if (right && bottom) hit = 17;
                else if (left) hit = 10;
                else if (right) hit = 11;
                else if (top) hit = 12;
                else hit = 15;
                m.Result = (IntPtr)hit;
                return;
            }
        }

        base.WndProc(ref m);
    }

    /* ---------------- Startup ---------------- */

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);

        // All custom metrics are DPI-scaled from 96-DPI design values. Scale the
        // window and the bars the same way so nothing clips on high-DPI screens.
        _titleBar.Height = LogicalToDeviceUnits(42);
        _toolbar.Height = LogicalToDeviceUnits(50);
        _statusBar.Height = LogicalToDeviceUnits(26);

        if (!_smoke)
        {
            var area = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1280, 800);
            var gap = LogicalToDeviceUnits(16);
            var minW = LogicalToDeviceUnits(940);
            var minH = LogicalToDeviceUnits(600);
            var desiredW = Math.Min(LogicalToDeviceUnits(1320), Math.Max(minW, area.Width - gap * 2));
            var desiredH = Math.Min(LogicalToDeviceUnits(860), Math.Max(minH, area.Height - gap * 2));
            MinimumSize = new Size(minW, minH);
            StartPosition = FormStartPosition.Manual;
            Size = new Size(desiredW, desiredH);
            Location = new Point(area.Left + (area.Width - desiredW) / 2, area.Top + (area.Height - desiredH) / 2);
        }

        LayoutAll();
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        if (_initialized) return;
        _initialized = true;
        Trace("OnShown: laying out");
        LayoutAll();
        try
        {
            Trace("OnShown: creating first tab");
            await CreateTabAsync(null, true, true);
            Trace("OnShown: first tab ready, core=" + (_active?.View.CoreWebView2 != null));
        }
        catch (Exception ex)
        {
            Trace("OnShown error: " + ex);
            SetStatus("Could not start the browser engine: " + ex.Message);
            if (_smoke)
            {
                SmokeLog("WebView2 engine starts", false, ex.Message);
                FinishSmoke();
            }
            return;
        }

        if (_smoke) _ = RunSmokeAsync();
    }

    /* ---------------- Tabs ---------------- */

    private async Task<BrowserTab> CreateTabAsync(string? url, bool activate, bool newTabPage)
    {
        var id = Guid.NewGuid().ToString("N")[..8];
        var host = new Panel { Dock = DockStyle.Fill, BackColor = Palette.Ink, Visible = false };
        var view = new WebView2
        {
            Dock = DockStyle.Fill,
            CreationProperties = _creation,
            DefaultBackgroundColor = Palette.Ink,
        };
        host.Controls.Add(view);
        _contentHost.Controls.Add(host);

        var pageHost = newTabPage ? "" : HostOf(url);
        var tab = new BrowserTab(id, host, view)
        {
            IsNewTabPage = newTabPage,
            PageHost = pageHost,
            Title = newTabPage ? "New private tab" : (pageHost.Length > 0 ? pageHost : "Loading…"),
        };
        tab.Tab = new TabItem
        {
            Caption = tab.Title,
            Height = _titleBar.Height,
            Width = LogicalToDeviceUnits(196),
        };
        tab.Tab.ActivateRequested += (_, _) => ActivateTab(tab);
        tab.Tab.CloseClicked += (_, _) => CloseTab(tab);
        UpdateTabVisual(tab);

        _tabs.Add(tab);
        _tabsFlow.Controls.Add(tab.Tab);
        if (activate || _active == null) ActivateTab(tab);
        RelayoutTabs();

        try
        {
            Trace("CreateTab: awaiting EnsureCoreWebView2Async");
            await view.EnsureCoreWebView2Async();
            Trace("CreateTab: EnsureCoreWebView2Async done");
        }
        catch (Exception ex)
        {
            Trace("CreateTab: EnsureCoreWebView2Async failed: " + ex.Message);
            tab.Title = "Engine failed to start";
            UpdateTabVisual(tab);
            SetStatus("Microsoft Edge WebView2 Runtime is required. " + ex.Message);
            return tab;
        }

        if (IsDisposed || _closing || view.IsDisposed || view.CoreWebView2 == null) return tab;

        AttachCore(tab);

        if (newTabPage)
        {
            tab.IsNewTabPage = true;
            view.CoreWebView2.NavigateToString(NewTabPage.Html);
        }
        else if (!string.IsNullOrWhiteSpace(url))
        {
            tab.IsNewTabPage = false;
            tab.Url = url;
            view.CoreWebView2.Navigate(url);
        }

        RefreshChrome();
        return tab;
    }

    private void ActivateTab(BrowserTab tab)
    {
        if (!_tabs.Contains(tab)) return;
        _active = tab;
        foreach (var t in _tabs)
        {
            var on = ReferenceEquals(t, tab);
            t.Host.Visible = on;
            t.Tab.Active = on;
        }
        RefreshChrome();
        if (!_address.InputFocused)
        {
            try { tab.View.Focus(); } catch { }
        }
    }

    private void CloseTab(BrowserTab tab)
    {
        if (_closing || _wiping) return;
        var index = _tabs.IndexOf(tab);
        if (index < 0) return;
        var wasActive = ReferenceEquals(tab, _active);
        if (wasActive) _active = null;
        DisposeTab(tab);
        RelayoutTabs();

        if (_tabs.Count == 0)
        {
            _ = CreateTabAsync(null, true, true);
            return;
        }
        if (wasActive) ActivateTab(_tabs[Math.Min(index, _tabs.Count - 1)]);
        else RefreshChrome();
    }

    private void DisposeTab(BrowserTab tab)
    {
        _tabs.Remove(tab);
        _tabsFlow.Controls.Remove(tab.Tab);
        tab.Tab.Dispose();
        _contentHost.Controls.Remove(tab.Host);
        try { tab.View.Dispose(); } catch { }
        tab.Host.Dispose();
    }

    private void UpdateTabVisual(BrowserTab tab)
    {
        tab.Tab.Caption = tab.Title;
        if (tab.IsNewTabPage)
        {
            tab.Tab.Badge = "v";
            tab.Tab.BadgeBack = Palette.Lime;
            tab.Tab.BadgeFore = Palette.Ink;
            return;
        }
        var host = string.IsNullOrEmpty(tab.PageHost) ? HostOf(tab.Url) : tab.PageHost;
        if (host.StartsWith("www.", StringComparison.OrdinalIgnoreCase)) host = host[4..];
        tab.Tab.Badge = host.Length > 0 ? host[..1].ToUpperInvariant() : "?";
        tab.Tab.BadgeBack = Palette.Mist;
        tab.Tab.BadgeFore = Palette.Ink;
    }

    /* ---------------- WebView2 wiring ---------------- */

    private void AttachCore(BrowserTab tab)
    {
        var core = tab.View.CoreWebView2;
        var s = core.Settings;
        s.IsGeneralAutofillEnabled = false;
        s.IsPasswordAutosaveEnabled = false;
        s.IsStatusBarEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = false;
        s.IsSwipeNavigationEnabled = false;
        s.IsBuiltInErrorPageEnabled = true;
        s.AreDefaultContextMenusEnabled = true;
        s.IsWebMessageEnabled = true;
        s.AreDevToolsEnabled = false;
        // No SmartScreen reputation lookups: page addresses are not sent to Microsoft.
        // This also removes one phishing-warning layer; the docs say so plainly.
        s.IsReputationCheckingRequired = false;

        // The 3-parameter overload is required for the filter to apply inside iframes.
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);

        core.WebResourceRequested += (_, e) => HandleWebResource(tab, e);
        core.PermissionRequested += (_, e) => HandlePermissionRequested(tab, e);
        core.NewWindowRequested += (_, e) => HandleNewWindowRequested(e);
        core.NavigationStarting += (_, e) => HandleNavigationStarting(tab, e);
        core.SourceChanged += (_, e) =>
        {
            if (!e.IsNewDocument) return;
            var source = core.Source ?? "";
            tab.Url = tab.IsNewTabPage ? "" : source;
            if (!tab.IsNewTabPage) tab.MainDocumentUri = source;
            if (ReferenceEquals(tab, _active)) RefreshChrome();
        };
        core.DocumentTitleChanged += (_, _) =>
        {
            if (tab.IsNewTabPage)
            {
                tab.Title = "New private tab";
            }
            else
            {
                var title = core.DocumentTitle;
                tab.Title = string.IsNullOrWhiteSpace(title) ? HostOf(tab.Url) : title.Trim();
            }
            UpdateTabVisual(tab);
            if (ReferenceEquals(tab, _active)) Text = $"{tab.Title} — Veilfinch";
        };
        core.NavigationCompleted += (_, e) =>
        {
            Trace($"NavDone tab={tab.Id} ok={e.IsSuccess} err={e.WebErrorStatus} src='{core.Source}' title='{core.DocumentTitle}'");
            if (!e.IsSuccess && e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;

            if (tab.IsNewTabPage)
            {
                tab.Title = "New private tab";
            }
            else
            {
                var title = core.DocumentTitle;
                tab.Title = string.IsNullOrWhiteSpace(title) ? HostOf(core.Source) : title.Trim();
            }
            UpdateTabVisual(tab);
            var tcs = _navTcs;
            _navTcs = null;
            tcs?.TrySetResult(e.IsSuccess);
            if (ReferenceEquals(tab, _active)) RefreshChrome();
        };
        core.HistoryChanged += (_, _) =>
        {
            if (ReferenceEquals(tab, _active)) RefreshChrome();
        };
        core.WebMessageReceived += (_, e) => HandleWebMessage(tab, e);
        core.ProcessFailed += (_, e) =>
        {
            if (ReferenceEquals(tab, _active) && !_closing)
                SetStatus("The page process stopped (" + e.ProcessFailedKind + "). Press Ctrl+R to reload.");
        };

        TryAttachAccelerators(tab.View);
    }

    private void HandleWebResource(BrowserTab tab, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (!Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var uri)) return;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return;

        // Top-level page loads are never blocked by the shield. Documents loaded
        // inside iframes share the Document context, so they are checked below
        // like any other subresource instead of being skipped.
        if (e.ResourceContext == CoreWebView2WebResourceContext.Document && IsTopLevelDocument(tab, uri)) return;

        if (!TrackerBlocklist.TryMatch(uri.Host, out var rule)) return;

        var core = tab.View.CoreWebView2;
        if (core == null) return;

        e.Response = core.Environment.CreateWebResourceResponse(
            Stream.Null, 403, "Blocked by Veilfinch", "Content-Type: text/plain; charset=utf-8");

        tab.BlockedOnPage++;
        _session.AddBlocked(rule, uri.Host, tab.PageHost);

        if (ReferenceEquals(tab, _active)) _shield.Count = tab.BlockedOnPage;
    }

    private static bool IsTopLevelDocument(BrowserTab tab, Uri uri)
    {
        if (tab.IsNewTabPage) return true;
        if (string.IsNullOrEmpty(tab.MainDocumentUri)) return false;
        return Uri.TryCreate(tab.MainDocumentUri, UriKind.Absolute, out var main) &&
               string.Equals(main.AbsoluteUri, uri.AbsoluteUri, StringComparison.OrdinalIgnoreCase);
    }

    private void HandlePermissionRequested(BrowserTab tab, CoreWebView2PermissionRequestedEventArgs e)
    {
        e.State = CoreWebView2PermissionState.Deny;
        _session.AddPermissionDenied();
        SetStatus($"Blocked a {e.PermissionKind.ToString().ToLowerInvariant()} permission request from {HostOf(e.Uri)}.");
    }

    private void HandleNewWindowRequested(CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
        {
            _ = CreateTabAsync(e.Uri, true, false);
        }
    }

    private void HandleNavigationStarting(BrowserTab tab, CoreWebView2NavigationStartingEventArgs e)
    {
        var rawUri = e.Uri ?? "";
        Trace($"NavStart tab={tab.Id} uri='{(rawUri.Length > 70 ? rawUri[..70] + "…" : rawUri)}' redirect={e.IsRedirected} newTab={tab.IsNewTabPage}");

        // NavigateToString (the built-in start page) arrives as a data: URL on an
        // about:blank document. Allow it only for the start page, never for pages.
        if (string.IsNullOrWhiteSpace(rawUri))
        {
            tab.Url = "";
            return;
        }

        if (!Uri.TryCreate(rawUri, UriKind.Absolute, out var uri))
        {
            e.Cancel = true;
            return;
        }

        if (uri.Scheme == "about")
        {
            tab.Url = "";
            return;
        }

        if (uri.Scheme == "data")
        {
            if (tab.IsNewTabPage) return; // built-in start page via NavigateToString
            e.Cancel = true;
            return;
        }

        // Veilfinch only browses the web. Local files and custom schemes are refused.
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
        {
            e.Cancel = true;
            return;
        }

        var cleaned = AddressResolver.CleanUrl(e.Uri, out var removed);
        if (removed.Count > 0 && !string.Equals(cleaned, e.Uri, StringComparison.Ordinal))
        {
            e.Cancel = true;
            _session.AddCleaned(removed, uri.Host);
            SetStatus($"{removed.Count} tracking {(removed.Count == 1 ? "tag" : "tags")} removed from this link before it opened.");
            var target = cleaned;
            BeginInvoke(new Action(() =>
            {
                if (_closing || tab.View.IsDisposed) return;
                tab.View.CoreWebView2?.Navigate(target);
            }));
            return;
        }

        tab.IsNewTabPage = false;
        tab.MainDocumentUri = uri.AbsoluteUri;
        if (!e.IsRedirected) tab.BlockedOnPage = 0;
        tab.PageHost = uri.Host;
        if (ReferenceEquals(tab, _active)) RefreshChrome();
    }

    private void HandleWebMessage(BrowserTab tab, CoreWebView2WebMessageReceivedEventArgs e)
    {
        // Only the built-in start page may ask the host to run a search. Real sites
        // cannot use postMessage to steer the address bar.
        if (!tab.IsNewTabPage || tab.Url.Length > 0) return;
        try
        {
            var json = e.TryGetWebMessageAsString();
            if (string.IsNullOrEmpty(json)) return;
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("type", out var type) || type.GetString() != "search") return;
            if (!doc.RootElement.TryGetProperty("query", out var queryElement)) return;
            var query = (queryElement.GetString() ?? "").Trim();
            if (query.Length == 0) return;

            var core = tab.View.CoreWebView2;
            if (core == null) return;
            tab.IsNewTabPage = false;
            tab.BlockedOnPage = 0;
            try { tab.View.Focus(); } catch { }
            core.Navigate(AddressResolver.SearchUrl(query));
            SetStatus("Searching privately with DuckDuckGo. Nothing is saved.");
        }
        catch
        {
            // Not a message from the built-in start page.
        }
    }

    /* ---------------- Navigation commands ---------------- */

    private void SubmitAddress()
    {
        var tab = _active;
        var core = tab?.View.CoreWebView2;
        if (tab == null || core == null) return;

        var resolved = AddressResolver.Resolve(_address.Value);
        if (string.IsNullOrEmpty(resolved.Url))
        {
            NavigateNewTab(tab);
            return;
        }

        if (resolved.RemovedParams.Count > 0)
        {
            _session.AddCleaned(resolved.RemovedParams, HostOf(resolved.Url));
            SetStatus($"{resolved.RemovedParams.Count} tracking {(resolved.RemovedParams.Count == 1 ? "tag" : "tags")} removed from this link before it opened.");
        }
        if (resolved.IsSearch)
        {
            SetStatus("Searching privately with DuckDuckGo. Nothing is saved.");
        }

        tab.IsNewTabPage = false;
        tab.BlockedOnPage = 0;
        tab.View.Focus();
        core.Navigate(resolved.Url);
        RefreshChrome();
    }

    private void CancelAddressEdit()
    {
        if (_active == null) return;
        _address.Value = _active.IsNewTabPage ? "" : _active.Url;
        try { _active.View.Focus(); } catch { }
    }

    private void GoBack()
    {
        var core = _active?.View.CoreWebView2;
        if (core != null && core.CanGoBack) core.GoBack();
    }

    private void GoForward()
    {
        var core = _active?.View.CoreWebView2;
        if (core != null && core.CanGoForward) core.GoForward();
    }

    private void ReloadActive()
    {
        var tab = _active;
        var core = tab?.View.CoreWebView2;
        if (tab == null || core == null) return;
        if (tab.IsNewTabPage)
        {
            core.NavigateToString(NewTabPage.Html);
            SetStatus("Fresh private start page.");
        }
        else
        {
            core.Reload();
        }
    }

    private void GoHome()
    {
        if (_active != null) NavigateNewTab(_active);
    }

    private void NavigateNewTab(BrowserTab tab)
    {
        var core = tab.View.CoreWebView2;
        if (core == null) return;
        tab.IsNewTabPage = true;
        tab.Url = "";
        tab.PageHost = "";
        tab.BlockedOnPage = 0;
        tab.Title = "New private tab";
        UpdateTabVisual(tab);
        core.NavigateToString(NewTabPage.Html);
        try { tab.View.Focus(); } catch { }
        RefreshChrome();
    }

    private void SwitchTab(int delta)
    {
        if (_tabs.Count < 2 || _active == null) return;
        var index = _tabs.IndexOf(_active);
        if (index < 0) return;
        var next = (index + delta + _tabs.Count) % _tabs.Count;
        ActivateTab(_tabs[next]);
    }

    /* ---------------- Privacy report ---------------- */

    private void SetPrivacyOpen(bool open)
    {
        _privacy.Visible = open;
        _shield.Active = open;
        LayoutBody();
        if (open) RefreshPrivacyPanel();
        _shield.Invalidate();
    }

    private void RefreshPrivacyPanel()
    {
        if (!_privacy.Visible || _panelList == null) return;

        _panelTotal.Text = _session.TotalBlocked.ToString();
        _panelCleaned.Text = _session.TotalCleaned.ToString();
        _panelDenied.Text = _session.PermissionsDenied.ToString();
        var names = _session.CleanedParamNames();
        _panelCleanedList.Text = names.Count == 0 ? "" : "Cleaned from links: " + string.Join(", ", names);

        var events = _session.RecentBlocked(40);
        var width = RowWidth();
        _panelList.SuspendLayout();
        try
        {
            foreach (Control old in _panelList.Controls.Cast<Control>().ToList()) old.Dispose();
            _panelList.Controls.Clear();

            if (events.Count == 0)
            {
                var empty = MakeLabel(
                    "The shield is quiet.\r\nOpen a site to watch Veilfinch block trackers.",
                    9f, Palette.Muted, FontStyle.Regular, ContentAlignment.MiddleCenter);
                empty.Size = new Size(width, LogicalToDeviceUnits(72));
                empty.Margin = new Padding(0, LogicalToDeviceUnits(8), 0, 0);
                _panelList.Controls.Add(empty);
            }
            else
            {
                foreach (var ev in events)
                {
                    var row = new EventRow(ev)
                    {
                        Width = width,
                        Height = LogicalToDeviceUnits(42),
                        Margin = new Padding(0, 0, 0, LogicalToDeviceUnits(3)),
                    };
                    _panelList.Controls.Add(row);
                }
            }
        }
        finally
        {
            _panelList.ResumeLayout();
        }
    }

    private async Task WipeSessionAsync()
    {
        if (_wiping || _closing) return;
        _wiping = true;
        try
        {
            SetPrivacyOpen(false);
            var core = _tabs.Select(t => t.View.CoreWebView2).FirstOrDefault(c => c != null);
            if (core != null)
            {
                try
                {
                    await core.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllProfile);
                }
                catch
                {
                    // The InPrivate profile keeps nothing persistent; tabs and state are reset below.
                }
            }
            if (_closing || IsDisposed) return;

            foreach (var t in _tabs.ToList()) DisposeTab(t);
            _tabs.Clear();
            _active = null;
            _session.Reset();
            _address.Value = "";
            await CreateTabAsync(null, true, true);
            SetStatus("Session wiped. No history, no cookies, no trace in Veilfinch.");
        }
        finally
        {
            _wiping = false;
        }
    }

    /* ---------------- Status + chrome refresh ---------------- */

    private string BuildStatusRight() =>
        $"Tracker shield on  ·  {_session.TotalBlocked} blocked this session  ·  0 history saved  ·  Session wipes on exit";

    private void SetStatus(string message)
    {
        if (_statusLeft == null) return;
        _statusLeft.Text = message;
        _statusLeft.ForeColor = Palette.Cream;
        _statusTimer.Stop();
        _statusTimer.Start();
    }

    private void OnSessionChanged()
    {
        if (IsDisposed || _closing || _statusRight == null) return;
        _statusRight.Text = BuildStatusRight();
        if (_privacy.Visible) RefreshPrivacyPanel();
    }

    private void RefreshChrome()
    {
        if (_closing || _shield == null) return;
        var tab = _active;
        var core = tab?.View.CoreWebView2;
        _shield.Count = tab?.BlockedOnPage ?? 0;
        _backBtn.Enabled = core?.CanGoBack ?? false;
        _fwdBtn.Enabled = core?.CanGoForward ?? false;
        foreach (var t in _tabs) t.Tab.Active = ReferenceEquals(t, tab);

        if (tab != null)
        {
            UpdateTabVisual(tab);
            if (!_address.InputFocused) _address.Value = tab.IsNewTabPage ? "" : tab.Url;
            Text = $"{tab.Title} — Veilfinch";
        }
        else
        {
            Text = "Veilfinch";
        }

        _statusRight.Text = BuildStatusRight();
        if (_privacy.Visible) RefreshPrivacyPanel();
    }

    /* ---------------- Keyboard shortcuts ---------------- */

    private static bool IsAppShortcut(Keys key, Keys mods)
    {
        var k = key & Keys.KeyCode;
        var ctrl = (mods & Keys.Control) == Keys.Control;
        var alt = (mods & Keys.Alt) == Keys.Alt;
        if (ctrl && !alt && (k == Keys.T || k == Keys.W || k == Keys.L || k == Keys.R || k == Keys.Tab)) return true;
        if (ctrl && !alt && k >= Keys.D1 && k <= Keys.D9) return true;
        if (!ctrl && !alt && (k == Keys.F5 || k == Keys.Escape || k == Keys.F6)) return true;
        if (alt && !ctrl && (k == Keys.Left || k == Keys.Right)) return true;
        return false;
    }

    private bool HandleShortcut(Keys key, Keys mods)
    {
        if (!IsAppShortcut(key, mods) || _closing) return false;
        var k = key & Keys.KeyCode;
        var ctrl = (mods & Keys.Control) == Keys.Control;
        var alt = (mods & Keys.Alt) == Keys.Alt;
        var shift = (mods & Keys.Shift) == Keys.Shift;

        if (ctrl && k == Keys.T)
        {
            if (!_wiping) _ = CreateTabAsync(null, true, true);
            return true;
        }
        if (ctrl && k == Keys.W)
        {
            if (_wiping)
            {
                // Wiping closes every tab already.
            }
            else if (_active != null)
            {
                CloseTab(_active);
            }
            return true;
        }
        if (ctrl && k == Keys.L)
        {
            _address.FocusInput();
            return true;
        }
        if ((ctrl && k == Keys.R) || k == Keys.F5)
        {
            ReloadActive();
            return true;
        }
        if (ctrl && k == Keys.Tab)
        {
            SwitchTab(shift ? -1 : 1);
            return true;
        }
        if (ctrl && k >= Keys.D1 && k <= Keys.D9)
        {
            var index = k - Keys.D1;
            if (index == 8) index = _tabs.Count - 1;
            if (index >= 0 && index < _tabs.Count) ActivateTab(_tabs[index]);
            return true;
        }
        if (alt && k == Keys.Left)
        {
            GoBack();
            return true;
        }
        if (alt && k == Keys.Right)
        {
            GoForward();
            return true;
        }
        if (k == Keys.Escape)
        {
            if (_privacy.Visible) SetPrivacyOpen(false);
            return true;
        }
        if (k == Keys.F6)
        {
            _address.FocusInput();
            return true;
        }
        return false;
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (HandleShortcut(keyData & Keys.KeyCode, ModifierKeys)) return true;
        return base.ProcessCmdKey(ref msg, keyData);
    }

    /// <summary>
    /// WebView2 swallows keys while a page has focus. Ask the underlying
    /// controller to report accelerator keys so the browser shortcuts keep
    /// working. The controller field is private in the WinForms wrapper, so
    /// this is best-effort; the toolbar and address bar shortcuts always work.
    /// </summary>
    private void TryAttachAccelerators(WebView2 view)
    {
        try
        {
            for (var type = view.GetType(); type != null && type != typeof(object); type = type.BaseType)
            {
                foreach (var name in new[] { "_coreWebView2Controller", "_controller", "coreWebView2Controller" })
                {
                    var field = type.GetField(name, BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public);
                    if (field?.GetValue(view) is not CoreWebView2Controller controller) continue;
                    controller.AcceleratorKeyPressed += (_, e) =>
                    {
                        if (e.KeyEventKind != CoreWebView2KeyEventKind.KeyDown && e.KeyEventKind != CoreWebView2KeyEventKind.SystemKeyDown) return;
                        var key = (Keys)e.VirtualKey;
                        var mods = ModifierKeys;
                        if (!IsAppShortcut(key, mods)) return;
                        e.Handled = true;
                        BeginInvoke(new Action(() =>
                        {
                            if (!_closing && !IsDisposed) HandleShortcut(key, mods);
                        }));
                    };
                    return;
                }
            }
        }
        catch
        {
            // Shortcuts still work from the toolbar and the address bar.
        }
    }

    /* ---------------- Closing ---------------- */

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        _closing = true;
        try { _statusTimer?.Stop(); } catch { }
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        try
        {
            foreach (var t in _tabs.ToList()) DisposeTab(t);
            _tabs.Clear();
        }
        catch
        {
            // Best-effort cleanup; the temporary folder is removed after exit.
        }
        base.OnFormClosed(e);
    }

    /* ---------------- Smoke test ---------------- */

    private static string HostOf(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return "";
        return Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.Host : url.Trim();
    }

    private void Trace(string message)
    {
        if (!_smoke || _smokeLog.Length == 0) return;
        try { File.AppendAllText(_smokeLog, "TRACE " + DateTime.Now.ToString("HH:mm:ss.fff") + "  " + message + Environment.NewLine); } catch { }
    }

    internal void SmokeLog(string name, bool pass, string detail = "")
    {
        var line = $"{(pass ? "PASS" : "FAIL")}  {name}{(string.IsNullOrEmpty(detail) ? "" : " — " + detail)}";
        SmokeLines.Add(line);
        if (!string.IsNullOrEmpty(_smokeLog))
        {
            try { File.AppendAllText(_smokeLog, line + Environment.NewLine); } catch { }
        }
    }

    private async Task RunSmokeAsync()
    {
        try
        {
            var tab = await WaitForActiveCoreAsync(20000);
            var core = tab?.View.CoreWebView2;
            SmokeLog("WebView2 engine starts", core != null);
            if (tab == null || core == null)
            {
                FinishSmoke();
                return;
            }

            SmokeLog("InPrivate profile is active", core.Profile.IsInPrivateModeEnabled, $"IsInPrivateModeEnabled={core.Profile.IsInPrivateModeEnabled}");
            SmokeLog("SmartScreen reputation lookups are disabled", !core.Settings.IsReputationCheckingRequired, $"IsReputationCheckingRequired={core.Settings.IsReputationCheckingRequired}");
            SmokeLog("Session folder lives in the temp directory", SessionDir.StartsWith(Path.GetTempPath(), StringComparison.OrdinalIgnoreCase), SessionDir);

            var search = AddressResolver.Resolve("quiet browser for windows");
            SmokeLog("Plain words become a DuckDuckGo search", search.IsSearch && search.Url.StartsWith("https://duckduckgo.com/?q=", StringComparison.Ordinal), search.Url);

            var hostInput = AddressResolver.Resolve("example.com/page?utm_source=news&keep=1&fbclid=xyz");
            SmokeLog("Host input gets HTTPS and clean links", !hostInput.IsSearch && hostInput.Url == "https://example.com/page?keep=1" && hostInput.RemovedParams.Count == 2, hostInput.Url);

            var upgrade = AddressResolver.Resolve("http://example.com/");
            SmokeLog("Typed http:// is upgraded to https://", upgrade.UpgradedToHttps && upgrade.Url == "https://example.com/", upgrade.Url);

            var local = AddressResolver.Resolve("http://192.168.1.1/admin");
            SmokeLog("Local network addresses are not forced to HTTPS", !local.IsSearch && local.Url == "http://192.168.1.1/admin", local.Url);

            SmokeLog("Blocklist matches tracker subdomains", TrackerBlocklist.TryMatch("www.google-analytics.com", out _) && TrackerBlocklist.TryMatch("ad.doubleclick.net", out _), $"{TrackerBlocklist.Count} rules");
            SmokeLog("Blocklist ignores lookalike and first-party hosts", !TrackerBlocklist.TryMatch("doubleclick.net.example.com", out _) && !TrackerBlocklist.TryMatch("example.com", out _) && !TrackerBlocklist.TryMatch("notdoubleclick.net", out _));

            await Task.Delay(900);
            var startLen = await core.ExecuteScriptAsync("(document.body && document.body.innerText ? document.body.innerText.trim().length : -1)");
            Trace($"StartPage src='{core.Source}' title='{core.DocumentTitle}' htmlLen={NewTabPage.Html.Length} bodyLen={startLen}");
            SmokeLog("Built-in private start page renders", int.TryParse(startLen, out var startLenValue) && startLenValue > 40, $"text length {startLen}");

            var navOk = await NavigateAndWaitAsync("https://example.com/", 25000);
            SmokeLog("Real HTTPS page loads (example.com)", navOk, tab.Url);

            if (navOk)
            {
                var before = tab.BlockedOnPage;
                await core.ExecuteScriptAsync(
                    "(function(){var a=new Image();a.src='https://www.google-analytics.com/collect.gif?x=1';document.body.appendChild(a);" +
                    "var b=new Image();b.src='https://ad.doubleclick.net/ddm/ad.gif?x=1';document.body.appendChild(b);return 'ok';})()");
                await WaitUntilAsync(() => tab.BlockedOnPage >= before + 2, 8000);
                SmokeLog("Tracker pixels are blocked on a real page", tab.BlockedOnPage >= before + 2, $"{tab.BlockedOnPage - before} blocked on page, {_session.TotalBlocked} this session");

                var beforeFrame = tab.BlockedOnPage;
                await core.ExecuteScriptAsync(
                    "(function(){var f=document.createElement('iframe');f.src='https://www.googletagmanager.com/ns.html?id=GTM-VF';f.style.display='none';document.body.appendChild(f);return 'ok';})()");
                await WaitUntilAsync(() => tab.BlockedOnPage >= beforeFrame + 1, 8000);
                SmokeLog("Tracker iframes are blocked too", tab.BlockedOnPage >= beforeFrame + 1, $"{tab.BlockedOnPage - beforeFrame} iframe request blocked");

                var urlBeforePost = tab.Url;
                var postResult = await core.ExecuteScriptAsync(
                    "(function(){try{window.chrome.webview.postMessage(JSON.stringify({type:'search',query:'should-not-navigate'}));return 'sent';}catch(error){return 'error';}})()");
                await Task.Delay(700);
                var messageIgnored = postResult.Contains("sent", StringComparison.Ordinal) && !tab.IsNewTabPage &&
                                     string.Equals(tab.Url, urlBeforePost, StringComparison.Ordinal) &&
                                     !tab.Url.Contains("duckduckgo", StringComparison.OrdinalIgnoreCase);
                SmokeLog("Web pages cannot trigger searches through host messages", messageIgnored, $"url stays {tab.Url}");

                var cleanedBefore = _session.TotalCleaned;
                var cleanNav = await NavigateAndWaitAsync("https://example.com/?utm_source=smoke&fbclid=abc&keep=1", 25000);
                await Task.Delay(300);
                var liveUrl = tab.Url;
                var stripped = liveUrl.Contains("keep=1", StringComparison.Ordinal) &&
                               !liveUrl.Contains("utm_source", StringComparison.Ordinal) &&
                               !liveUrl.Contains("fbclid", StringComparison.Ordinal);
                SmokeLog("Tracking tags are stripped during navigation", cleanNav && stripped && _session.TotalCleaned >= cleanedBefore + 2, $"{liveUrl} · {_session.TotalCleaned - cleanedBefore} tags removed");

                await core.ExecuteScriptAsync(
                    "window.__vfPerm='pending';navigator.geolocation.getCurrentPosition(function(){window.__vfPerm='granted';},function(){window.__vfPerm='denied';},{timeout:4000});'ok'");
                await WaitUntilAsync(() => _session.PermissionsDenied > 0, 4000);
                await Task.Delay(500);
                var permResult = await core.ExecuteScriptAsync("window.__vfPerm");
                SmokeLog("Permission prompts are denied automatically", _session.PermissionsDenied > 0 && !permResult.Contains("granted", StringComparison.Ordinal), $"geolocation={permResult.Trim('"')}, denied count={_session.PermissionsDenied}");
            }
            else
            {
                SmokeLog("Network checks skipped (example.com not reachable)", true, "offline");
            }

            SetPrivacyOpen(true);
            await Task.Delay(250);
            var rows = _panelList.Controls.OfType<EventRow>().Count();
            SmokeLog("Privacy report lists blocked requests", _panelList.Visible && (rows > 0 || _session.TotalBlocked == 0), $"{rows} rows shown, {_session.TotalBlocked} blocked this session");

            var firstTab = _active!;
            var second = await CreateTabAsync(null, true, true);
            await Task.Delay(600);
            SmokeLog("New private tab opens with an empty address bar", _tabs.Count == 2 && ReferenceEquals(_active, second) && second.IsNewTabPage && _address.Value == "", $"{_tabs.Count} tabs");
            CloseTab(second);
            await Task.Delay(400);
            SmokeLog("Tab closes cleanly", _tabs.Count == 1 && ReferenceEquals(_active, firstTab), $"{_tabs.Count} tabs");

            await WipeSessionAsync();
            await Task.Delay(500);
            SmokeLog(
                "Wipe session resets counters and tabs",
                _tabs.Count == 1 && _session.TotalBlocked == 0 && _session.TotalCleaned == 0 && _session.PermissionsDenied == 0 && _active != null && _active.IsNewTabPage && !_privacy.Visible,
                $"tabs={_tabs.Count}, blocked={_session.TotalBlocked}, cleaned={_session.TotalCleaned}");
        }
        catch (Exception ex)
        {
            SmokeLog("Smoke test crashed", false, ex.GetType().Name + ": " + ex.Message);
        }

        FinishSmoke();
    }

    private void FinishSmoke()
    {
        SmokePassed = SmokeLines.Count > 0 && SmokeLines.All(l => l.StartsWith("PASS", StringComparison.Ordinal));
        try { Close(); } catch { }
    }

    private async Task<BrowserTab?> WaitForActiveCoreAsync(int timeoutMs)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs)
        {
            var tab = _active;
            if (tab?.View.CoreWebView2 != null) return tab;
            await Task.Delay(100);
        }
        return _active;
    }

    private async Task<bool> NavigateAndWaitAsync(string url, int timeoutMs)
    {
        var tab = _active;
        var core = tab?.View.CoreWebView2;
        if (tab == null || core == null) return false;
        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        _navTcs = tcs;
        core.Navigate(url);
        var finished = await Task.WhenAny(tcs.Task, Task.Delay(timeoutMs));
        if (finished == tcs.Task) return await tcs.Task;
        _navTcs = null;
        return false;
    }

    private static async Task WaitUntilAsync(Func<bool> condition, int timeoutMs)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        while (!condition() && sw.ElapsedMilliseconds < timeoutMs) await Task.Delay(60);
    }
}
