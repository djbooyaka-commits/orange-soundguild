import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Copy, Download, ExternalLink, Loader2, Monitor, Puzzle, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { createWebTrackerKey } from "@/lib/api/web-tracker.functions";
import { Button } from "@/components/ui/button";
import {
  isVersionBelow,
  roomWebPlayers,
  WEB_TRACKER_LATEST_VERSION,
  WEB_TRACKER_MIN_VERSION,
} from "@/lib/web-tracker";

type ExtensionStatus = { connected: boolean; username: string | null; version: string | null };

/**
 * One-click link between this account and the OSG Web Player Tracker browser extension.
 * The extension answers on this page, so the card always shows the member's next step.
 */
export function WebTrackerCard({ platforms }: { platforms: readonly (string | undefined)[] }) {
  const players = roomWebPlayers(platforms);
  const makeKey = useServerFn(createWebTrackerKey);
  const [status, setStatus] = useState<ExtensionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const updateAvailable = status ? isVersionBelow(status.version, WEB_TRACKER_LATEST_VERSION) : false;
  const updateRequired = status ? isVersionBelow(status.version, WEB_TRACKER_MIN_VERSION) : false;

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const d = event.data as { source?: string; type?: string; connected?: boolean; username?: string | null; version?: string; message?: string } | null;
      if (!d || d.source !== "osg-tracker-ext") return;
      if (d.type === "status") {
        setStatus({ connected: d.connected === true, username: d.username ?? null, version: d.version ?? null });
        setBusy(false);
      }
      if (d.type === "error") toast.error(d.message ?? "Could not connect the tracker");
    };
    window.addEventListener("message", onMessage);
    const ping = () => window.postMessage({ source: "osg-site", type: "ping" }, window.location.origin);
    ping();
    // The extension may finish loading after this card appears, or be installed in another tab.
    const timer = window.setInterval(ping, 3000);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearInterval(timer);
    };
  }, []);

  const connect = async () => {
    setBusy(true);
    try {
      const { key } = await makeKey();
      window.postMessage({ source: "osg-site", type: "connect", key }, window.location.origin);
      window.setTimeout(() => setBusy(false), 8000);
    } catch (e) {
      setBusy(false);
      toast.error(e instanceof Error ? e.message : "Could not connect the tracker");
    }
  };
  const copyHelperKey = async () => {
    try {
      const { key } = await makeKey();
      await navigator.clipboard.writeText(key);
      toast.success("Key copied. Paste it into the box at the top of the Helper.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not copy the key");
    }
  };
  const disconnect = () => window.postMessage({ source: "osg-site", type: "disconnect" }, window.location.origin);

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Puzzle className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">Web Player Tracker — no Last.fm needed</h2>
          <p className="text-sm text-muted-foreground">
            A small add-on for Chrome, Edge, Brave or Opera. It counts the songs you play on the Spotify, Apple Music, Tidal, YouTube and YouTube Music web players toward
            this room's matching playlists. No Start or Stop button to remember.
          </p>
        </div>
      </div>

      {updateAvailable && (
        <div className={`mt-4 rounded-lg border p-3 text-sm text-foreground ${updateRequired ? "border-destructive/40 bg-destructive/10" : "border-primary/40 bg-primary/10"}`}>
          <p className="font-medium">
            {updateRequired
              ? "Your tracker needs an update before it can earn points."
              : `Version ${WEB_TRACKER_LATEST_VERSION.join(".")} is available.`}
          </p>
          <p className="mt-1 text-muted-foreground">
            Download the new version, extract it over the old <strong>osg-web-tracker</strong> folder, then press the
            reload arrow on the tracker in <code className="rounded bg-muted px-1">chrome://extensions</code> and refresh
            your Spotify, Apple Music, Tidal, YouTube and YouTube Music tabs.
          </p>
          <Button asChild size="sm" className="mt-2">
            <a href="/downloads/osg-web-tracker.zip" download="osg-web-tracker.zip">
              <Download /> Download the update
            </a>
          </Button>
        </div>
      )}

      {status?.connected ? (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
            Connected{status.username ? ` as @${status.username}` : ""}. Click the tracker button in your browser toolbar and pick a playlist.
          </p>
          <div className="flex flex-wrap gap-2">
            {players.map((player) => (
              <Button asChild size="sm" key={player.name}>
                <a href={player.url} target="_blank" rel="noreferrer">
                  <ExternalLink /> Open {player.name} web player
                </a>
              </Button>
            ))}
            <Button size="sm" variant="outline" onClick={disconnect}>
              Disconnect this browser
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The tracker button lists your room playlists: click one and it opens in its web player and is
            tracked. On Apple Music or Tidal, sign in and press Play if needed. One tab each for Spotify, Apple Music, Tidal, YouTube and YouTube Music can count together. The point goes to that playlist only, once 100% of the song has played. YouTube and YouTube Music share one listening slot; ads and live streams do not count. Keep each player tab open while you listen. If you also use Start tracking with Last.fm,
            Last.fm counts those plays instead, so nothing is counted twice.
          </p>
        </div>
      ) : status ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm text-foreground">The tracker is installed. One click links it to your account.</p>
          <Button onClick={connect} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Puzzle />} Connect tracker
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <a href="/downloads/osg-web-tracker.zip" download="osg-web-tracker.zip">
                <Download /> Download the tracker
              </a>
            </Button>
            <Button size="sm" variant="outline" onClick={() => setShowSteps((v) => !v)}>
              {showSteps ? "Hide steps" : "How to install (2 minutes)"}
            </Button>
          </div>
          {showSteps && (
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Download the tracker, then right-click the file and choose <strong>Extract all</strong>.</li>
              <li>
                In your browser's address bar type <code className="rounded bg-muted px-1">chrome://extensions</code> and press Enter
                (Edge: <code className="rounded bg-muted px-1">edge://extensions</code>).
              </li>
              <li>Switch on <strong>Developer mode</strong> (top right in Chrome, left side in Edge).</li>
              <li>Click <strong>Load unpacked</strong> and pick the extracted <strong>osg-web-tracker</strong> folder.</li>
              <li>Come back to this page. A <strong>Connect tracker</strong> button appears here — click it once.</li>
            </ol>
          )}
          <p className="text-xs text-muted-foreground">
            Works on Windows, Mac and Chromebook. It reads only the song showing in the Spotify, Apple Music, Tidal or YouTube web player — never your
            password or other tabs.
          </p>
        </div>
      )}
      <div className="mt-4 rounded-lg border border-border bg-background p-3">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Smartphone className="h-4 w-4 shrink-0 text-primary" /> Orange Sound Guild for Android
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Test version 0.2 · Android 8 or newer. Install the app, tap Connect my account, choose your room playlist and start Stream tracking. Real-phone testing is still in progress.
        </p>
        <Button asChild size="sm" variant="outline" className="mt-2">
          <a href="/downloads/orange-sound-guild-test.apk" download="orange-sound-guild-test.apk">
            <Download /> Download Android app (.apk)
          </a>
        </Button>
      </div>
      <div className="mt-4 rounded-lg border border-border bg-background p-3">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Monitor className="h-4 w-4 shrink-0 text-primary" /> Prefer the desktop apps on Windows?
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          The OSG Helper counts songs you play in the Spotify, Tidal and Apple Music desktop apps. Open its{" "}
          <strong>Stream tracker</strong> tab, paste your key, press Start tracking and pick the playlist you are playing.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <a href="/downloads/OSG-Spotify-Helper.exe" download="OSG-Spotify-Helper.exe">
              <Download /> Download Windows Helper
            </a>
          </Button>
          <Button size="sm" variant="outline" onClick={() => void copyHelperKey()}>
            <Copy /> Copy my Helper key
          </Button>
        </div>
      </div>
    </section>
  );
}
