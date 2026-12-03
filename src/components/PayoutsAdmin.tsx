import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Status = "pending" | "processing" | "paid" | "rejected";
type Request = {
  id: string;
  user_id: string;
  method: "paypal" | "phantom";
  destination: string;
  amount_cents: number;
  status: Status;
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
};
type Profile = { id: string; username: string | null; avatar_url: string | null };

const FILTERS = ["pending", "paid", "rejected", "all"] as const;
type Filter = (typeof FILTERS)[number];

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export function PayoutsAdmin() {
  const [filter, setFilter] = useState<Filter>("pending");
  const [rows, setRows] = useState<Request[] | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Request | null>(null);
  const [note, setNote] = useState("");

  async function load() {
    const { data, error } = await supabase
      .from("payout_requests")
      .select("id, user_id, method, destination, amount_cents, status, admin_note, created_at, processed_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      toast.error("Cashout requests could not be loaded.");
      setRows([]);
      return;
    }
    const list = (data ?? []) as Request[];
    setRows(list);
    const ids = [...new Set(list.map((r) => r.user_id))];
    if (ids.length) {
      const { data: p } = await supabase.from("profiles").select("id, username, avatar_url").in("id", ids);
      setProfiles(Object.fromEntries(((p ?? []) as Profile[]).map((x) => [x.id, x])));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function update(r: Request, status: Status, adminNote?: string) {
    setBusyId(r.id);
    const { error } = await supabase.rpc("admin_update_payout_status", {
      _request_id: r.id,
      _new_status: status,
      _note: adminNote || undefined,
    });
    setBusyId(null);
    if (error) {
      toast.error(error.message || "Update failed");
      return;
    }
    toast.success(status === "paid" ? "Marked as paid" : `Rejected — ${usd(r.amount_cents)} refunded`);
    setRejecting(null);
    setNote("");
    void load();
  }

  const pendingCount = rows?.filter((r) => r.status === "pending" || r.status === "processing").length ?? 0;
  const shown = (rows ?? []).filter((r) =>
    filter === "all" ? true : filter === "pending" ? r.status === "pending" || r.status === "processing" : r.status === filter,
  );

  return (
    <div className="rounded-3xl border border-border bg-card p-6">
      <h2 className="text-lg font-semibold">Cashout requests</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Send the money yourself through PayPal or Phantom, then mark the request paid. Rejecting refunds the balance.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
              filter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"
            }`}
          >
            {f}
            {f === "pending" && pendingCount > 0 ? ` (${pendingCount})` : ""}
          </button>
        ))}
      </div>

      {rows === null ? (
        <div className="mt-6 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : shown.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">No {filter === "all" ? "" : filter} cashout requests.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {shown.map((r) => {
            const p = profiles[r.user_id];
            const open = r.status === "pending" || r.status === "processing";
            return (
              <li key={r.id} className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  {p?.avatar_url ? (
                    <img src={p.avatar_url} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                  ) : (
                    <div className="h-9 w-9 shrink-0 rounded-full bg-muted" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      @{p?.username ?? r.user_id.slice(0, 8)} · <span className="font-semibold">{usd(r.amount_cents)}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <span className="shrink-0">{r.method === "paypal" ? "PayPal" : "Phantom (SOL)"}:</span>
                      <span className="truncate font-mono">{r.destination}</span>
                      <button
                        type="button"
                        aria-label="Copy destination"
                        className="shrink-0 rounded p-1 hover:bg-muted"
                        onClick={() => {
                          void navigator.clipboard.writeText(r.destination);
                          toast.success("Copied");
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Requested {new Date(r.created_at).toLocaleString()}
                      {r.processed_at ? ` · processed ${new Date(r.processed_at).toLocaleDateString()}` : ""}
                      {r.admin_note ? ` · ${r.admin_note}` : ""}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {open ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void update(r, "paid")}
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" /> Mark paid
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => {
                          setRejecting(r);
                          setNote("");
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-border px-3 text-xs font-semibold text-destructive disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </>
                  ) : (
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
                        r.status === "paid" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-destructive/15 text-destructive"
                      }`}
                    >
                      {r.status}
                    </span>
                  )}
                </div>
                {rejecting?.id === r.id && (
                  <form
                    className="flex flex-col gap-2 sm:col-span-2 sm:flex-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void update(r, "rejected", note.trim());
                    }}
                  >
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Reason shown to the user (e.g. invalid wallet address)"
                      aria-label="Rejection reason"
                      className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
                    />
                    <button type="submit" disabled={busyId === r.id} className="h-9 rounded-lg bg-destructive px-3 text-xs font-semibold text-destructive-foreground">
                      Reject & refund {usd(r.amount_cents)}
                    </button>
                    <button type="button" onClick={() => setRejecting(null)} className="h-9 rounded-lg border border-border px-3 text-xs">
                      Cancel
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
