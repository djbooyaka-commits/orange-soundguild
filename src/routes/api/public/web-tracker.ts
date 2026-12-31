import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Used by the OSG Web Player Tracker browser extension and the Windows Helper's desktop
// stream tracker. Every call carries a signed
// member key (the phone app first swaps its one-time Connect code for one); it can only report that member's own listening and returns no private data.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), code: z.string().min(20).max(600), verifier: z.string().min(43).max(128) }),
  z.object({ action: z.literal("hello"), key: z.string().min(20).max(400) }),
  z.object({
    action: z.literal("start"),
    key: z.string().min(20).max(400),
    title: z.string().trim().min(1).max(300),
    artist: z.string().trim().max(300).default(""),
    platform: z.enum(["spotify", "apple_music", "tidal", "youtube"]).default("spotify"),
    trackId: z.string().regex(/^[A-Za-z0-9]{22}$/).nullish(),
    durationMs: z.number().int().min(0).max(4 * 60 * 60 * 1000).nullish(),
    playlistId: z.string().regex(/^[A-Za-z0-9]{22}$/).nullish(),
    playlistIds: z.array(z.string().max(150).regex(/^(?:[A-Za-z0-9_-]{10,150}|pl\.[A-Za-z0-9.-]+|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})$/)).max(8).nullish(),
  }),
  z.object({ action: z.literal("playlists"), key: z.string().min(20).max(400), youtubeReady: z.boolean().default(false) }),
  z.object({ action: z.literal("complete"), key: z.string().min(20).max(400), ticket: z.string().min(20).max(1400) }),
]);

export const Route = createFileRoute("/api/public/web-tracker")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "Bad request" }, 400);
        const tracker = await import("@/lib/api/web-tracker.server");
        const userId = parsed.data.action === "connect"
          ? tracker.redeemConnectCode(parsed.data.code, parsed.data.verifier)
          : tracker.verifyTrackerCaller(parsed.data.key);
        if (!userId) return json({ error: "Tracker is not connected. Press Connect on your room page." }, 401);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        try {
          const d = parsed.data;
          if (d.action === "hello" || d.action === "connect") {
            const { data: profile } = await supabaseAdmin.from("profiles").select("username").eq("id", userId).maybeSingle();
            return json({ ok: true, username: profile?.username ?? null, ...(d.action === "connect" ? { key: tracker.signTrackerKey(userId).key } : {}) });
          }
          if (d.action === "start") {
            return json(
              await tracker.startTrackerPlay(supabaseAdmin, userId, {
                platform: d.platform,
                title: d.title,
                artist: d.artist,
                trackId: d.trackId ?? null,
                durationMs: d.durationMs ?? null,
                // Older trackers send one playlist; newer ones send every playlist the player may be on.
                playlistIds: [...(d.playlistIds ?? []), ...(d.playlistId ? [d.playlistId] : [])],
              }),
            );
          }
          if (d.action === "playlists") return json({ playlists: await tracker.listTrackerPlaylists(supabaseAdmin, userId, d.youtubeReady) });
          return json(await tracker.completeTrackerPlay(supabaseAdmin, userId, d.ticket));
        } catch (error) {
          console.error("web-tracker failed", error);
          return json({ error: "Could not record the play" }, 500);
        }
      },
    },
  },
});
