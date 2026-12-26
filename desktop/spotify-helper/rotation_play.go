package main

import (
	"strconv"
	"strings"
)

// The main landmark excludes the old playlist's persistent transport controls.
func spotifyPlayScript(pid uint32, hwnd uintptr, name string) string {
	return `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$p=Get-Process -Id ` + strconv.FormatUint(uint64(pid), 10) + `
if ([IO.Path]::GetFileName($p.Path) -ine 'Spotify.exe') { exit 2 }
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
 foreach ($e in $root.FindAll($scope,[System.Windows.Automation.Condition]::TrueCondition)) {
  if ($e.Current.IsOffscreen) { continue }
  $role=$e.GetCurrentPropertyValue($A::AriaRoleProperty)
  if ($role -eq 'main' -or ($e.Current.Name -ieq 'Main' -and $e.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button)) { return $e }
 }
 return $null
}
Add-Type -Namespace Osg -Name Native -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);'
$until=[DateTime]::UtcNow.AddSeconds(25)
do {
 $area=MainArea
 if ($area -ne $null) {
  $onPage=$area.FindAll($scope,[System.Windows.Automation.PropertyCondition]::new($A::NameProperty,$name,$ic)).Count -gt 0
  if ($onPage) {
   if ((Usable ($area.FindAll($scope,(Named ('Pause '+$name)))) $area 1) -ne $null) { exit 0 }
   $target=Usable ($area.FindAll($scope,(Named ('Play '+$name)))) $area 1
   if ($target -eq $null) { $target=Usable ($area.FindAll($scope,(Named 'Play'))) $area 40 }
   if ($target -ne $null) {
    try {
     $target.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
     exit 0
    } catch {
     [void][Osg.Native]::SetForegroundWindow($hwnd)
     if ([Osg.Native]::GetForegroundWindow() -ne $hwnd) { exit 4 }
     if ($target.Current.IsOffscreen -or -not $target.Current.IsEnabled) { continue }
     $r=$target.Current.BoundingRectangle
     if ($r.Width -le 0 -or $r.Height -le 0) { continue }
     [void][Osg.Native]::SetCursorPos([int]($r.Left+$r.Width/2),[int]($r.Top+$r.Height/2))
     [Osg.Native]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
     [Osg.Native]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
     exit 0
    }
   }
  }
 }
 Start-Sleep -Milliseconds 400
} while ([DateTime]::UtcNow -lt $until)
exit 3
`
}
