package main

import (
	"encoding/base64"
	"encoding/binary"
	"os"
	"strconv"
	"unicode/utf16"
)

func mediaReaderScript() string {
	return `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + `1' })[0]
function Await($op,$type) {
 $t=$asTask.MakeGenericMethod($type).Invoke($null,@($op))
 [void]$t.Wait(8000)
 if (-not $t.IsCompleted) { throw 'timeout' }
 $t.Result
}
$managerType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$propertiesType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$owner=` + strconv.Itoa(os.Getpid()) + `
# Ask Windows for its playback list once and keep it: a new request on every
# reading overloads Windows' Now Playing service. Renewed after a failure.
$mgr=$null
$reads=0
while ($true) {
 if (-not (Get-Process -Id $owner -ErrorAction SilentlyContinue)) { exit 0 }
 $rows=@()
 $readerError=""
 try {
  if ($mgr -eq $null -or $reads -ge 200) { $mgr=Await ($managerType::RequestAsync()) $managerType; $reads=0 }
  $reads++
  foreach ($s in $mgr.GetSessions()) {
   $app=[string]$s.SourceAppUserModelId
   if ($app -notmatch '(?i)spotify|tidal|wimpmusic|applemusic|apple music' -or $app -match '(?i)chrome|msedge|firefox|brave|opera|vivaldi') { continue }
  try {
   $properties=Await ($s.TryGetMediaPropertiesAsync()) $propertiesType
   $i=$s.GetPlaybackInfo()
   $t=$s.GetTimelineProperties()
   $rows+=@{app=[string]$s.SourceAppUserModelId;title=[string]$properties.Title;artist=[string]$properties.Artist;status=[int]$i.PlaybackStatus;position=[double]$t.Position.TotalMilliseconds;duration=[double]($t.EndTime-$t.StartTime).TotalMilliseconds}
  } catch { $readerError="Windows could not read desktop playback. Retrying automatically."; $mgr=$null }
  }
 } catch { $readerError="Windows could not read desktop playback. Retrying automatically."; $mgr=$null }
 # Classic iTunes is not in Windows' playback list; read its own interface, only while it is open.
 try {
  if (Get-Process -Name iTunes -ErrorAction SilentlyContinue) {
   $itunes=New-Object -ComObject iTunes.Application
   try {
    $song=$itunes.CurrentTrack
    if ($song -ne $null) {
     $state=5
     if ([int]$itunes.PlayerState -eq 1) { $state=4 }
     $rows+=@{app='iTunes';title=[string]$song.Name;artist=[string]$song.Artist;status=$state;position=[double]$itunes.PlayerPosition*1000;duration=[double]$song.Duration*1000}
    }
   } finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($itunes) }
  }
 } catch { }
 $json=ConvertTo-Json -Compress -Depth 4 -InputObject @{sessions=@($rows);error=$readerError}
 [Console]::Out.WriteLine([regex]::Replace($json,'[^\x20-\x7e]',{param($m) '\u{0:x4}' -f [int][char]$m.Value}))
 Start-Sleep -Seconds 3
}
`
}

func mediaReaderArguments() []string {
	units := utf16.Encode([]rune(mediaReaderScript()))
	raw := make([]byte, 2*len(units))
	for i, u := range units {
		binary.LittleEndian.PutUint16(raw[2*i:], u)
	}
	return []string{"-MTA", "-NoProfile", "-NonInteractive", "-EncodedCommand", base64.StdEncoding.EncodeToString(raw)}
}
