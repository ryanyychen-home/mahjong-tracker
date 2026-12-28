# Rebuild the committed sharing image on Windows using the site's bundled font.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$projectRoot = Split-Path -Parent $PSScriptRoot
$fonts = [System.Drawing.Text.PrivateFontCollection]::new()
$fonts.AddFontFile((Join-Path $projectRoot 'assets/fonts/Huninn-Regular.ttf'))
$image = [System.Drawing.Bitmap]::new(1200, 630)
$canvas = [System.Drawing.Graphics]::FromImage($image)
$canvas.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$canvas.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

function Draw-Text($text, $size, $color, $x, $y) {
    $font = [System.Drawing.Font]::new($fonts.Families[0], $size, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($color))
    try { $canvas.DrawString($text, $font, $brush, [single]$x, [single]$y) }
    finally { $font.Dispose(); $brush.Dispose() }
}

function Draw-Panel($color, $x, $y, $width, $height, $radius) {
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($color))
    $diameter = $radius * 2
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc(($x + $width - $diameter), $y, $diameter, $diameter, 270, 90)
    $path.AddArc(($x + $width - $diameter), ($y + $height - $diameter), $diameter, $diameter, 0, 90)
    $path.AddArc($x, ($y + $height - $diameter), $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    try { $canvas.FillPath($brush, $path) }
    finally { $path.Dispose(); $brush.Dispose() }
}

function Draw-CenteredGlyph($text, $size, $color, $x, $y, $width, $height) {
    $glyph = [System.Drawing.Bitmap]::new(256, 256)
    $graphics = [System.Drawing.Graphics]::FromImage($glyph)
    $font = [System.Drawing.Font]::new($fonts.Families[0], $size, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($color))
    try {
        $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
        $graphics.DrawString($text, $font, $brush, 0, 0)
        # Balance the visible ink, excluding the font's side bearings and line padding.
        $left = 256; $top = 256; $right = -1; $bottom = -1
        $inkWeight = 0.0; $inkX = 0.0; $inkY = 0.0
        for ($row = 0; $row -lt 256; $row++) {
            for ($column = 0; $column -lt 256; $column++) {
                $alpha = $glyph.GetPixel($column, $row).A
                if ($alpha -gt 0) {
                    $inkWeight += $alpha
                    $inkX += $column * $alpha
                    $inkY += $row * $alpha
                    $left = [Math]::Min($left, $column)
                    $right = [Math]::Max($right, $column)
                    $top = [Math]::Min($top, $row)
                    $bottom = [Math]::Max($bottom, $row)
                }
            }
        }
        if ($right -lt $left) { throw 'The tile character could not be rendered.' }
        $inkWidth = $right - $left + 1
        $inkHeight = $bottom - $top + 1
        $target = [System.Drawing.Rectangle]::new(
            [int][Math]::Round($x + ($width - 1) / 2 - ($inkX / $inkWeight - $left)),
            [int][Math]::Round($y + ($height - 1) / 2 - ($inkY / $inkWeight - $top)),
            $inkWidth, $inkHeight
        )
        $canvas.DrawImage($glyph, $target, $left, $top, $inkWidth, $inkHeight, [System.Drawing.GraphicsUnit]::Pixel)
    }
    finally {
        $brush.Dispose()
        $font.Dispose()
        $graphics.Dispose()
        $glyph.Dispose()
    }
}

function Draw-Tagline {
    $format = [System.Drawing.StringFormat]::GenericTypographic
    $cursorX = 294.0
    $baseline = 380.0
    $segments = @(
        @('有', 48, '#624780'),
        @('胡', 62, '#17603F'),
        @('同享、有', 48, '#624780'),
        @('槍', 62, '#AB2945'),
        @('同擔', 48, '#624780')
    )
    try {
        foreach ($segment in $segments) {
            $font = [System.Drawing.Font]::new($fonts.Families[0], $segment[1], [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
            $brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($segment[2]))
            try {
                $ascent = $font.Size * $font.FontFamily.GetCellAscent($font.Style) / $font.FontFamily.GetEmHeight($font.Style)
                $position = [System.Drawing.PointF]::new([single]$cursorX, [single]($baseline - $ascent))
                $canvas.DrawString($segment[0], $font, $brush, $position, $format)
                $cursorX += $canvas.MeasureString($segment[0], $font, [System.Drawing.PointF]::new(0, 0), $format).Width
            }
            finally { $font.Dispose(); $brush.Dispose() }
        }
    }
    finally { $format.Dispose() }
}

try {
    $canvas.Clear([System.Drawing.ColorTranslator]::FromHtml('#E5F4EB'))
    Draw-Panel '#D3E7DC' 40 40 1120 550 36
    Draw-Panel '#F6FBF8' 52 52 1096 526 30
    Draw-Panel '#BFD6C9' 100 164 148 164 22
    Draw-Panel '#CEE9DA' 100 154 148 164 22
    Draw-CenteredGlyph '發' 96 '#17603F' 100 154 148 164
    Draw-Text 'Pei了U來 麻將館' 66 '#39423F' 282 162
    Draw-Text '24小時服務' 28 '#66716E' 290 248
    Draw-Tagline
    Draw-Text '牌局紀錄  ·  排行走勢  ·  付款分帳' 29 '#66716E' 288 410
    Draw-Text 'mahjong.uuchen.dev' 25 '#66716E' 288 493
    $image.Save((Join-Path $projectRoot 'public/share-preview-v1.png'), [System.Drawing.Imaging.ImageFormat]::Png)
}
finally {
    $canvas.Dispose()
    $image.Dispose()
    $fonts.Dispose()
}
