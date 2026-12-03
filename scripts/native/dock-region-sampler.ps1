# Samples the native state of the smoke instance's Dock windows frame by frame.
#
#   powershell -ExecutionPolicy Bypass -File scripts/native/dock-region-sampler.ps1 `
#       -ProcessId <flank.exe pid> -Seconds 8 -Out <jsonl path> [-Shots <dir> -ShotEveryMs 120]
#
# One JSON line per window whenever something changed (region box, visibility,
# style bits, DWM border color, window rect) plus a heartbeat every 500ms, so
# the result shows exactly when and how often the region moved.
param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][int]$Seconds,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Shots = "",
  [int]$ShotEveryMs = 120
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class FlankNative {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowRgn(IntPtr hWnd, IntPtr hRgn);
  [DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
  [DllImport("gdi32.dll")] public static extern int GetRgnBox(IntPtr hRgn, out RECT r);
  [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int index);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attribute, out int value, int size);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
  public static IntPtr[] WindowsOf(uint pid) {
    var found = new System.Collections.Generic.List<IntPtr>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) found.Add(h); return true; }, IntPtr.Zero);
    return found.ToArray();
  }
  public static int RegionType(IntPtr h, out RECT box) {
    box = new RECT();
    IntPtr rgn = CreateRectRgn(0, 0, 0, 0);
    int type = GetWindowRgn(h, rgn);
    if (type != 0) GetRgnBox(rgn, out box);
    DeleteObject(rgn);
    return type;
  }
}
"@

# Physical pixels everywhere, whatever the monitor's scale factor is.
[void][FlankNative]::SetProcessDpiAwarenessContext([IntPtr](-4))

$windows = @{}
foreach ($handle in [FlankNative]::WindowsOf([uint32]$ProcessId)) {
  $title = [FlankNative]::Title($handle)
  if ($title -eq "Flank Dock") { $windows["dock"] = $handle }
  if ($title -eq "Flank Panel") { $windows["panel"] = $handle }
}
if (-not $windows.ContainsKey("dock") -or -not $windows.ContainsKey("panel")) {
  Write-Error "Dock/Panel windows of pid $ProcessId not found (found: $($windows.Keys -join ',')). Is the smoke instance running?"
  exit 2
}

$WS_CAPTION = 0x00C00000; $WS_BORDER = 0x00800000; $WS_DLGFRAME = 0x00400000; $WS_THICKFRAME = 0x00040000
$DWMWA_BORDER_COLOR = 34
$writer = [System.IO.StreamWriter]::new($Out, $false, [System.Text.UTF8Encoding]::new($false))
$clock = [Diagnostics.Stopwatch]::StartNew()
# Wall-clock anchor so the driver's phase timestamps can be mapped onto `t`.
$writer.WriteLine((@{ t = 0; wall = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress))
$last = @{}
$lastHeartbeat = -1000.0
$lastShot = -10000.0
$shotIndex = 0
if ($Shots) { New-Item -ItemType Directory -Force -Path $Shots | Out-Null }

function Sample([string]$name, [IntPtr]$handle) {
  $box = New-Object FlankNative+RECT
  $type = [FlankNative]::RegionType($handle, [ref]$box)
  $rect = New-Object FlankNative+RECT
  [void][FlankNative]::GetWindowRect($handle, [ref]$rect)
  $style = [int64][FlankNative]::GetWindowLongPtr($handle, -16)
  $border = 0
  # A failing HRESULT means the build does not expose the attribute; report it rather than guess.
  $borderHr = [FlankNative]::DwmGetWindowAttribute($handle, $DWMWA_BORDER_COLOR, [ref]$border, 4)
  [ordered]@{
    t = [math]::Round($clock.Elapsed.TotalMilliseconds, 1)
    win = $name
    visible = [bool][FlankNative]::IsWindowVisible($handle)
    rgnType = $type
    rgn = $(if ($type -gt 0) { @($box.Left, $box.Top, $box.Right, $box.Bottom) } else { $null })
    rect = @($rect.Left, $rect.Top, $rect.Right, $rect.Bottom)
    caption = [bool]($style -band ($WS_CAPTION -bor $WS_BORDER -bor $WS_DLGFRAME -bor $WS_THICKFRAME))
    borderNone = ($border -eq -2)
    borderHr = $borderHr
  }
}

function Row($sample, [bool]$forceHeartbeat = $false) {
  $key = "$($sample.visible)|$($sample.rgnType)|$($sample.rgn -join ',')|$($sample.rect -join ',')|$($sample.caption)|$($sample.borderNone)|$($sample.borderHr)"
  if ($last[$sample.win] -ne $key -or $forceHeartbeat) {
    $writer.WriteLine(($sample | ConvertTo-Json -Compress))
    $last[$sample.win] = $key
  }
}

try {
  while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
    $now = $clock.Elapsed.TotalMilliseconds
    $heartbeatDue = ($now - $lastHeartbeat) -gt 500
    $samples = @{}
    foreach ($name in $windows.Keys) {
      $sample = Sample $name $windows[$name]
      $samples[$name] = $sample
      Row $sample $heartbeatDue
    }
    if ($heartbeatDue) { $lastHeartbeat = $now }
    if ($Shots -and $now - $lastShot -ge $ShotEveryMs -and $samples["dock"].visible) {
      $lastShot = $now
      $dock = $samples["dock"].rect; $panel = $samples["panel"].rect
      $left = [math]::Min($dock[0], $panel[0]) - 24; $top = [math]::Min($dock[1], $panel[1]) - 24
      $right = [math]::Max($dock[2], $panel[2]) + 24; $bottom = [math]::Max($dock[3], $panel[3]) + 24
      $width = $right - $left; $height = $bottom - $top
      $bitmap = [System.Drawing.Bitmap]::new($width, $height)
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.CopyFromScreen($left, $top, 0, 0, [System.Drawing.Size]::new($width, $height))
        $bitmap.Save((Join-Path $Shots ("shot-{0:d4}-{1}.png" -f $shotIndex, [int]$now)), [System.Drawing.Imaging.ImageFormat]::Png)
        $shotIndex++
      } catch {
        Write-Warning "Skipping desktop screenshots (desktop unavailable: $($_.Exception.Message))"
        $Shots = ""
      } finally {
        $graphics.Dispose(); $bitmap.Dispose()
      }
    }
    Start-Sleep -Milliseconds 8
  }
} finally {
  $writer.Dispose()
}
Write-Output "sampled $Seconds s into $Out ($shotIndex screenshots)"
