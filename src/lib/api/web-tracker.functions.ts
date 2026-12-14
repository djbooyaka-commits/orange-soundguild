import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { signTrackerKey } from "./web-tracker.server";

/** Key that links the signed-in member's browser extension to their account. */
export const createWebTrackerKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => signTrackerKey(context.userId));
