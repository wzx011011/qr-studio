# 生成 tabBar 图标(81x81 PNG,灰/蓝两态)
Add-Type -AssemblyName System.Drawing
$dir = 'E:\ai\qr-studio\miniprogram\images\tab'
$gray = [System.Drawing.Color]::FromArgb(255, 154, 160, 168)
$blue = [System.Drawing.Color]::FromArgb(255, 76, 110, 245)

function Draw-QR($g, $c) {
  $brush = New-Object System.Drawing.SolidBrush($c)
  $g.FillRectangle($brush, 10, 10, 22, 22)
  $g.FillRectangle($brush, 49, 10, 22, 22)
  $g.FillRectangle($brush, 10, 49, 22, 22)
  $g.FillRectangle($brush, 49, 49, 9, 9)
  $g.FillRectangle($brush, 62, 49, 9, 9)
  $g.FillRectangle($brush, 49, 62, 9, 9)
  $g.FillRectangle($brush, 62, 62, 9, 9)
}

function Draw-Scan($g, $c) {
  $pen = New-Object System.Drawing.Pen($c, 7)
  $brush = New-Object System.Drawing.SolidBrush($c)
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  $g.DrawArc($pen, 10, 10, 24, 24, 180, 90)
  $g.DrawArc($pen, 47, 10, 24, 24, 270, 90)
  $g.DrawArc($pen, 47, 47, 24, 24, 0, 90)
  $g.DrawArc($pen, 10, 47, 24, 24, 90, 90)
  $g.FillRectangle($brush, 22, 37, 37, 7)
}

function Draw-Me($g, $c) {
  $brush = New-Object System.Drawing.SolidBrush($c)
  $g.FillEllipse($brush, 26, 12, 29, 29)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddEllipse(12, 46, 57, 50)
  $g.FillPath($brush, $path)
}

foreach ($name in @('gen', 'scan', 'me')) {
  foreach ($state in @('off', 'on')) {
    $c = if ($state -eq 'on') { $blue } else { $gray }
    $bmp = New-Object System.Drawing.Bitmap(81, 81)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::Transparent)
    if ($name -eq 'gen') { Draw-QR $g $c }
    elseif ($name -eq 'scan') { Draw-Scan $g $c }
    else { Draw-Me $g $c }
    $g.Dispose()
    $bmp.Save("$dir\$name-$state.png", [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
  }
}
Write-Output 'icons done'
