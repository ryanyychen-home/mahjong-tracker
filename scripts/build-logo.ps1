# Export the approved tile artwork without its surrounding blue background.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$projectRoot = Split-Path -Parent $PSScriptRoot
$source = [System.Drawing.Bitmap]::new((Join-Path $projectRoot 'assets/brand/tile-source.png'))
$tile = [System.Drawing.Bitmap]::new(1152, 1152)
$canvas = [System.Drawing.Graphics]::FromImage($tile)
$outline = [System.Drawing.Drawing2D.GraphicsPath]::new()
try {
    $canvas.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    # Match the source silhouette, including the thicker blue lower edge.
    $outline.AddArc(9, 0, 368, 368, 180, 90)
    $outline.AddArc(776, 0, 368, 368, 270, 90)
    $outline.AddArc(828, 836, 316, 316, 0, 90)
    $outline.AddArc(9, 836, 316, 316, 90, 90)
    $outline.CloseFigure()
    $brush = [System.Drawing.TextureBrush]::new($source)
    try {
        $brush.TranslateTransform(-50, -68)
        $canvas.FillPath($brush, $outline)
    }
    finally { $brush.Dispose() }

    $exports = @{
        'logo.png' = 256
        'favicon-16.png' = 16
        'favicon-32.png' = 32
        'favicon-64.png' = 64
        'apple-touch-icon.png' = 180
        'apple-touch-icon-v2.png' = 180
    }
    foreach ($name in $exports.Keys) {
        $size = $exports[$name]
        $isAppleIcon = $name.StartsWith('apple-touch-icon')
        $format = if ($isAppleIcon) {
            [System.Drawing.Imaging.PixelFormat]::Format24bppRgb
        } else {
            [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
        }
        $image = [System.Drawing.Bitmap]::new($size, $size, $format)
        $graphics = [System.Drawing.Graphics]::FromImage($image)
        try {
            # Apple applies the Home Screen mask; supply a fully opaque square.
            if ($isAppleIcon) {
                $graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#FFF7EC'))
            }
            $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $graphics.DrawImage($tile, 0, 0, $size, $size)
            $image.Save((Join-Path $projectRoot "public/$name"), [System.Drawing.Imaging.ImageFormat]::Png)
        }
        finally {
            $graphics.Dispose()
            $image.Dispose()
        }
    }
}
finally {
    $outline.Dispose()
    $canvas.Dispose()
    $tile.Dispose()
    $source.Dispose()
}

# Keep the default ICO synchronized with the PNG favicon sizes.
& node (Join-Path $PSScriptRoot "build-favicon.js")
if ($LASTEXITCODE -ne 0) { throw "Favicon packaging failed" }
