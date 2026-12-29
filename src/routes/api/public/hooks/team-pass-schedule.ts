import { createFileRoute } from "@tanstack/react-router";

// Runs on the hour: gives due team rooms their shared pass check, then checks daily targets
// for rooms whose day just closed.
export const Route = createFileRoute("/api/public/hooks/team-pass-schedule")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await (supabaseAdmin as any).rpc("run_team_pass_schedule");
        if (error) console.error("Scheduled pass check failed", error);
        const { runDueDailyChecks } = await import("@/lib/api/team-pass.server");
        const checked = await runDueDailyChecks(supabaseAdmin);
        return Response.json({ ok: !error, rooms: data?.length ?? 0, checked }, { status: error ? 500 : 200 });
      },
    },
  },
});
