import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Smartphone } from "lucide-react";
import { z } from "zod";
import { Navbar } from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { createPhoneConnectCode } from "@/lib/api/web-tracker.functions";
import { rememberPhoneConnect } from "@/lib/phone-connect";

export const Route = createFileRoute("/connect-phone")({
  validateSearch: z.object({ challenge: z.string().optional().catch(undefined) }),
  head: () => ({
    meta: [
      { title: "Connect your phone — Orange Sound Guild" },
      { name: "description", content: "Link the Orange Sound Guild Android app to your account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Connect your phone — Orange Sound Guild" },
      { property: "og:description", content: "Music, artist pages, uploads, messages and stream tracking in the Orange Sound Guild Android app." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConnectPhonePage,
});

function InstallHelp() {
  const list = "mt-3 list-decimal space-y-2 pl-5 text-sm";
  const note = "mt-3 text-sm text-muted-foreground";
  const link = "text-sm font-medium text-primary underline underline-offset-4";
  return (
    <section aria-labelledby="install-help" className="mt-10">
      <h2 id="install-help" className="text-xl font-bold">Install help</h2>
      <p className={note}>Menu names can differ a little between phones. Only download the app from this page.</p>

      <h3 className="mt-6 font-semibold">1. Install the app</h3>
      <ol className={list}>
        <li>Tap the download button above, then open the downloaded file.</li>
        <li>If Android says your browser can’t install unknown apps, tap <strong>Settings</strong> and turn on <strong>Allow from this source</strong>.</li>
        <li>Go back and tap <strong>Install</strong>.</li>
      </ol>

      <h3 className="mt-8 border-t border-border pt-6 font-semibold">2. If Google Play Protect blocks it</h3>
      <p className={note}>Try <strong>More details</strong>, then <strong>Install anyway</strong> first. If you don’t see that choice, you can turn scanning off for the install:</p>
      <ol className={list}>
        <li>Open the <strong>Google Play Store</strong> and tap your profile picture.</li>
        <li>Tap <strong>Play Protect</strong>, then the <strong>Settings</strong> gear.</li>
        <li>Turn off <strong>Scan apps with Play Protect</strong>.</li>
        <li>Install Orange Sound Guild.</li>
        <li><strong>Go back and turn Play Protect on again right away.</strong> It protects your phone from harmful apps.</li>
      </ol>
      <a className={`${link} mt-3 inline-block`} href="https://support.google.com/android/answer/2812853" target="_blank" rel="noreferrer">Google’s Play Protect help</a>

      <h3 className="mt-8 border-t border-border pt-6 font-semibold">3. If music access says “Restricted setting”</h3>
      <p className={note}>Android 13 and newer can block this for apps installed outside Google Play. The tracker needs it to see which song is playing.</p>
      <ol className={list}>
        <li>In the app’s <strong>Tracker</strong> tab, try to allow music access. When Android shows the <strong>Restricted setting</strong> message, close it.</li>
        <li>Open your phone’s <strong>Settings</strong>, then <strong>Apps</strong>, then <strong>Orange Sound Guild</strong>.</li>
        <li>Tap the <strong>three dots</strong> at the top right, then <strong>Allow restricted settings</strong>. Confirm with your PIN or fingerprint if asked.</li>
        <li>Return to the Tracker tab and turn on <strong>Notification access</strong> for Orange Sound Guild.</li>
      </ol>
      <p className={note}>No three dots? Do step 1 first. The choice often appears only after Android has blocked the setting once.</p>
      <a className={`${link} mt-3 inline-block`} href="https://support.google.com/android/answer/12623953" target="_blank" rel="noreferrer">Google’s restricted settings help</a>
    </section>
  );
}

function ConnectPhonePage() {
  const { challenge = "" } = Route.useSearch();
  const { user, loading } = useAuth();
  const makeCode = useServerFn(createPhoneConnectCode);
  const [busy, setBusy] = useState(false);
  const [appLink, setAppLink] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const valid = /^[A-Za-z0-9_-]{43}$/.test(challenge);

  const connect = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { code } = await makeCode({ data: { challenge } });
      const link = `osgtracker://connect?code=${code}`;
      setAppLink(link);
      window.location.href = link;
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-md px-4 py-12">
        <Smartphone className="h-9 w-9 text-primary" aria-hidden />
        <h1 className="mt-4 text-3xl font-bold">Connect your phone</h1>
        {!valid ? (
          <>
            <p className="mt-3 text-muted-foreground">
              Open the Orange Sound Guild app on your Android phone and tap <strong>Connect my account</strong>. It brings you back here.
            </p>
            <Button asChild size="lg" className="mt-6 w-full">
              <a href="/downloads/orange-sound-guild-test.apk" download>Download Orange Sound Guild (Android test)</a>
            </Button>
            <p className="mt-3 text-sm text-muted-foreground">Version 0.3 test · Android 8 or newer. This is a test install, not a Google Play release. Real-phone playback checks are still needed before members rely on points.</p>
            <InstallHelp />
          </>
        ) : loading ? (
          <Loader2 aria-label="Loading account" className="mt-6 h-6 w-6 animate-spin text-muted-foreground" />
        ) : !user ? (
          <>
            <p className="mt-3 text-muted-foreground">Sign in once. You will come back here to finish.</p>
            <Button asChild size="lg" className="mt-6 w-full">
              <Link to="/auth" onClick={() => rememberPhoneConnect(challenge)}>Sign in</Link>
            </Button>
          </>
        ) : appLink ? (
          <>
            <p className="mt-3 text-muted-foreground">If the app did not open by itself, tap the button below.</p>
            <Button asChild size="lg" className="mt-6 w-full"><a href={appLink}>Open the app</a></Button>
            <Button variant="ghost" className="mt-2 w-full" onClick={() => void connect()} disabled={busy}>Try again</Button>
          </>
        ) : (
          <>
            <p className="mt-3 text-muted-foreground">
              This signs you in on the app. It can play music, publish tracks you upload, read and send your messages, and count your listening. Only continue if you just tapped Connect in the app. It never sees your password.
            </p>
            <p className="mt-4 truncate text-sm">Signed in as <strong>{user.email}</strong></p>
            <Button size="lg" className="mt-4 w-full" onClick={() => void connect()} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Connect
            </Button>
          </>
        )}
        {failed && <p role="alert" className="mt-4 text-sm text-destructive">Could not connect. Please try again.</p>}
      </main>
    </div>
  );
}
