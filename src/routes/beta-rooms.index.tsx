import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FlaskConical, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useAccountType } from "@/hooks/useAccountType";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listBetaRooms,
  createBetaRoom,
  deleteBetaRoom,
  updateBetaRoom,
  joinBetaRoom,
  leaveBetaRoom,
} from "@/lib/api/beta-rooms.functions";
import { joinBetaRoomByCode } from "@/lib/api/beta-curator.functions";
import { grantBetaPointsToAllUsers } from "@/lib/api/beta-playlist-rooms.functions";


export const Route = createFileRoute("/beta-rooms/")({
  head: () => ({
    meta: [
      { title: "Beta Stream Rooms — Orange Sound Guild" },
      {
        name: "description",
        content: "Test stream tracker rooms that count plays from anywhere — free Spotify accounts included.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Beta Stream Rooms — Orange Sound Guild" },
      { property: "og:description", content: "Experimental stream tracking sandbox." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BetaRoomsPage,
});

type Room = {
  id: string;
  name: string;
  description: string | null;
  isOwner: boolean;
  joined: boolean;
  myPoints: number;
};

function BetaRoomsPage() {
  const { user, loading: authLoading } = useAuth();
  const { accountType } = useAccountType();
  const isAdmin = useIsAdmin();
  const canCreateRoom = isAdmin || accountType === "artist" || accountType === "superfan";
  const listFn = useServerFn(listBetaRooms);
  const createFn = useServerFn(createBetaRoom);
  const deleteFn = useServerFn(deleteBetaRoom);
  const updateFn = useServerFn(updateBetaRoom);
  const joinFn = useServerFn(joinBetaRoom);
  const leaveFn = useServerFn(leaveBetaRoom);
  const joinByCodeFn = useServerFn(joinBetaRoomByCode);
  const navigate = useNavigate();

  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingRoom, setSavingRoom] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = (await listFn()) as Room[];
      setRooms(data ?? []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [listFn]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    void refresh();
  }, [user, refresh]);

  // Invite link: /beta-rooms?invite=CODE
  useEffect(() => {
    if (typeof window === "undefined" || authLoading) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("invite");
    if (!code) return;

    if (!user) {
      try {
        window.sessionStorage.setItem("pending_beta_invite", code);
      } catch {
        /* ignore */
      }
      navigate({ to: "/auth" });
      return;
    }

    joinByCodeFn({ data: { code } })
      .then((r: any) => {
        toast.success(`Joined ${r.name}`);
        const url = new URL(window.location.href);
        url.searchParams.delete("invite");
        window.history.replaceState({}, "", url.toString());
        navigate({ to: "/beta-rooms/$roomId", params: { roomId: r.roomId } });
      })
      .catch((e: any) => toast.error(e?.message ?? "Could not join room"));
  }, [user, authLoading, joinByCodeFn, navigate]);

  // Resume an invite saved before sign-in
  useEffect(() => {
    if (typeof window === "undefined" || authLoading || !user) return;
    let code: string | null = null;
    try {
      code = window.sessionStorage.getItem("pending_beta_invite");
    } catch {
      code = null;
    }
    if (!code) return;
    try {
      window.sessionStorage.removeItem("pending_beta_invite");
    } catch {
      /* ignore */
    }
    joinByCodeFn({ data: { code } })
      .then((r: any) => {
        toast.success(`Joined ${r.name}`);
        navigate({ to: "/beta-rooms/$roomId", params: { roomId: r.roomId } });
      })
      .catch(() => {
        /* ignore */
      });
  }, [user, authLoading, joinByCodeFn, navigate]);


  const create = async () => {
    setBusy(true);
    try {
      await createFn({ data: { name, description } });
      setName("");
      setDescription("");
      toast.success("Beta room created");
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not create room");
    } finally {
      setBusy(false);
    }
  };

  const toggleJoin = async (room: Room) => {
    setBusy(true);
    try {
      if (room.joined) await leaveFn({ data: { roomId: room.id } });
      else await joinFn({ data: { roomId: room.id } });
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  };

  const openRename = (room: Room) => {
    setEditingRoom(room);
    setEditName(room.name);
    setEditDescription(room.description ?? "");
  };

  const saveRoomDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingRoom) return;
    setSavingRoom(true);
    try {
      await updateFn({
        data: { roomId: editingRoom.id, name: editName, description: editDescription },
      });
      toast.success("Room updated");
      setEditingRoom(null);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Could not update room");
    } finally {
      setSavingRoom(false);
    }
  };

  const remove = async (room: Room) => {
    if (!window.confirm(`Delete "${room.name}" and all its test data?`)) return;
    setBusy(true);
    try {
      await deleteFn({ data: { roomId: room.id } });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || loading) {
    return <main className="mx-auto max-w-4xl px-4 py-10 text-sm text-muted-foreground">Loading…</main>;
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <p className="text-sm text-muted-foreground">
          Please <Link to="/auth" className="text-primary underline">sign in</Link> to use beta rooms.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 pb-40">
      <Link
        to="/"
        className="mb-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back to Orange Sound Guild
      </Link>
      <header className="mb-6 flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <FlaskConical className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Beta Stream Rooms</h1>
          <p className="text-sm text-muted-foreground">
            A sandbox for testing a new tracking rule. Your live Curator stream tracker is untouched.
          </p>
        </div>
      </header>

      <section className="mb-6 rounded-xl border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">How this differs from the live tracker</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Points come from a watch list of individual tracks, not a playlist.</li>
          <li>A play counts wherever it happened — playlist, album, radio, search or Liked Songs.</li>
          <li>Works on free Spotify accounts; we only read your recently-played history.</li>
          <li>Beta points are separate and do not affect Curator points or OSG standing.</li>
        </ul>
      </section>

      {(isAdmin || rooms.some((r) => r.isOwner)) && <GiveAllPoints />}

      {canCreateRoom && (
      <section className="mb-8 rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Create a test room</h2>
        <div className="mt-3 space-y-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Room name"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What are you testing? (optional)"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <button
            onClick={create}
            disabled={busy || name.trim().length < 2}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Create room
          </button>
        </div>
      </section>
      )}

      {rooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
          {canCreateRoom
            ? "No beta rooms yet. Create one above to start testing."
            : "No beta rooms yet. Only Artist and Superfan accounts can create stream tracker rooms."}
        </div>
      ) : (
        <ul className="space-y-3">
          {rooms.map((r) => (
            <li key={r.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    to="/beta-rooms/$roomId"
                    params={{ roomId: r.id }}
                    className="font-semibold hover:text-primary"
                  >
                    {r.name}
                  </Link>
                  {r.description && (
                    <p className="text-xs text-muted-foreground">{r.description}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {r.myPoints} beta pt{r.myPoints === 1 ? "" : "s"}
                    {r.isOwner ? " · you own this room" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!r.isOwner && (
                    <button
                      onClick={() => toggleJoin(r)}
                      disabled={busy}
                      className="rounded-md border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      {r.joined ? "Leave" : "Join"}
                    </button>
                  )}
                  <Link
                    to="/beta-rooms/$roomId"
                    params={{ roomId: r.id }}
                    className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    Open
                  </Link>
                  {r.isOwner && (
                    <button
                      onClick={() => openRename(r)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Rename
                    </button>
                  )}
                  {r.isOwner && (
                    <button
                      onClick={() => remove(r)}
                      disabled={busy}
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:text-destructive disabled:opacity-50"
                      aria-label="Delete room"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={editingRoom !== null}
        onOpenChange={(open) => {
          if (!open && !savingRoom) setEditingRoom(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename room</DialogTitle>
            <DialogDescription>Update the room name and its short description.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveRoomDetails} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="edit-room-name" className="text-xs font-medium text-foreground">
                Room name
              </label>
              <input
                id="edit-room-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
                required
                minLength={2}
                maxLength={80}
                autoFocus
                className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="edit-room-description" className="text-xs font-medium text-foreground">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <textarea
                id="edit-room-description"
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="What are you testing?"
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => setEditingRoom(null)} disabled={savingRoom}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingRoom || editName.trim().length < 2}>
                {savingRoom && <Loader2 className="h-4 w-4 animate-spin" />}
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function GiveAllPoints() {
  const grantFn = useServerFn(grantBetaPointsToAllUsers);
  const [points, setPoints] = useState("25");
  const [reason, setReason] = useState("Sorry — tracking compensation");
  const [busy, setBusy] = useState(false);
  const give = async () => {
    const n = Math.round(Number(points));
    if (!n || n < 1) return toast.error("Enter a number of points");
    if (!window.confirm(`Give +${n} points to every member of your Last.fm rooms?`)) return;
    setBusy(true);
    try {
      const r = await grantFn({ data: { points: n, reason } });
      toast.success(`Granted +${n} points to ${r.users} members`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not give points");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mb-6 rounded-xl border border-border bg-card p-5">
      <h2 className="font-semibold">Give points to all users</h2>
      <p className="text-xs text-muted-foreground">
        Say sorry when tracking misses plays. Every member gets the points on each playlist in your rooms.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input type="number" min={1} value={points} onChange={(e) => setPoints(e.target.value)}
          className="w-24 rounded-md border border-border bg-background px-3 py-2 text-sm" />
        <input value={reason} onChange={(e) => setReason(e.target.value)}
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm" />
        <button onClick={give} disabled={busy}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Give to all
        </button>
      </div>
    </section>
  );
}
