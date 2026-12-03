import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, Video, VideoOff, Circle, Globe, Home, Loader2, Monitor, Plus, Power, Rocket, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PcRemoteControls } from "@/components/PcRemoteControls";
import guideShot from "@/assets/osg-remote-start-live.png.asset.json";

type Device = {
  id: string; name: string; pairing_code: string; paired: boolean; pairing_expires_at: string;
  screen_width: number; screen_height: number; last_frame: string | null; last_seen: string | null;
};
const DEVICE_COLS = "id, name, pairing_code, paired, pairing_expires_at, screen_width, screen_height, last_frame, last_seen";
type Command = { id: string; kind: string; payload: unknown; status: string; result: string | null; created_at: string };

const APPS = [
  { label: "Spotify", pkg: "com.spotify.music" },
  { label: "YouTube", pkg: "com.google.android.youtube" },
  { label: "Chrome", pkg: "com.android.chrome" },
  { label: "TIDAL", pkg: "com.aspiro.tidal" },
  { label: "Apple Music", pkg: "com.apple.android.music" },
];

const PC_KEYS = [
  { label: "Enter", keys: ["enter"] }, { label: "Esc", keys: ["esc"] }, { label: "Backspace", keys: ["backspace"] },
  { label: "Tab", keys: ["tab"] }, { label: "Alt+Tab", keys: ["alt", "tab"] }, { label: "Win/⌘", keys: ["win"] },
  { label: "Copy", keys: ["ctrl", "c"] }, { label: "Paste", keys: ["ctrl", "v"] }, { label: "Undo", keys: ["ctrl", "z"] },
  { label: "←", keys: ["left"] }, { label: "↑", keys: ["up"] }, { label: "↓", keys: ["down"] }, { label: "→", keys: ["right"] },
  { label: "Play/Pause", keys: ["playpause"] }, { label: "Vol −", keys: ["volumedown"] }, { label: "Vol +", keys: ["volumeup"] }, { label: "Mute", keys: ["volumemute"] },
];

// Sleeping devices check in about every 15 s and only refresh "last seen" every 30 s.
const isOnline = (d: Device) => !!d.last_seen && Date.now() - new Date(d.last_seen).getTime() < 75_000;

export function PhoneRemote({ userId, mode = "phone" }: { userId: string; mode?: "phone" | "pc" }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [activeId, setActiveId] = useState<string>("");
  const [commands, setCommands] = useState<Command[]>([]);
  const [url, setUrl] = useState("");
  const [pkg, setPkg] = useState("");
  const [text, setText] = useState("");
  const [, tick] = useState(0);
  const dragStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const dragPct = useRef<{ x: number; y: number } | null>(null);
  const [marks, setMarks] = useState<{ id: number; x: number; y: number; long: boolean }[]>([]);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [live, setLive] = useState<"off" | "connecting" | "on">("off");
  const [trail, setTrail] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const loadDevices = useCallback(async () => {
    const { data } = await supabase.from("remote_devices").select(DEVICE_COLS).order("created_at");
    const list = ((data ?? []) as Device[]).filter((d) => (d.pairing_code === "PC" || /\bPC\b/.test(d.name) && !d.paired) === (mode === "pc"));
    setDevices(list);
    // Default to the phone/PC that checked in most recently, so the live one shows first.
    const best = [...list].sort((a, b) => (Number(b.paired) - Number(a.paired)) || ((b.last_seen ? Date.parse(b.last_seen) : 0) - (a.last_seen ? Date.parse(a.last_seen) : 0)))[0];
    setActiveId((cur) => (list.some((d) => d.id === cur) ? cur : best?.id ?? ""));
  }, [mode]);

  useEffect(() => { void loadDevices(); }, [loadDevices]);
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) tick((n) => n + 1); }, 5000); return () => clearInterval(i); }, []);

  useEffect(() => {
    if (!activeId) return;
    void supabase.from("remote_commands").select("*").eq("device_id", activeId)
      .order("created_at", { ascending: false }).limit(15)
      .then(({ data }) => setCommands((data ?? []) as Command[]));
    const ch = supabase.channel(`remote-${activeId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "remote_devices", filter: `id=eq.${activeId}` },
        (p) => setDevices((ds) => ds?.map((d) => (d.id === activeId ? { ...d, ...(p.new as Device) } : d)) ?? ds))
      .on("postgres_changes", { event: "*", schema: "public", table: "remote_commands", filter: `device_id=eq.${activeId}` },
        (p) => {
          const row = p.new as Command;
          if (!row?.id) return;
          setCommands((cs) => [row, ...cs.filter((c) => c.id !== row.id)].slice(0, 15));
        })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [activeId]);

  const device = devices?.find((d) => d.id === activeId);
  const paired = !!device?.paired;
  const isPcMode = mode === "pc";
  const isPc = isPcMode;
  const [pcClick, setPcClick] = useState<"left" | "double" | "right">("left");

  // Tell the phone/PC someone is watching so it streams its screen (it idles otherwise).
  const [frameAt, setFrameAt] = useState<number>(0);
  // Phone and PC stay asleep (no screen, slow check-ins) until the user presses Go live.
  const [pcStreaming, setPcStreaming] = useState(false);
  const watching = pcStreaming;
  useEffect(() => { setPcStreaming(false); }, [activeId]);
  useEffect(() => {
    if (!activeId || !paired || !watching) return;
    let warned = false;
    const beat = async () => {
      if (document.hidden) return;
      const { error } = await supabase.from("remote_devices")
        .update({ watch_until: new Date(Date.now() + 15_000).toISOString() }).eq("id", activeId);
      if (error && !warned) { warned = true; toast.error("Couldn't start the live view: " + error.message); }
    };
    void beat();
    const i = setInterval(() => void beat(), 4000);
    const onVis = () => { if (!document.hidden) void beat(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", onVis); };
  }, [activeId, paired, watching]);

  async function togglePcStream() {
    if (pcStreaming) {
      setPcStreaming(false);
      await supabase.from("remote_devices").update({ watch_until: null }).eq("id", activeId);
      toast.success(isPcMode ? "Stopped — your PC is asleep and no longer sending its screen." : "Stopped — your phone is asleep and no longer sending its screen.");
    } else {
      setPcStreaming(true);
      toast.success(isPcMode ? "Waking your PC… this can take up to 15 seconds." : "Waking your phone… this can take up to 15 seconds.");
    }
  }

  // Realtime can't carry large frames, so poll the latest screen while watching.
  const lastFrameRef = useRef<string | null>(null);
  // Returns true when a new frame arrived, so the poll loop can back off when the screen is still.
  const refreshFrame = useCallback(async (): Promise<boolean> => {
    if (!activeId) return false;
    const { data } = await supabase.from("remote_devices")
      .select("last_frame, last_seen, screen_width, screen_height").eq("id", activeId).maybeSingle();
    if (!data) return false;
    let changed = false;
    if (data.last_frame && data.last_frame !== lastFrameRef.current) { lastFrameRef.current = data.last_frame; setFrameAt(Date.now()); changed = true; }
    setDevices((ds) => ds?.map((d) => (d.id === activeId && (d.last_frame !== data.last_frame || d.last_seen !== data.last_seen) ? { ...d, ...(data as Partial<Device>) } : d)) ?? ds);
    return changed;
  }, [activeId]);
  // Adaptive poll: fast while live and the screen changes, backs off when frames repeat or the
  // device is asleep, and pauses entirely while this tab is hidden.
  useEffect(() => {
    if (!activeId || !paired) return;
    lastFrameRef.current = null;
    const base = watching ? (mode === "pc" ? 350 : 1000) : 15_000;
    const max = watching ? (mode === "pc" ? 3000 : 5000) : 60_000;
    let delay = base;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const run = async () => {
      timer = undefined;
      if (stopped || document.hidden) return;
      let changed = false;
      try { changed = await refreshFrame(); } catch { changed = false; }
      delay = changed ? base : Math.min(max, Math.round(delay * 1.5));
      if (!stopped && !document.hidden) timer = setTimeout(() => void run(), delay);
    };
    const onVis = () => {
      if (document.hidden) { if (timer) clearTimeout(timer); timer = undefined; return; }
      if (!timer) { delay = base; void run(); }
    };
    void run();
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, [activeId, paired, refreshFrame, mode, watching]);

  async function addDevice(name?: string) {
    const { error } = await supabase.from("remote_devices").insert(mode === "pc" ? { owner_id: userId, name: name ?? "My PC", screen_width: 1920, screen_height: 1080 } : name ? { owner_id: userId, name } : { owner_id: userId });
    if (error) return toast.error(error.message);
    await loadDevices();
  }
  async function newCode(id: string) {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    const code = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const { error } = await supabase.from("remote_devices").update({
      pairing_code: code, paired: false, device_token_hash: null, last_frame: null,
      pairing_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }).eq("id", id);
    if (error) return toast.error(error.message);
    await loadDevices();
  }
  async function removeDevice(id: string) {
    if (!confirm("Remove this phone?")) return;
    await supabase.from("remote_devices").delete().eq("id", id);
    await loadDevices();
  }
  async function rename(id: string, name: string) {
    const { error } = await supabase.from("remote_devices").update({ name }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`Renamed to ${name}`);
    await loadDevices();
  }
  function stopLive() {
    pcRef.current?.close(); pcRef.current = null; dcRef.current = null; setLive("off");
  }
  useEffect(() => () => stopLive(), [activeId]);

  async function goLive() {
    if (!device) return;
    stopLive();
    setLive("connecting");
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pcRef.current = pc;
    pc.addTransceiver("video", { direction: "recvonly" });
    const dc = pc.createDataChannel("control");
    dc.onopen = () => { dcRef.current = dc; };
    dc.onclose = () => { if (dcRef.current === dc) dcRef.current = null; };
    pc.ontrack = (e) => {
      if (videoRef.current) { videoRef.current.srcObject = e.streams[0] ?? new MediaStream([e.track]); void videoRef.current.play().catch(() => {}); }
      setLive("on");
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        if (pcRef.current === pc) { stopLive(); toast.error("Live video stopped. Showing pictures instead."); }
      }
    };
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise<void>((res) => {
      if (pc.iceGatheringState === "complete") return res();
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") res(); };
      setTimeout(res, 3000);
    });
    const session = crypto.randomUUID();
    const { error } = await supabase.from("remote_commands").insert({
      device_id: device.id, owner_id: userId, kind: "webrtc_offer",
      payload: { session, sdp: pc.localDescription?.sdp ?? "" } as never,
    });
    if (error) { stopLive(); return toast.error(error.message); }
    // A sleeping phone can take ~15 s to notice it should wake up.
    const deadline = Date.now() + 40_000;
    while (pcRef.current === pc && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 700));
      const { data } = await supabase.from("remote_devices").select("webrtc_answer").eq("id", device.id).maybeSingle();
      try {
        const a = data?.webrtc_answer ? (JSON.parse(data.webrtc_answer) as { session: string; sdp: string }) : null;
        if (a?.session === session) { await pc.setRemoteDescription({ type: "answer", sdp: a.sdp }); return; }
      } catch { /* keep waiting */ }
    }
    if (pcRef.current === pc) {
      stopLive();
      toast.error("The phone didn't answer. On the phone, open OSG Remote and tap \"Start live video\" first.");
    }
  }

  async function send(kind: string, payload: Record<string, unknown> = {}) {
    if (!device) return;
    const dc = dcRef.current;
    if (dc && dc.readyState === "open") { dc.send(JSON.stringify({ kind, payload })); return; }
    const { error } = await supabase.from("remote_commands").insert({ device_id: device.id, owner_id: userId, kind, payload: payload as never });
    if (error) return toast.error(error.message);
    // Fast burst: check for the new screen every 300 ms for ~2.5 s after an action.
    for (let ms = 300; ms <= 2400; ms += 300) setTimeout(() => void refreshFrame(), ms);
  }

  function toPhone(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - r.left) / r.width) * (isPc && device && device.screen_width <= device.screen_height ? 1920 : device?.screen_width ?? 1080)),
      y: Math.round(((e.clientY - r.top) / r.height) * (isPc && device && device.screen_width <= device.screen_height ? 1080 : device?.screen_height ?? 2400)),
    };
  }
  function pct(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  }
  function mark(x: number, y: number, long = false) {
    const id = Date.now() + Math.random();
    setMarks((ms) => [...ms, { id, x, y, long }]);
    setTimeout(() => setMarks((ms) => ms.filter((m) => m.id !== id)), 700);
  }
  function onDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = { ...toPhone(e), t: Date.now() };
    dragPct.current = pct(e);
  }
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const p = dragPct.current; if (!p) return;
    const c = pct(e);
    if (Math.hypot(c.x - p.x, c.y - p.y) > 2) setTrail({ x1: p.x, y1: p.y, x2: c.x, y2: c.y });
  }
  function onUp(e: React.PointerEvent<HTMLDivElement>) {
    const s = dragStart.current; dragStart.current = null;
    const p = dragPct.current; dragPct.current = null;
    if (!s || !p) return;
    const end = toPhone(e);
    const c = pct(e);
    const dist = Math.hypot(end.x - s.x, end.y - s.y);
    const ms = Date.now() - s.t;
    if (dist > 30) {
      setTrail({ x1: p.x, y1: p.y, x2: c.x, y2: c.y });
      setTimeout(() => setTrail(null), 500);
      mark(c.x, c.y);
      void send("swipe", { x1: s.x, y1: s.y, x2: end.x, y2: end.y, duration: Math.max(100, ms) });
    } else {
      setTrail(null);
      mark(p.x, p.y, ms > 600);
      if (isPc && pcClick !== "left") void send(pcClick === "double" ? "double_click" : "long_press", { x: s.x, y: s.y });
      else if (ms > 600 || (isPc && e.button === 2)) void send("long_press", { x: s.x, y: s.y });
      else void send("tap", { x: s.x, y: s.y });
    }
  }

  if (devices === null) return <Loader2 aria-label="Loading phones" className="h-6 w-6 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {devices.map((d) => (
          <Button key={d.id} variant={d.id === activeId ? "default" : "outline"} size="sm" onClick={() => setActiveId(d.id)}>
            <Circle className={`h-2.5 w-2.5 ${isOnline(d) ? "fill-primary text-primary" : "text-muted-foreground"}`} /> {d.name}
          </Button>
        ))}
        {mode === "pc"
          ? <Button variant="outline" size="sm" onClick={() => addDevice("My PC")}><Monitor className="h-4 w-4" /> Add PC</Button>
          : <Button variant="outline" size="sm" onClick={() => addDevice()}><Plus className="h-4 w-4" /> Add phone</Button>}
      </div>

      {!device ? (
        <section className="rounded-xl border border-dashed border-border p-8 text-center">
          <h2 className="text-lg font-semibold">No device yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">Press "{mode === "pc" ? "Add PC" : "Add phone"}" to get a pairing code.</p>
        </section>
      ) : (
        <div className={`grid gap-6 ${isPc ? "lg:grid-cols-[minmax(0,1fr)_320px]" : "lg:grid-cols-[minmax(0,360px)_1fr]"}`}>
          <div className="min-w-0">
            <div className={isPc ? "mx-auto max-w-5xl rounded-2xl border border-border bg-card p-3 pb-6 shadow-xl" : ""}>
            {isPc && <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1"><span className="truncate text-xs text-muted-foreground">{device.name} — {isOnline(device) ? "connected" : "offline"}</span><span role="status" className={`shrink-0 text-xs font-medium ${!watching || !isOnline(device) ? "text-muted-foreground" : frameAt > 0 && Date.now() - frameAt < 15000 ? "text-primary" : "text-destructive"}`}>{!watching ? "Stopped" : !isOnline(device) ? "Offline" : frameAt === 0 ? "Connecting…" : Date.now() - frameAt < 15000 ? "● Live" : "Reconnecting…"}</span></div>}
            <div
              role="application"
              aria-label={isPc ? "PC screen — click to click, drag to drag" : "Phone screen — click to tap, drag to swipe"}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={() => { dragStart.current = null; dragPct.current = null; setTrail(null); }}
              onWheel={(e) => { if (isPc && paired) void send("scroll", { dy: e.deltaY > 0 ? -3 : 3 }); }}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative mx-auto w-full cursor-crosshair touch-none select-none overflow-hidden bg-muted ${isPc ? "rounded-md border-2 border-foreground/90" : "max-w-[360px] rounded-[2rem] border-8 border-foreground/80"}`}
              style={{ aspectRatio: isPc ? (device.screen_width > device.screen_height ? `${device.screen_width} / ${device.screen_height}` : "16 / 9") : `${device.screen_width} / ${device.screen_height}` }}
            >
              <video ref={videoRef} muted playsInline autoPlay className={`absolute inset-0 h-full w-full object-cover ${live === "on" ? "" : "hidden"}`} />
              {live === "on" ? null : device.last_frame ? (
                <img src={device.last_frame} alt={isPc ? "Live PC screen" : "Live phone screen"} draggable={false} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
                  {device.paired ? "Waiting for the screen…" : "Pair your device to see its screen here."}
                </div>
              )}
              {!isPc && live !== "on" && device.paired && !watching && (
                <span className={`pointer-events-none absolute rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground ${isPc ? "right-2 top-2" : "top-1 left-1/2 -translate-x-1/2"}`}>⏸ Stopped — press Go live</span>
              )}
              {!isPc && live !== "on" && device.paired && watching && frameAt > 0 && (
                <span className={`pointer-events-none absolute rounded-full px-2 py-0.5 text-[10px] font-medium opacity-90 ${isPc ? "right-2 top-2" : "top-1 left-1/2 -translate-x-1/2"} ${Date.now() - frameAt < 15000 ? "bg-primary text-primary-foreground" : "bg-destructive text-destructive-foreground"}`}>
                  {Date.now() - frameAt < 15000 ? "● Live" : `Paused · ${Math.round((Date.now() - frameAt) / 1000)}s old`}
                </span>
              )}
              {marks.map((m) => (
                <span key={m.id} className="pointer-events-none absolute" style={{ left: `${m.x}%`, top: `${m.y}%` }}>
                  <span className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/30 animate-ping ${m.long ? "h-12 w-12" : "h-8 w-8"}`} />
                  <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" />
                </span>
              ))}
              {trail && (
                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <line x1={trail.x1} y1={trail.y1} x2={trail.x2} y2={trail.y2} className="stroke-primary" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 4 }} />
                </svg>
              )}
            </div>
            </div>
            {isPc && <div aria-hidden className="mx-auto flex flex-col items-center"><div className="h-8 w-24 bg-gradient-to-b from-muted to-border" /><div className="h-2 w-56 rounded-full bg-border" /></div>}
            {isPc ? (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button size="sm" variant={pcStreaming ? "secondary" : "default"} disabled={!paired} onClick={() => void togglePcStream()}>
                  {pcStreaming ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  {pcStreaming ? "Stop live" : "Go live"}
                </Button>
                {(["left", "double", "right"] as const).map((m) => (
                  <Button key={m} size="sm" variant={pcClick === m ? "default" : "outline"} onClick={() => setPcClick(m)}>
                    {m === "left" ? "Click" : m === "double" ? "Double-click" : "Right-click"}
                  </Button>
                ))}
                <Button variant="outline" size="icon" aria-label="Refresh screen" onClick={() => send("screenshot")}><Camera className="h-4 w-4" /></Button>
              </div>
            ) : (
            <div className="mx-auto mt-3 flex max-w-[360px] flex-wrap justify-center gap-2">
              <Button variant="outline" size="icon" aria-label="Back" onClick={() => send("back")}><ArrowLeft className="h-4 w-4" /></Button>
              <Button variant="outline" size="icon" aria-label="Home" onClick={() => send("home")}><Home className="h-4 w-4" /></Button>
              <Button variant="outline" size="icon" aria-label="Recent apps" onClick={() => send("recents")}><Square className="h-4 w-4" /></Button>
              <Button variant="outline" size="icon" aria-label="Wake screen" onClick={() => send("wake")}><Power className="h-4 w-4" /></Button>
              <Button variant={watching ? "secondary" : "default"} size="sm" disabled={!paired || live === "connecting"} onClick={() => { if (watching) { stopLive(); void togglePcStream(); } else { void togglePcStream(); void goLive(); } }}>
                {live === "connecting" ? <Loader2 className="h-4 w-4 animate-spin" /> : watching ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                {live === "connecting" ? "Connecting" : watching ? "Stop live" : "Go live"}
              </Button>
              <Button variant="outline" size="icon" aria-label="Take screenshot" onClick={() => send("screenshot")}><Camera className="h-4 w-4" /></Button>
            </div>
            )}
          </div>

          {isPc && <PcRemoteControls key={device.id} paired={paired} send={send} />}
          <div className={`min-w-0 space-y-5 ${isPc ? "lg:col-span-2" : ""}`}>
            <section className="rounded-xl border border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <form key={device.id} className="flex flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("name") ?? "").trim(); void rename(device.id, v || "My Android phone"); }}>
                  <Input name="name" defaultValue={device.name} className="max-w-xs" aria-label="Phone name" />
                  <Button type="submit" variant="outline" size="sm">Save</Button>
                </form>
                <Button variant="ghost" size="icon" aria-label="Remove phone" onClick={() => removeDevice(device.id)}><Trash2 className="h-4 w-4" /></Button>
              </div>
              <p className="mt-3 text-sm">
                Status: <strong>{isOnline(device) ? "Online" : device.paired ? "Offline" : "Not paired"}</strong>
                {device.last_seen && <span className="text-muted-foreground"> · last seen {new Date(device.last_seen).toLocaleString()}</span>}
              </p>
              {device.paired && !watching && (
                <p className="mt-1 text-xs text-muted-foreground">Asleep to save resources. Press Go live to wake it — buttons you press now can take up to 15 seconds.</p>
              )}
              {!device.paired ? (
                new Date(device.pairing_expires_at).getTime() > Date.now() ? (
                  <p className="mt-2 text-sm">Pairing code: <span className="rounded bg-muted px-2 py-1 font-mono text-lg tracking-widest">{device.pairing_code}</span>
                    <span className="mt-1 block text-muted-foreground">{isPc ? "Type this code into the OSG PC Remote app on your computer." : "Enter this code in the OSG Remote phone app."} It works for 1 hour.</span></p>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">This pairing code expired. <Button variant="link" className="h-auto p-0" onClick={() => newCode(device.id)}>Get a new code</Button></p>
                )
              ) : (
                <Button variant="outline" size="sm" className="mt-3" onClick={() => { if (confirm("Disconnect this phone and pair again?")) void newCode(device.id); }}>Pair again</Button>
              )}
              {!isPc && <a href="https://github.com/djbooyaka-commits/orange-soundguild/releases/tag/osg-remote-latest" target="_blank" rel="noopener noreferrer" className="mt-3 block text-sm font-medium text-primary underline underline-offset-4">Download the OSG Remote phone app (APK)</a>}
              {isPc && <div className="mt-3 rounded-lg bg-muted/50 p-3 text-sm">
                <p className="font-medium">Set up your PC in 3 steps</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                  <li>On the PC, download the app: <a className="font-medium text-primary underline" href="https://github.com/djbooyaka-commits/orange-soundguild/releases/download/osg-pc-remote-latest/OSG-PC-Remote.exe">Windows</a> · <a className="text-primary underline" href="https://github.com/djbooyaka-commits/orange-soundguild/releases/download/osg-pc-remote-latest/OSG-PC-Remote-mac">Mac</a> · <a className="text-primary underline" href="https://github.com/djbooyaka-commits/orange-soundguild/releases/download/osg-pc-remote-latest/OSG-PC-Remote-linux">Linux</a>. If those links don't work yet, use the quick starter instead: download <a className="font-medium text-primary underline" href="/pc-remote/start-osg-pc-remote.bat" download>Windows starter</a> and <a className="text-primary underline" href="/pc-remote/osg_pc_remote.py" download>osg_pc_remote.py</a> into the same folder, then double-click the starter (needs Python installed).</li>
                  <li>Open it. If Windows says "protected your PC", click <strong>More info → Run anyway</strong>.</li>
                  <li>Type the pairing code above. It starts automatically after you sign in to your PC.</li>
                </ol>
              </div>}
            </section>

            {isPc ? (
            <section className="rounded-xl border border-border p-4">
              <h2 className="mb-3 font-semibold">Keyboard &amp; computer</h2>
              <div className="flex flex-wrap gap-2">
                {PC_KEYS.map((k) => <Button key={k.label} size="sm" variant="secondary" onClick={() => send("key", { keys: k.keys })}>{k.label}</Button>)}
                <Button size="sm" variant="outline" onClick={() => send("scroll", { dy: 3 })}>Scroll up</Button>
                <Button size="sm" variant="outline" onClick={() => send("scroll", { dy: -3 })}>Scroll down</Button>
                <Button size="sm" variant="outline" onClick={() => { if (confirm("Lock this PC?")) void send("lock"); }}>Lock PC</Button>
              </div>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (pkg.trim()) void send("open_app", { app: pkg.trim() }); }}>
                <Input value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder="Open a program, e.g. notepad or spotify" />
                <Button type="submit" variant="outline"><Rocket className="h-4 w-4" /> Open</Button>
              </form>
            </section>
            ) : (<>
            <section className="rounded-xl border border-border p-4">
              <h2 className="mb-1 font-semibold">Multi-Sound (Samsung only)</h2>
              <p className="mb-3 text-sm text-muted-foreground">Let Spotify, Apple Music, YouTube and others play at the same time.</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => send("multi_sound", { on: true })}>Turn on</Button>
                <Button size="sm" variant="outline" onClick={() => send("multi_sound", { on: false })}>Turn off</Button>
              </div>
            </section>

            <section className="rounded-xl border border-border p-4">
              <h2 className="mb-3 font-semibold">Open an app</h2>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => { void send("start_live"); toast.success("Starting live video on the phone… press Go live in a few seconds."); }}><Video className="h-4 w-4" /> Start live video</Button>
                <Button size="sm" variant="outline" onClick={() => send("open_app", { package: "com.orangesoundguild.remote" })}><Rocket className="h-4 w-4" /> OSG Remote</Button>
                {APPS.map((a) => <Button key={a.pkg} size="sm" variant="secondary" onClick={() => send("open_app", { package: a.pkg })}><Rocket className="h-4 w-4" /> {a.label}</Button>)}
              </div>
              <details className="mt-3 rounded-lg bg-muted/50 p-3 text-sm">
                <summary className="cursor-pointer font-medium">Can't see the screen? Where to tap</summary>
                <p className="mt-2 text-muted-foreground">Press "OSG Remote" above, scroll down in the app, and tap the circled "Start live video" button. Then press "Go live".</p>
                <img src={guideShot.url} alt="OSG Remote app with the Start live video button circled" className="mx-auto mt-3 w-full max-w-[240px] rounded-lg border border-border" loading="lazy" />
              </details>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (pkg.trim()) void send("open_app", { package: pkg.trim() }); }}>
                <Input value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder="Other app, e.g. com.whatsapp" />
                <Button type="submit" variant="outline">Open</Button>
              </form>
            </section>
            </>)}

            <section className="rounded-xl border border-border p-4">
              <h2 className="mb-3 font-semibold">Open a web page</h2>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const u = url.trim(); if (u) void send("open_url", { url: /^https?:\/\//.test(u) ? u : `https://${u}` }); }}>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="orangesoundguild.com" />
                <Button type="submit"><Globe className="h-4 w-4" /> Go</Button>
              </form>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text) { void send("type_text", { text }); setText(""); } }}>
                <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type text on the phone" />
                <Button type="submit" variant="outline">Send</Button>
              </form>
            </section>

            <section className="rounded-xl border border-border p-4">
              <h2 className="mb-3 font-semibold">Recent commands</h2>
              {commands.length === 0 ? <p className="text-sm text-muted-foreground">Nothing sent yet.</p> : (
                <ul className="space-y-1 text-sm">
                  {commands.map((c) => (
                    <li key={c.id} className="flex justify-between gap-3">
                      <span className="truncate">{c.kind.replace("_", " ")}</span>
                      <span className="text-right text-muted-foreground">{c.status}{c.result && <span className="block text-xs">{c.result}</span>}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {!isPc && <MusicPlayed deviceId={device.id} />}
          </div>
        </div>
      )}
    </div>
  );
}

type Play = { id: string; app: string; title: string; artist: string | null; playlist: string | null; played_seconds: number; started_at: string };

/** Songs the phone reported playing in Spotify, Apple Music, YouTube and others. */
function MusicPlayed({ deviceId }: { deviceId: string }) {
  const [plays, setPlays] = useState<Play[] | null>(null);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const { data } = await supabase.from("remote_plays")
        .select("id, app, title, artist, playlist, played_seconds, started_at")
        .eq("device_id", deviceId).order("started_at", { ascending: false }).limit(30);
      if (!stop) setPlays((data ?? []) as unknown as Play[]);
    };
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 20_000);
    const onVis = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { stop = true; clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [deviceId]);
  const today = (plays ?? []).filter((p) => new Date(p.started_at).toDateString() === new Date().toDateString()).length;
  return (
    <section className="rounded-xl border border-border p-4">
      <h2 className="mb-1 font-semibold">Music played on this phone</h2>
      <p className="mb-3 text-xs text-muted-foreground">Plays of 30 seconds or more. Turn on "Music tracking" in the OSG Remote app (version 3.4 shows the playlist). {today} today.</p>
      {plays === null ? <Loader2 className="h-4 w-4 animate-spin" /> : plays.length === 0 ? (
        <p className="text-sm text-muted-foreground">No music tracked yet.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {plays.map((p) => (
            <li key={p.id} className="flex justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{p.artist ?? "Unknown artist"} · {p.app}</span>
                {p.playlist && <span className="block truncate text-xs text-primary">on playlist "{p.playlist}"</span>}
              </span>
              <span className="shrink-0 text-right text-xs text-muted-foreground">
                {new Date(p.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}<br />
                {Math.floor(p.played_seconds / 60)}:{String(p.played_seconds % 60).padStart(2, "0")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
