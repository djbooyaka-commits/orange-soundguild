import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { toSlot } from "@/lib/pass-schedule";

/** Curator sets the shared day and time when a team room's minimum points are removed, or turns it off. */
export const setTeamPassSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        kind: z.enum(["room", "team", "osg"]),
        id: z.string().uuid(),
        enabled: z.boolean(),
        day: z.number().int().min(0).max(6),
        hour: z.number().int().min(0).max(23),
        offset: z.number().int().min(-12).max(14),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadTeamRoom } = await import("./team-pass.server");
    const room = await loadTeamRoom(supabaseAdmin, data.kind, data.id);
    if (!room || room.ownerId !== context.userId) throw new Error("Only the room curator can do that");
    const values = {
      pass_slot_utc: data.enabled ? toSlot(data.day, data.hour, data.offset) : null,
      pass_utc_offset: data.offset,
      // A new time starts with its next occurrence, never one that already went by.
      pass_last_run_at: new Date().toISOString(),
    };
    const admin = supabaseAdmin as any;
    const { error } =
      data.kind === "room"
        ? await admin.from("beta_room_playlists").update(values).eq("id", data.id)
        : data.kind === "team"
          ? await admin.from("curator_playlists").update(values).eq("id", data.id)
          : await admin.from("curator_playlists").update(values).eq("curator_id", data.id).eq("is_osg", true);
    if (error) throw new Error("Could not save the schedule");
    return { slot: values.pass_slot_utc, offset: data.offset };
  });
