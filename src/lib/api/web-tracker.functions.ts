import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONNECT_CHALLENGE, signConnectCode, signTrackerKey } from "./web-tracker.server";

/** Key that links the signed-in member's browser extension to their account. */
export const createWebTrackerKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => signTrackerKey(context.userId));

/** Code that links the phone app waiting on this challenge to the signed-in member. */
export const createPhoneConnectCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ challenge: z.string().regex(CONNECT_CHALLENGE) }).parse(d))
  .handler(async ({ context, data }) => ({ code: signConnectCode(context.userId, data.challenge) }));
