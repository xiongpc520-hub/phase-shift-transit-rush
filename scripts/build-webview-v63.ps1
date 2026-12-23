$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$release=Join-Path $root 'release\PhaseShift-V6.3-Windows-x64';[IO.Directory]::CreateDirectory($release)|Out-Null
$cache=Join-Path $root '.runtime-cache';[IO.Directory]::CreateDirectory($cache)|Out-Null
$zip=Join-Path $cache 'microsoft.web.webview2.1.0.4402.50.nupkg'
if(!(Test-Path -LiteralPath $zip)){Invoke-WebRequest -UseBasicParsing 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg' -OutFile $zip}
$inputZip=[IO.File]::OpenRead($zip);$hasher=[Security.Cryptography.SHA256]::Create()
try{$actual=[BitConverter]::ToString($hasher.ComputeHash($inputZip)).Replace('-','')}finally{$inputZip.Dispose();$hasher.Dispose()}
if($actual -ne 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'){throw 'SDK digest mismatch'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z=[IO.Compression.ZipFile]::OpenRead($zip)
$license=Join-Path $release 'licenses';[IO.Directory]::CreateDirectory($license)|Out-Null
try{foreach($item in @('lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt')){
 $out=if($item -eq 'LICENSE.txt'){Join-Path $license 'Microsoft-WebView2-SDK.txt'}else{Join-Path $release ([IO.Path]::GetFileName($item))}
 [IO.Compression.ZipFileExtensions]::ExtractToFile($z.GetEntry($item),$out,$true)
}}finally{$z.Dispose()}
$icon=Join-Path $release 'phase-shift.ico';& (Join-Path $root 'scripts\make-icon.ps1') -Destination $icon
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe=Join-Path $release 'PhaseShift.exe'
& $csc /nologo /target:winexe /platform:x64 /optimize+ /utf8output ('/out:'+$exe) ('/win32icon:'+$icon) ('/win32manifest:'+(Join-Path $root 'desktop\PhaseShift.manifest')) ('/resource:'+(Join-Path $root 'desktop\probe-settings.js')+',PhaseShift.SettingsProbe.js') ('/resource:'+(Join-Path $root 'scripts\flicker-probe\input.js')+',PhaseShift.SimInput.js') ('/resource:'+(Join-Path $root 'desktop\probe-language.js')+',PhaseShift.LanguageProbe.js') /reference:System.dll /reference:System.Core.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll ('/reference:'+(Join-Path $release 'Microsoft.Web.WebView2.Core.dll')) ('/reference:'+(Join-Path $release 'Microsoft.Web.WebView2.WinForms.dll')) (Join-Path $root 'desktop\PhaseShift.cs') (Join-Path $root 'desktop\ProfileFolders.cs') (Join-Path $root 'desktop\CompositorCheck.cs') (Join-Path $root 'desktop\LanguageProbe.cs')
if($LASTEXITCODE -ne 0){throw 'Windows host compile failed'}
$distRoot=(Resolve-Path -LiteralPath (Join-Path $root 'dist')).Path
$targetDist=Join-Path $release 'game'
[IO.Directory]::CreateDirectory($targetDist)|Out-Null
foreach($f in Get-ChildItem -LiteralPath $distRoot -Recurse -File){
 $n=$f.FullName.Substring($distRoot.Length+1);$dest=Join-Path $targetDist $n
 [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))|Out-Null
 Copy-Item -LiteralPath $f.FullName -Destination $dest -Force
}
$assets=Join-Path $targetDist 'assets';$retired=Join-Path $cache 'retired-web-assets';[IO.Directory]::CreateDirectory($retired)|Out-Null
if(Test-Path -LiteralPath $assets){foreach($f in Get-ChildItem -LiteralPath $assets -File){if($f.Name -match '^index-[A-Za-z0-9_-]+\.(js|css)$' -and !(Test-Path -LiteralPath (Join-Path (Join-Path $distRoot 'assets') $f.Name))){Move-Item -LiteralPath $f.FullName -Destination (Join-Path $retired ($f.Name+'.'+[Guid]::NewGuid().ToString('N')))}}}
Copy-Item -LiteralPath (Join-Path $root 'node_modules\three\LICENSE') -Destination (Join-Path $license 'threejs-MIT.txt') -Force
Copy-Item -LiteralPath (Join-Path $root 'desktop\PLAY-WINDOWS.txt') -Destination (Join-Path $release 'PLAY.txt') -Force
# Windows maintains the evergreen runtime. No browser installer runs or ships with this build.
Copy-Item -LiteralPath (Join-Path $root 'desktop\DISTRIBUTION.txt') -Destination $release -Force

# Staging never retargets any shortcut. Use promote-v63 only after QA.
Write-Output ('Staged, shortcut unchanged: '+$exe)
