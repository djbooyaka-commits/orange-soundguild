package main

import (
	"encoding/base64"
	"encoding/binary"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestMediaReaderUsesMTAAndPreservesScript(t *testing.T) {
	args := mediaReaderArguments()
	if len(args) != 5 || args[0] != "-MTA" || args[3] != "-EncodedCommand" {
		t.Fatalf("reader must use MTA and encoded script: %v", args)
	}
	raw, err := base64.StdEncoding.DecodeString(args[4])
	if err != nil {
		t.Fatal(err)
	}
	units := make([]uint16, len(raw)/2)
	for i := range units {
		units[i] = binary.LittleEndian.Uint16(raw[i*2:])
	}
	if string(utf16.Decode(units)) != mediaReaderScript() {
		t.Fatal("encoded command changed the script")
	}
}

func TestReaderTypeSurvivesConsecutiveSongReads(t *testing.T) {
	script := strings.ToLower(mediaReaderScript())
	// PowerShell variable names are case-insensitive: never assign a song to its lookup type.
	if strings.Count(script, "$propertiestype=") != 1 || !strings.Contains(script, "$properties=await ($s.trygetmediapropertiesasync()) $propertiestype") {
		t.Fatal("media property type must remain unchanged on every reading")
	}
	if strings.Contains(script, "$p=") || strings.Contains(script, "$m=") {
		t.Fatal("ambiguous case-only variable names returned")
	}
	if !strings.Contains(script, "$t.wait(8000)") || !strings.Contains(script, "error=$readererror") {
		t.Fatal("bounded reads must report failures instead of silently appearing paused")
	}
}

func TestReaderKeepsOneWindowsPlaybackConnection(t *testing.T) {
	script := mediaReaderScript()
	loop := strings.Index(script, "while ($true)")
	if loop < 0 || strings.Count(script, "RequestAsync()") != 1 || !strings.Contains(script[loop:], "if ($mgr -eq $null -or $reads -ge 200) { $mgr=Await ($managerType::RequestAsync())") {
		t.Fatal("the playback list must be requested once and reused between readings")
	}
	if strings.Count(script, "$mgr=$null }") != 2 || !strings.Contains(script, "Start-Sleep -Seconds 3") {
		t.Fatal("a failed reading must renew the connection, and readings stay 3 seconds apart")
	}
}
