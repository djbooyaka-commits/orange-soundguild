import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Used by the Orange Sound Guild Android app. "connect" swaps the one-time code from the
// Connect page for a normal member session; everything else needs that session's token.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), code: z.string().min(20).max(600), verifier: z.string().min(43).max(128) }),
  z.object({
    action: z.literal("sign"),
    items: z.array(z.object({ bucket: z.enum(["audio", "covers", "avatars"]), path: z.string().min(1).max(500) })).min(1).max(100),
  }),
  z.object({ action: z.literal("play_start"), trackId: z.string().uuid() }),
  z.object({ action: z.literal("play_complete"), trackId: z.string().uuid(), ticket: z.string().min(1).max(600) }),
]);

export const Route = createFileRoute("/api/public/phone-app")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "Bad request" }, 400);
        const d = parsed.data;
        const phone = await import("@/lib/api/phone-app.server");
        try {
          if (d.action === "connect") {
            const { redeemConnectCode } = await import("@/lib/api/web-tracker.server");
            const userId = redeemConnectCode(d.code, d.verifier);
            if (!userId) return json({ error: "That link has expired. Tap Connect again." }, 401);
            return json(await phone.openPhoneSession(userId));
          }
          const userId = await phone.phoneCaller(request.headers.get("authorization"));
          if (!userId) return json({ error: "Not signed in" }, 401);
          if (d.action === "sign") {
            const { signMediaItems } = await import("@/lib/api/media-sign.server");
            return json(await signMediaItems(d.items, true));
          }
          const { startOsgPlay, creditOsgPlay } = await import("@/lib/api/osg-room-plays.server");
          return json(d.action === "play_start" ? await startOsgPlay(userId, d.trackId) : await creditOsgPlay(userId, d.trackId, d.ticket));
        } catch (error) {
          console.error("phone-app failed", d.action, error);
          return json({ error: "Something went wrong" }, 500);
        }
      },
    },
  },
});
