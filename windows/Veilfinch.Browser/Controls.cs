using System.Drawing.Drawing2D;
using System.Drawing.Text;

namespace Veilfinch.Browser;

internal static class Palette
{
    public static readonly Color Ink = Color.FromArgb(0x0c, 0x17, 0x12);
    public static readonly Color Strip = Color.FromArgb(0x08, 0x11, 0x0e);
    public static readonly Color Bar = Color.FromArgb(0x0f, 0x1c, 0x17);
    public static readonly Color Field = Color.FromArgb(0x15, 0x28, 0x20);
    public static readonly Color Panel = Color.FromArgb(0x12, 0x20, 0x1b);
    public static readonly Color PanelDeep = Color.FromArgb(0x0d, 0x19, 0x14);
    public static readonly Color Hover = Color.FromArgb(0x1b, 0x30, 0x27);
    public static readonly Color Line = Color.FromArgb(0x27, 0x3c, 0x33);
    public static readonly Color Cream = Color.FromArgb(0xf5, 0xf1, 0xe6);
    public static readonly Color Muted = Color.FromArgb(0x9d, 0xaf, 0xa5);
    public static readonly Color Dim = Color.FromArgb(0x6b, 0x7f, 0x75);
    public static readonly Color Lime = Color.FromArgb(0xd7, 0xf3, 0x6a);
    public static readonly Color LimeHover = Color.FromArgb(0xe2, 0xf9, 0x86);
    public static readonly Color Mist = Color.FromArgb(0x9b, 0xdc, 0xb8);
    public static readonly Color Dawn = Color.FromArgb(0xff, 0xb0, 0x67);
    public static readonly Color Rose = Color.FromArgb(0xf2, 0x92, 0xb3);
    public static readonly Color Sky = Color.FromArgb(0x94, 0xc9, 0xf3);
    public static readonly Color Sand = Color.FromArgb(0xe4, 0xcf, 0x9c);
}

internal static class Ui
{
    public const string IconFamily = "Segoe MDL2 Assets";

    public static Font Font(float size, FontStyle style = FontStyle.Regular, string family = "Segoe UI") =>
        new(family, size, style, GraphicsUnit.Point);

    public static Color ToneFor(string category) => category switch
    {
        "Advertising" => Palette.Dawn,
        "Analytics" => Palette.Sky,
        "Social" => Palette.Rose,
        "Session replay" => Palette.Lime,
        _ => Palette.Mist,
    };
}

internal static class Gfx
{
    public static GraphicsPath RoundRect(RectangleF r, float radius)
    {
        var path = new GraphicsPath();
        var d = Math.Max(1f, Math.Min(radius * 2f, Math.Min(r.Width, r.Height)));
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public static GraphicsPath TopRoundRect(RectangleF r, float radius)
    {
        var path = new GraphicsPath();
        var d = Math.Max(1f, Math.Min(radius * 2f, Math.Min(r.Width, r.Height)));
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddLine(r.Right, r.Bottom, r.X, r.Bottom);
        path.CloseFigure();
        return path;
    }
}

/// <summary>Flat icon/button control drawn with the Segoe MDL2 Assets glyph font.</summary>
internal class IconButton : Control
{
    private bool _hover;
    private bool _down;
    private string _glyph = "\uE72B";
    private float _glyphSize = 10f;

    public bool Danger { get; set; }
    public bool SquareHover { get; set; }
    public string Glyph
    {
        get => _glyph;
        set { _glyph = value; Invalidate(); }
    }
    public float GlyphSize
    {
        get => _glyphSize;
        set { _glyphSize = value; Invalidate(); }
    }

    public IconButton()
    {
        SetStyle(
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint |
            ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor | ControlStyles.ResizeRedraw,
            true);
        BackColor = Color.Transparent;
        Cursor = Cursors.Hand;
        TabStop = false;
        Size = new Size(34, 34);
    }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; _down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { _down = true; Invalidate(); } base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { _down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        if (_hover && Enabled)
        {
            using var path = Gfx.RoundRect(new RectangleF(0, 0, Width - 1, Height - 1), SquareHover ? 0 : LogicalToDeviceUnits(8));
            using var bg = new SolidBrush(Danger ? Color.FromArgb(0xc4, 0x2b, 0x1c) : (_down ? Color.FromArgb(0x25, 0x3e, 0x33) : Palette.Hover));
            g.FillPath(bg, path);
        }

        var color = !Enabled ? Color.FromArgb(0x40, 0x55, 0x4b) : (_hover ? Palette.Cream : Palette.Muted);
        using var font = new Font(Ui.IconFamily, _glyphSize, FontStyle.Regular, GraphicsUnit.Point);
        using var brush = new SolidBrush(color);
        using var sf = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Center,
            FormatFlags = StringFormatFlags.NoClip,
        };
        g.DrawString(_glyph, font, brush, new RectangleF(0, 0, Width, Height), sf);
    }
}

/// <summary>The shield button in the toolbar: shield glyph plus blocked count.</summary>
internal sealed class ShieldButton : Control
{
    private int _count;
    private bool _active;
    private bool _hover;

    public int Count
    {
        get => _count;
        set { if (_count != value) { _count = value; Invalidate(); } }
    }

    public bool Active
    {
        get => _active;
        set { if (_active != value) { _active = value; Invalidate(); } }
    }

    public ShieldButton()
    {
        SetStyle(
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint |
            ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor | ControlStyles.ResizeRedraw,
            true);
        BackColor = Color.Transparent;
        Cursor = Cursors.Hand;
        TabStop = false;
        Size = new Size(64, 30);
    }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        var rect = new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f);
        using var path = Gfx.RoundRect(rect, LogicalToDeviceUnits(9));
        var fill = _count > 0 ? Color.FromArgb(0x18, 0x2d, 0x22) : Palette.Field;
        if (_hover) fill = Color.FromArgb(0x21, 0x39, 0x2e);
        using (var bg = new SolidBrush(fill)) g.FillPath(bg, path);
        var border = _active ? Palette.Lime : (_count > 0 ? Color.FromArgb(0x6e, 0x8e, 0x3c) : Palette.Line);
        using (var pen = new Pen(border, 1f)) g.DrawPath(pen, path);

        using var glyphFont = new Font(Ui.IconFamily, 9.5f, FontStyle.Regular, GraphicsUnit.Point);
        using var glyphBrush = new SolidBrush(_count > 0 ? Palette.Lime : Palette.Muted);
        using var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip };
        g.DrawString("\uE83D", glyphFont, glyphBrush, new RectangleF(4, 0, 26, Height), sf);

        using var numFont = Ui.Font(9.5f, FontStyle.Bold);
        using var numBrush = new SolidBrush(_count > 0 ? Palette.Cream : Palette.Muted);
        g.DrawString(_count.ToString(), numFont, numBrush, new RectangleF(26, 0, Width - 30, Height), new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip });
    }
}

/// <summary>Small static "PRIVATE" pill shown at the end of the toolbar.</summary>
internal sealed class PillChip : Control
{
    public PillChip()
    {
        SetStyle(
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint |
            ControlStyles.UserPaint | ControlStyles.SupportsTransparentBackColor | ControlStyles.ResizeRedraw,
            true);
        BackColor = Color.Transparent;
        TabStop = false;
        Size = new Size(92, 28);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        var rect = new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f);
        using var path = Gfx.RoundRect(rect, Height / 2f);
        using (var bg = new SolidBrush(Palette.Strip)) g.FillPath(bg, path);
        using (var pen = new Pen(Palette.Line, 1f)) g.DrawPath(pen, path);

        using var glyphFont = new Font(Ui.IconFamily, 7.5f, FontStyle.Regular, GraphicsUnit.Point);
        using var glyphBrush = new SolidBrush(Palette.Mist);
        using var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip };
        g.DrawString("\uE72E", glyphFont, glyphBrush, new RectangleF(8, 0, 16, Height), sf);

        using var textFont = Ui.Font(7.5f, FontStyle.Bold);
        using var textBrush = new SolidBrush(Palette.Muted);
        g.DrawString("PRIVATE", textFont, textBrush, new RectangleF(24, 0, Width - 28, Height), new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip });
    }
}

/// <summary>A single browser tab in the custom tab strip.</summary>
internal sealed class TabItem : Control
{
    private string _caption = "New private tab";
    private bool _active;
    private bool _hover;
    private bool _hoverClose;
    private bool _pressed;
    private bool _pressedClose;

    public string Caption
    {
        get => _caption;
        set { if (_caption != value) { _caption = value ?? ""; Invalidate(); } }
    }

    public bool Active
    {
        get => _active;
        set { if (_active != value) { _active = value; Invalidate(); } }
    }

    public string Badge { get; set; } = "v";
    public Color BadgeBack { get; set; } = Palette.Lime;
    public Color BadgeFore { get; set; } = Palette.Ink;

    public event EventHandler? CloseClicked;
    public event EventHandler? ActivateRequested;

    public TabItem()
    {
        SetStyle(
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint |
            ControlStyles.UserPaint | ControlStyles.ResizeRedraw,
            true);
        TabStop = false;
        Height = 42;
        Width = 196;
        Margin = Padding.Empty;
    }

    private Rectangle CloseRect
    {
        get
        {
            var w = LogicalToDeviceUnits(22);
            return new Rectangle(Width - w - LogicalToDeviceUnits(7), (Height - w) / 2, w, w);
        }
    }

    protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e)
    {
        _hover = false;
        _hoverClose = false;
        _pressed = false;
        Cursor = Cursors.Default;
        Invalidate();
        base.OnMouseLeave(e);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        var close = CloseRect.Contains(e.Location);
        if (close != _hoverClose)
        {
            _hoverClose = close;
            Cursor = close ? Cursors.Hand : Cursors.Default;
            Invalidate();
        }
        base.OnMouseMove(e);
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Left)
        {
            _pressed = true;
            _pressedClose = CloseRect.Contains(e.Location);
            Invalidate();
        }
        else if (e.Button == MouseButtons.Middle)
        {
            CloseClicked?.Invoke(this, EventArgs.Empty);
        }
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Left && _pressed)
        {
            _pressed = false;
            var inside = ClientRectangle.Contains(e.Location);
            var onClose = CloseRect.Contains(e.Location);
            if (inside && onClose && _pressedClose) CloseClicked?.Invoke(this, EventArgs.Empty);
            else if (inside && !onClose && !_pressedClose) ActivateRequested?.Invoke(this, EventArgs.Empty);
            Invalidate();
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        var bg = _active ? Palette.Panel : (_hover ? Color.FromArgb(0x10, 0x1c, 0x17) : Palette.Strip);
        using (var brush = new SolidBrush(bg))
        using (var shape = Gfx.TopRoundRect(new RectangleF(1, 0, Width - 2, Height), LogicalToDeviceUnits(9)))
        {
            g.FillPath(brush, shape);
        }

        if (_active)
        {
            using var line = new SolidBrush(Palette.Lime);
            g.FillRectangle(line, LogicalToDeviceUnits(10), Height - LogicalToDeviceUnits(2), Width - LogicalToDeviceUnits(20), LogicalToDeviceUnits(2));
        }

        // Favicon badge
        var badgeSize = LogicalToDeviceUnits(16);
        var badge = new Rectangle(LogicalToDeviceUnits(11), (Height - badgeSize) / 2, badgeSize, badgeSize);
        using (var badgePath = Gfx.RoundRect(badge, LogicalToDeviceUnits(4)))
        using (var badgeBrush = new SolidBrush(BadgeBack))
        {
            g.FillPath(badgeBrush, badgePath);
        }
        using (var badgeFont = Ui.Font(7f, FontStyle.Bold))
        using (var badgeText = new SolidBrush(BadgeFore))
        using (var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip })
        {
            g.DrawString(Badge, badgeFont, badgeText, new RectangleF(badge.X, badge.Y - 0.5f, badge.Width, badge.Height), sf);
        }

        // Title
        var close = CloseRect;
        var textLeft = LogicalToDeviceUnits(34);
        var textRect = new Rectangle(textLeft, 0, Math.Max(10, close.Left - textLeft - LogicalToDeviceUnits(2)), Height);
        using (var titleFont = Ui.Font(9f, _active ? FontStyle.Bold : FontStyle.Regular))
        {
            var color = _active ? Palette.Cream : (_hover ? Color.FromArgb(0xd2, 0xd9, 0xd4) : Palette.Muted);
            TextRenderer.DrawText(
                g, _caption, titleFont, textRect, color,
                TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
        }

        // Close button
        if (_hoverClose || _active)
        {
            if (_hoverClose)
            {
                using var hoverPath = Gfx.RoundRect(close, LogicalToDeviceUnits(6));
                using var hoverBrush = new SolidBrush(Palette.Hover);
                g.FillPath(hoverBrush, hoverPath);
            }
            using var closeFont = new Font(Ui.IconFamily, 7f, FontStyle.Regular, GraphicsUnit.Point);
            using var closeBrush = new SolidBrush(_hoverClose ? Palette.Cream : Palette.Dim);
            using var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip };
            g.DrawString("\uE8BB", closeFont, closeBrush, new RectangleF(close.X, close.Y - 0.5f, close.Width, close.Height), sf);
        }
    }
}

/// <summary>One blocked-request row in the privacy report.</summary>
internal sealed class EventRow : Control
{
    private readonly BlockedEvent _ev;
    private readonly Color _tone;

    public EventRow(BlockedEvent ev)
    {
        _ev = ev;
        _tone = Ui.ToneFor(ev.Category);
        SetStyle(
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint |
            ControlStyles.UserPaint | ControlStyles.ResizeRedraw,
            true);
        BackColor = Palette.Panel;
        Height = 42;
        TabStop = false;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        var circle = new RectangleF(2, (Height - 24) / 2f, 24, 24);
        using (var bg = new SolidBrush(Color.FromArgb(38, _tone))) g.FillEllipse(bg, circle);
        var letter = string.IsNullOrEmpty(_ev.Tracker) ? "?" : _ev.Tracker[..1];
        using (var initialFont = Ui.Font(8.5f, FontStyle.Bold))
        using (var initialBrush = new SolidBrush(_tone))
        using (var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip })
        {
            g.DrawString(letter, initialFont, initialBrush, circle, sf);
        }

        var left = LogicalToDeviceUnits(36);
        var right = Width - LogicalToDeviceUnits(62);
        using (var nameFont = Ui.Font(9.5f, FontStyle.Bold))
        {
            TextRenderer.DrawText(
                g, _ev.Tracker, nameFont, new Rectangle(left, LogicalToDeviceUnits(4), Math.Max(20, right - left), LogicalToDeviceUnits(18)),
                Palette.Cream, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
        }
        using (var subFont = Ui.Font(7.75f))
        {
            var sub = string.IsNullOrEmpty(_ev.PageHost) ? _ev.Category : $"{_ev.Category} · {_ev.PageHost}";
            TextRenderer.DrawText(
                g, sub, subFont, new Rectangle(left, LogicalToDeviceUnits(21), Math.Max(20, right - left), LogicalToDeviceUnits(16)),
                Palette.Muted, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
        }
        using (var tagFont = Ui.Font(7.5f, FontStyle.Bold))
        {
            TextRenderer.DrawText(
                g, "Blocked", tagFont, new Rectangle(Width - LogicalToDeviceUnits(60), 0, LogicalToDeviceUnits(58), Height),
                Palette.Mist, TextFormatFlags.Right | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine);
        }
    }
}

/// <summary>
/// Address bar: lock/search glyph, borderless text box and placeholder. Enter
/// raises Submitted; Escape raises Cancelled.
/// </summary>
internal sealed class AddressBox : Control
{
    private readonly TextBox _input = new()
    {
        BorderStyle = BorderStyle.None,
        BackColor = Palette.Field,
        ForeColor = Palette.Cream,
        Font = Ui.Font(10.5f),
        PlaceholderText = "Search privately or enter an address",
        AutoCompleteMode = AutoCompleteMode.None,
        AutoCompleteSource = AutoCompleteSource.None,
        ShortcutsEnabled = true,
    };
    private bool _focused;

    public event EventHandler? Submitted;
    public event EventHandler? Cancelled;

    public string Value
    {
        get => _input.Text;
        set
        {
            var next = value ?? "";
            if (_input.Text == next) return;
            _input.Text = next;
            _input.SelectionStart = 0;
            Invalidate();
        }
    }

    public bool InputFocused => _input.Focused;

    public AddressBox()
    {
        SetStyle(
            ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint |
            ControlStyles.UserPaint | ControlStyles.ResizeRedraw,
            true);
        BackColor = Palette.Bar;
        TabStop = false;
        Size = new Size(400, 34);
        Controls.Add(_input);

        _input.GotFocus += (_, _) => { _focused = true; Invalidate(); };
        _input.LostFocus += (_, _) => { _focused = false; Invalidate(); };
        _input.TextChanged += (_, _) => Invalidate();
        _input.KeyDown += (_, e) =>
        {
            if (e.KeyCode == Keys.Enter)
            {
                e.SuppressKeyPress = true;
                Submitted?.Invoke(this, EventArgs.Empty);
            }
            else if (e.KeyCode == Keys.Escape)
            {
                e.SuppressKeyPress = true;
                Cancelled?.Invoke(this, EventArgs.Empty);
            }
        };
        LayoutInput();
    }

    public void FocusInput()
    {
        _input.Focus();
        _input.SelectAll();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        LayoutInput();
    }

    private void LayoutInput()
    {
        var padLeft = LogicalToDeviceUnits(38);
        var padRight = LogicalToDeviceUnits(10);
        var h = _input.PreferredHeight;
        _input.SetBounds(padLeft, Math.Max(0, (Height - h) / 2), Math.Max(40, Width - padLeft - padRight), h);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        var rect = new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f);
        using (var path = Gfx.RoundRect(rect, LogicalToDeviceUnits(9)))
        using (var bg = new SolidBrush(Palette.Field))
        using (var pen = new Pen(_focused ? Palette.Lime : Palette.Line, 1f))
        {
            g.FillPath(bg, path);
            g.DrawPath(pen, path);
        }

        var glyph = string.IsNullOrEmpty(_input.Text) ? "\uE721" : "\uE72E";
        using var font = new Font(Ui.IconFamily, 9f, FontStyle.Regular, GraphicsUnit.Point);
        using var brush = new SolidBrush(_focused ? Palette.Lime : Palette.Muted);
        using var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoClip };
        g.DrawString(glyph, font, brush, new RectangleF(2, 0, LogicalToDeviceUnits(34), Height), sf);
    }
}
