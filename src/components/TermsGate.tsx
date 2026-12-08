import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { acceptTerms, getTermsStatus } from "@/lib/api/terms.functions";
import { TermsContent } from "@/components/TermsContent";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

const PENDING_KEY = "tos_accepted_at";

/**
 * One-time prompt: any signed-in member without a recorded Terms of Service
 * agreement must agree (or sign out) before continuing.
 */
export default function TermsGate() {
  const { user, signOut } = useAuth();
  const fetchStatus = useServerFn(getTermsStatus);
  const accept = useServerFn(acceptTerms);
  const [needed, setNeeded] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    setNeeded(false);
    setAgreed(false);
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const status = await fetchStatus();
        if (cancelled || status.accepted) return;
        // Ticked the box on the sign-up page before continuing with Google.
        let ticked = false;
        try {
          ticked = Boolean(window.sessionStorage.getItem(PENDING_KEY));
        } catch {
          /* ignore */
        }
        if (ticked) {
          try {
            await accept();
            try {
              window.sessionStorage.removeItem(PENDING_KEY);
            } catch {
              /* ignore */
            }
            return;
          } catch {
            /* fall through to the prompt */
          }
        }
        if (!cancelled) setNeeded(true);
      } catch {
        /* status unknown: check again on the next visit */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, fetchStatus, accept]);

  if (!userId || !needed) return null;

  const onAgree = async () => {
    setBusy(true);
    try {
      await accept();
      setNeeded(false);
      toast.success("Thanks — you're all set.");
    } catch {
      toast.error("Could not save your agreement. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open>
      <AlertDialogContent className="max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Please agree to our Terms of Service</AlertDialogTitle>
          <AlertDialogDescription>
            To keep using Orange Sound Guild, review and agree to the terms below. You only need to
            do this once.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="max-h-[45vh] overflow-y-auto rounded-md border border-border bg-muted/40 p-4">
          <TermsContent />
        </div>
        <label className="flex items-start gap-2 text-sm text-foreground">
          <Checkbox
            checked={agreed}
            onCheckedChange={(v) => setAgreed(v === true)}
            className="mt-0.5"
          />
          <span>
            I have read and agree to the{" "}
            <Link to="/terms" target="_blank" className="font-medium text-primary underline">
              Terms of Service
            </Link>
            .
          </span>
        </label>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={busy} onClick={() => void signOut()}>
            Sign out
          </Button>
          <Button disabled={!agreed || busy} onClick={() => void onAgree()}>
            {busy ? "Saving…" : "I agree"}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
