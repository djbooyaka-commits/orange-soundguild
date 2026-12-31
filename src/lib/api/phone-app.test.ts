import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

process.env["SUPABASE_SERVICE_ROLE_KEY"] ??= "test-secret";
process.env["SUPABASE_URL"] ??= "http://127.0.0.1:9";
process.env["SUPABASE_PUBLISHABLE_KEY"] ??= "test-key";

const id = "6a882cb6-5bc2-4a8d-98a2-f42c685a1111";
async function post(body: unknown, authorization?: string): Promise<number> {
  const { Route } = await import("@/routes/api/public/phone-app");
  const request = new Request("https://x.test", { method: "POST", body: JSON.stringify(body), headers: authorization ? { authorization } : {} });
  const res: Response = await (Route.options as any).server.handlers.POST({ request });
  return res.status;
}

test("a connect code opens no session for a phone that did not start the connection", async () => {
  const { signConnectCode } = await import("./web-tracker.server");
  const code = signConnectCode(id, createHash("sha256").update("v".repeat(43)).digest("base64url"));
  assert.equal(await post({ action: "connect", code, verifier: "w".repeat(43) }), 401);
});

test("music addresses and plays need a signed-in member", async () => {
  for (const auth of [undefined, "Bearer not-a-session"]) {
    assert.equal(await post({ action: "sign", items: [{ bucket: "audio", path: "a" }] }, auth), 401);
    assert.equal(await post({ action: "play_start", trackId: id }, auth), 401);
    assert.equal(await post({ action: "play_complete", trackId: id, ticket: "t" }, auth), 401);
  }
});
