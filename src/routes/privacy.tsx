import { createFileRoute, Link } from "@tanstack/react-router";
import { Navbar } from "@/components/Navbar";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Orange Sound Guild" },
      { name: "description", content: "How Orange Sound Guild uses account information, music listening records, payments and visitor statistics." },
      { property: "og:title", content: "Privacy Policy — Orange Sound Guild" },
      { property: "og:description", content: "Information about your data, connected music services and privacy requests." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://orangesoundguild.com/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-12 pb-32 sm:px-6">
        <header className="border-b border-border pb-6">
          <h1 className="text-4xl font-bold tracking-tight">Privacy Policy</h1>
          <p className="mt-2 text-sm text-muted-foreground">Last updated: December 31, 2026</p>
        </header>
        <div className="mt-8 space-y-8 text-sm leading-relaxed text-muted-foreground [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_p]:mb-3 [&_a]:text-primary [&_a]:underline">
          <p>Orange Sound Guild uses information to provide music discovery, member accounts, playlist rooms, listening points and payments. This policy covers the website and its existing listening tools. It also covers the Orange Sound Guild Android test app, where stream tracking is an optional function.</p>
          <section>
            <h2>Information we use</h2>
            <p>Account information includes your email, profile name, avatar, account type and membership details. Content you provide may include music uploads, descriptions, comments, messages, submissions and playlist links.</p>
            <p>Listening records include the member, song, selected playlist or room, listening times, tracking source and points. Connected music accounts may include service usernames and authorization credentials needed for the connection. We use these records to check eligible plays, prevent duplicate credits, display balances and administer playlist participation.</p>
            <p>Purchases, subscriptions and payouts create transaction and accounting records. Remote features, when separately used, also process paired-device information, commands and requested screen images to provide that feature.</p>
          </section>
          <section>
            <h2>Listening tools and your choices</h2>
            <p>The browser tracker and Windows Helper report playback information for the music services you choose to track. Start tracking only when you want listening recorded, and use the tool’s Stop control to stop reporting. Last.fm connections are another way to obtain listening records; not every tracker requires Last.fm.</p>
            <p>Stopping a tracker does not erase plays already credited. Points remain subject to the selected room’s membership, playlist and listening requirements. We do not promise that every song heard will earn a point.</p>
          </section>
          <section>
            <h2>Orange Sound Guild Android app</h2>
            <p>When you connect, the app opens your own member session on the phone. It uses that session to show music, artist pages, friends and messages, to publish songs and cover pictures you choose, to send the messages you write, and to record songs you finish. It opens only the files you pick. It works with the same account content and rules as the website.</p>
            <p>After you choose a room playlist and turn Stream tracking on, the app reads the current song title, artist, duration and playback position from supported Android music sessions. Android calls the permission Notification access. Stream tracking does not read or send the contents of notifications, record audio, use the microphone or control other music apps.</p>
            <p>While tracking is on, including when the screen is locked, song details and the selected playlist are sent to Orange Sound Guild to check song membership and listening time. Confirmed listening records are associated with your member account and room. Pauses, muted music, seeks and unreadable playback do not qualify. Plays during a connection failure are not guaranteed to count.</p>
            <p>The app keeps its connection credentials privately on your phone, excludes them from Android backup, and removes them and closes that phone’s session when you disconnect. Playlist selections and in-progress listening are kept only in memory. Tracking starts off when the app process restarts. Use Stop tracking to stop reporting, Disconnect this phone to remove the local connection, or revoke Notification access in Android settings. A request already accepted by the site may still finish after you stop.</p>
            <p>The Android test app has no advertising or analytics SDK. Turning tracking off or uninstalling does not delete existing account or credited listening records. Use the privacy-request contact below to request deletion. Phone Remote is a separate app and is not part of this mobile app.</p>
          </section>
          <section>
            <h2>Storage, sharing and connected services</h2>
            <p>Account, content, room and accounting information is stored in Lovable Cloud. Public profiles, published music and public posts are visible to other visitors. Room participants and curators can see the membership, submissions and listening information provided by their room features.</p>
            <p>When you choose a connection or payment, the relevant service receives the requests needed for it. These include Google for Google sign-in, Spotify and Last.fm for connected listening features, PayPal for PayPal checkout, and your wallet and blockchain network for wallet payments. Opening external player links or embedded content also connects your browser to the relevant provider, such as Spotify. Those providers have their own privacy policies; this policy does not describe their independent data practices.</p>
          </section>
          <section>
            <h2>Visitor statistics</h2>
            <p>Lovable’s visitor analytics uses no cookies, stores nothing on your device, does not keep IP addresses and does not identify visitors. Lovable collects this data for us. <a href="https://lovable.dev/privacy" target="_blank" rel="noopener noreferrer">Lovable’s privacy policy</a> explains how it handles it.</p>
            <p>It records pages visited, where visitors came from, country, browser, operating system and device type, time on page, page speed, errors, and clicks on buttons and links. Detailed data is kept for 90 days and daily summaries for a year.</p>
            <p>We record clicks and other actions for every visitor, unless your browser sends a Global Privacy Control signal.</p>
            <p>We count basic visit statistics for every visitor: pages visited, time on page, page speed and errors. This uses no cookies and does not identify you.</p>
          </section>
          <section>
            <h2>Cookies and browser preferences</h2>
            <p>Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the same version of the site. It holds no information about you and expires within 7 days.</p>
            <p>The site also keeps sign-in session information and preferences such as your light or dark theme in your browser. This is separate from the cookie-free visitor statistics described above.</p>
          </section>
          <section>
            <h2>Retention and privacy requests</h2>
            <p>Account, content and listening records support the service and its room histories. Transaction and accounting records may need to remain for payment, dispute or legal purposes. Apart from visitor analytics above, this policy does not specify a fixed deletion schedule.</p>
            <p>To request access, correction, account deletion or deletion of personal information, email <a href="mailto:booyakamix@gmail.com">booyakamix@gmail.com</a> using your account email and describe your request. We may need to verify that the account is yours. This contact does not provide an automatic deletion feature, and some records may need to be retained for the purposes above.</p>
          </section>
          <section>
            <h2>Changes to this policy</h2>
            <p>We will update this page when features or data practices change. See also our <Link to="/terms">Terms of Service</Link>.</p>
          </section>
        </div>
      </main>
    </div>
  );
}