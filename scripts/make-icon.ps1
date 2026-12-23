# Original geometric emblem: two offset parkour gates. No external image assets.
param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing
$images=@();$sizes=@(16,24,32,48,64,128,256)
foreach($w in $sizes){
  $bitmap=New-Object Drawing.Bitmap($w,$w)
  $g=[Drawing.Graphics]::FromImage($bitmap);$g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.ScaleTransform([single]($w/100.0),[single]($w/100.0))
  function Poly([string]$Color,[float[]]$Coords){
    $brush=New-Object Drawing.SolidBrush([Drawing.ColorTranslator]::FromHtml($Color))
    $pts=New-Object 'Drawing.PointF[]' ($Coords.Length/2)
    for($i=0;$i -lt $pts.Length;$i++){$pts[$i]=New-Object Drawing.PointF($Coords[$i*2],$Coords[$i*2+1])}
    $g.FillPolygon($brush,$pts);$brush.Dispose()
  }
  Poly '#0E1726' @(10,3,90,3,97,10,97,90,90,97,10,97,3,90,3,10)
  Poly '#59DCCB' @(14,66,37,22,65,22,58,34,45,34,26,70)
  Poly '#F5AF62' @(36,77,43,65,56,65,75,29,87,34,64,77)
  Poly '#EAF4F2' @(39,56,48,41,60,41,51,56)
  $ms=New-Object IO.MemoryStream;$bitmap.Save($ms,[Drawing.Imaging.ImageFormat]::Png);$images+=,($ms.ToArray())
  $ms.Dispose();$g.Dispose();$bitmap.Dispose()
}
$stream=[IO.File]::Create($Destination);$b=New-Object IO.BinaryWriter($stream)
$b.Write([uint16]0);$b.Write([uint16]1);$b.Write([uint16]$sizes.Length);$offset=6+16*$sizes.Length
for($i=0;$i -lt $sizes.Length;$i++){
 $w=if($sizes[$i] -eq 256){0}else{$sizes[$i]};$b.Write([byte]$w);$b.Write([byte]$w);$b.Write([byte]0);$b.Write([byte]0)
 $b.Write([uint16]1);$b.Write([uint16]32);$b.Write([uint32]$images[$i].Length);$b.Write([uint32]$offset);$offset+=$images[$i].Length
}
foreach($png in $images){$b.Write([byte[]]$png)}
$b.Dispose();$stream.Dispose()
