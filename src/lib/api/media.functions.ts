import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const BUCKETS = ["audio", "covers", "avatars"] as const;

const inputSchema = z.object({
  items: z
    .array(
      z.object({
        bucket: z.enum(BUCKETS),
        path: z.string().min(1).max(500),
      }),
    )
    .min(1)
    .max(100),
});

export const signMediaUrls = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequestHeader } = await import("@tanstack/react-start/server");

    // Audio streams are members-only: only sign audio for a verified session.
    let signedIn = false;
    const auth = getRequestHeader("authorization") ?? "";
    const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    if (token && data.items.some((i) => i.bucket === "audio")) {
      const { data: u } = await supabaseAdmin.auth.getUser(token);
      signedIn = !!u?.user;
    }

    const { signMediaItems } = await import("./media-sign.server");
    return signMediaItems(data.items, signedIn);
  });
