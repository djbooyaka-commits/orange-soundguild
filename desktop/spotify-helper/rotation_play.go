package main

import (
	"strconv"
	"strings"
)

// The main landmark excludes the old playlist's persistent transport controls.
func spotifyPlayScript(pid uint32, hwnd uintptr, name string) string {
	return `
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
function Clean($m) { [regex]::Replace([string]$m,'[^\x20-\x7e]','?') }
function Log($m) { [Console]::Out.WriteLine('OSGLOG: '+(Clean $m)) }
try {
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$p=Get-Process -Id ` + strconv.FormatUint(uint64(pid), 10) + `
if ([IO.Path]::GetFileName($p.Path) -ine 'Spotify.exe') { throw 'The window found is not Spotify.exe' }
$hwnd=[IntPtr]` + strconv.FormatUint(uint64(hwnd), 10) + `
$root=[System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
$name='` + strings.ReplaceAll(name, "'", "''") + `'
$A=[System.Windows.Automation.AutomationElement]
$scope=[System.Windows.Automation.TreeScope]::Descendants
$ic=[System.Windows.Automation.PropertyConditionFlags]::IgnoreCase
$isButton=[System.Windows.Automation.PropertyCondition]::new($A::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
function Named($text) { [System.Windows.Automation.AndCondition]::new($isButton,[System.Windows.Automation.PropertyCondition]::new($A::NameProperty,$text,$ic)) }
function Usable($list,$area,$minWidth) {
 $bounds=$area.Current.BoundingRectangle
 $best=$null
 foreach ($b in $list) {
  $r=$b.Current.BoundingRectangle
  if (-not $b.Current.IsEnabled -or $b.Current.IsOffscreen -or $r.Width -lt $minWidth) { continue }
  if ($r.Left -lt $bounds.Left -or $r.Right -gt $bounds.Right -or $r.Top -lt $bounds.Top -or $r.Bottom -gt $bounds.Bottom) { continue }
  if ($best -eq $null -or $r.Top -lt $best.Current.BoundingRectangle.Top) { $best=$b }
 }
 $best
}
# Scope to Spotify's main landmark, never the sidebar or persistent playback bar.
function MainArea {
 # Filter in the provider: never enumerate every Spotify element in PowerShell.
 $main=[System.Windows.Automation.OrCondition]::new(
  [System.Windows.Automation.PropertyCondition]::new($A::NameProperty,'Main',$ic),
  [System.Windows.Automation.PropertyCondition]::new($A::AutomationIdProperty,'main',$ic),
  [System.Windows.Automation.PropertyCondition]::new($A::LocalizedControlTypeProperty,'main',$ic))
 $e=$root.FindFirst($scope,$main)
 if ($e -ne $null -and -not $e.Current.IsOffscreen) { return $e }
 return $null
}
Add-Type -Namespace Osg -Name Native -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);'
$area=$null
for ($attempt=0; $attempt -lt 6; $attempt++) {
 if ($attempt -gt 0) { Start-Sleep -Seconds 2 }
 $check=$attempt+1
 if ($area -eq $null) { $area=MainArea }
 if ($area -eq $null) { Log "check ${check}: Spotify main area not found" }
 if ($area -ne $null) {
  $onPage=$area.FindFirst($scope,[System.Windows.Automation.PropertyCondition]::new($A::NameProperty,$name,$ic)) -ne $null
  if (-not $onPage) { Log "check ${check}: playlist page not showing yet" }
  if ($onPage) {
   if ((Usable ($area.FindAll($scope,(Named ('Pause '+$name)))) $area 1) -ne $null) { Log "check ${check}: playlist already playing"; exit 0 }
   $target=Usable ($area.FindAll($scope,(Named ('Play '+$name)))) $area 1
   if ($target -eq $null) { $target=Usable ($area.FindAll($scope,(Named 'Play'))) $area 40 }
   if ($target -eq $null) { Log "check ${check}: playlist page showing, no Play button found on it" }
   if ($target -ne $null) {
    Log ("check ${check}: pressing button '"+$target.Current.Name+"'")
    try {
     $target.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
     exit 0
    } catch {
     Log ('button press refused ('+$_.Exception.Message+'); clicking it instead')
     [void][Osg.Native]::SetForegroundWindow($hwnd)
     if ([Osg.Native]::GetForegroundWindow() -ne $hwnd) { throw 'Spotify could not be brought to the foreground' }
     if ($target.Current.IsOffscreen -or -not $target.Current.IsEnabled) { throw 'Playlist Play button is no longer visible or enabled' }
     $r=$target.Current.BoundingRectangle
     if ($r.Width -le 0 -or $r.Height -le 0) { throw 'Playlist Play button has no clickable bounds' }
     [void][Osg.Native]::SetCursorPos([int]($r.Left+$r.Width/2),[int]($r.Top+$r.Height/2))
     [Osg.Native]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
     [Osg.Native]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
     exit 0
    }
   }
  }
 }
 # Some Spotify versions expose no main landmark. Only an EXACT playlist-named
 # control is safe outside it; never use the generic bottom transport Play button.
 if ($area -eq $null) {
  if ((Usable ($root.FindAll($scope,(Named ('Pause '+$name)))) $root 1) -ne $null) { Log "check ${check}: playlist already playing"; exit 0 }
  $exact=Usable ($root.FindAll($scope,(Named ('Play '+$name)))) $root 1
  if ($exact -ne $null) {
   Log "check ${check}: pressing the playlist's own Play button"
   $exact.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
   exit 0
  }
 }
}
# One bounded look at what Spotify shows, for the Helper's debug log only.
Log ('Spotify window title: '+$root.Current.Name)
if ($area -ne $null) {
 $seen=0
 foreach ($b in $area.FindAll($scope,$isButton)) {
  if ($seen -ge 25) { break }
  if ($b.Current.Name -ne '') { Log ('button on page: '+$b.Current.Name); $seen++ }
 }
} else {
 $doc=$root.FindFirst($scope,[System.Windows.Automation.PropertyCondition]::new($A::ControlTypeProperty,[System.Windows.Automation.ControlType]::Document))
 if ($doc -eq $null) { Log 'Spotify page content is not readable by Windows yet' } else { Log ('Spotify page: '+$doc.Current.Name) }
}
throw 'Could not find the selected playlist Play button after six checks'
} catch {
 [Console]::Out.WriteLine('OSGERR: '+(Clean $_.Exception.Message))
 exit 1
}
`
}

// The script reports its steps and one short reason on stdout; Windows' own
// start-up text never reaches the Helper window.
func parsePlayOutput(output string) (steps []string, reason string) {
	for _, line := range strings.Split(output, "\n") {
		line = strings.TrimSpace(line)
		if text, ok := strings.CutPrefix(line, "OSGLOG:"); ok {
			steps = append(steps, oneLine(text, 200))
		} else if text, ok := strings.CutPrefix(line, "OSGERR:"); ok {
			reason = oneLine(text, 140)
		}
	}
	return steps, reason
}
