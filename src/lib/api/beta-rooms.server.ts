import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { BetaRoomDetails } from "./beta-room-details";

export async function updateOwnedBetaRoom(
  db: SupabaseClient<Database>,
  ownerId: string,
  roomId: string,
  details: BetaRoomDetails,
) {
  const { data: room, error } = await db
    .from("beta_rooms")
    .update({ name: details.name, description: details.description || null })
    .eq("id", roomId)
    .eq("owner_id", ownerId)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!room) throw new Error("Room not found or you are not the owner");
  return { ok: true };
}
