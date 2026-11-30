param([Parameter(Mandatory=$true)][long]$WindowHandle,[Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SpectorWindowIcon {
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam);
  [DllImport("user32.dll", EntryPoint="GetClassLongPtrW")] public static extern IntPtr GetClassLongPtr(IntPtr hwnd, int index);
}
'@
$handle=[SpectorWindowIcon]::SendMessage([IntPtr]$WindowHandle,0x007F,[IntPtr]1,[IntPtr]::Zero)
if ($handle -eq [IntPtr]::Zero) { $handle=[SpectorWindowIcon]::GetClassLongPtr([IntPtr]$WindowHandle,-14) }
if ($handle -eq [IntPtr]::Zero) { throw 'The running window has no native Windows icon.' }
$icon=[System.Drawing.Icon]::FromHandle($handle)
$bitmap=$icon.ToBitmap()
try { $bitmap.Save($OutputPath,[System.Drawing.Imaging.ImageFormat]::Png) } finally { $bitmap.Dispose() }
Write-Output 'Verified native Windows icon handle.'
