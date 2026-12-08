import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Terms of Service acceptance. The acceptance columns on profiles are hidden
 * from members and locked against direct edits, so both the read and the
 * one-way write go through these signed-in, self-scoped functions.
 */
export const getTermsStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("tos_accepted")
      .eq("id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Could not check Terms of Service status");
    // No profile row yet (signup still settling): don't prompt, re-check later.
    return { accepted: data ? Boolean(data.tos_accepted) : true, known: Boolean(data) };
  });

export const acceptTerms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Only ever sets acceptance, and only for the caller; never overwrites an earlier date.
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ tos_accepted: true, tos_accepted_at: new Date().toISOString() })
      .eq("id", context.userId)
      .eq("tos_accepted", false);
    if (error) throw new Error("Could not save your agreement");
    return { accepted: true as const };
  });
