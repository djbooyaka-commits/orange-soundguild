import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { signTrackerKey } from "./web-tracker.server";

function publicClient() {
  return createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Opens the member's own session on their phone, so the app has exactly the access they have on the website. */
export async function openPhoneSession(userId: string) {
  const { data: found, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  const email = found?.user?.email;
  if (error || !email) throw new Error("Account has no email to open a session with");
  const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError || !link.properties) throw new Error("Could not open a session");
  const { data, error: verifyError } = await publicClient().auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (verifyError || !data.session || data.user?.id !== userId) throw new Error("Could not open a session");
  const { data: profile } = await supabaseAdmin.from("profiles").select("username").eq("id", userId).maybeSingle();
  return {
    userId,
    username: profile?.username ?? null,
    trackerKey: signTrackerKey(userId).key,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresIn: data.session.expires_in,
  };
}

/** The signed-in member behind a session token, or null. */
export async function phoneCaller(authorization: string | null): Promise<string | null> {
  const token = /^Bearer (.+)$/i.exec(authorization ?? "")?.[1];
  if (!token) return null;
  const { data, error } = await publicClient().auth.getClaims(token);
  return error ? null : (data?.claims?.sub ?? null);
}
