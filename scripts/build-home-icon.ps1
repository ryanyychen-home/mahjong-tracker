# Rebuild the iPhone Home Screen icon on Windows using the bundled Huninn font.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$projectRoot = Split-Path -Parent $PSScriptRoot
$fonts = [System.Drawing.Text.PrivateFontCollection]::new()
$fonts.AddFontFile((Join-Path $projectRoot 'public/Huninn-Regular.ttf'))
$image = [System.Drawing.Bitmap]::new(180, 180)
$canvas = [System.Drawing.Graphics]::FromImage($image)
$glyph = [System.Drawing.Bitmap]::new(256, 256)
$graphics = [System.Drawing.Graphics]::FromImage($glyph)
$font = [System.Drawing.Font]::new($fonts.Families[0], 132, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#17603F'))
try {
    $canvas.Clear([System.Drawing.ColorTranslator]::FromHtml('#CEE9DA'))
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $graphics.DrawString('發', $font, $brush, 0, 0)
    $left = 256; $top = 256; $right = -1; $bottom = -1
    $weight = 0.0; $inkX = 0.0; $inkY = 0.0
    for ($row = 0; $row -lt 256; $row++) {
        for ($column = 0; $column -lt 256; $column++) {
            $alpha = $glyph.GetPixel($column, $row).A
            if ($alpha -gt 0) {
                $left = [Math]::Min($left, $column)
                $right = [Math]::Max($right, $column)
                $top = [Math]::Min($top, $row)
                $bottom = [Math]::Max($bottom, $row)
                $weight += $alpha
                $inkX += $column * $alpha
                $inkY += $row * $alpha
            }
        }
    }
    if ($weight -eq 0) { throw 'The icon character could not be rendered.' }
    $width = $right - $left + 1
    $height = $bottom - $top + 1
    $destination = [System.Drawing.Rectangle]::new(
        [int][Math]::Round(89.5 - ($inkX / $weight - $left)),
        [int][Math]::Round(89.5 - ($inkY / $weight - $top)),
        $width, $height
    )
    $canvas.DrawImage($glyph, $destination, $left, $top, $width, $height, [System.Drawing.GraphicsUnit]::Pixel)
    $image.Save((Join-Path $projectRoot 'public/apple-touch-icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
}
finally {
    $brush.Dispose()
    $font.Dispose()
    $graphics.Dispose()
    $glyph.Dispose()
    $canvas.Dispose()
    $image.Dispose()
    $fonts.Dispose()
}
