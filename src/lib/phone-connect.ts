const PENDING = "pending_phone_connect";

/** Keeps the phone app's request through sign-in, including the trip to Google and back. */
export function rememberPhoneConnect(challenge: string) {
  try { window.sessionStorage.setItem(PENDING, challenge); } catch { /* storage blocked: the member taps Connect in the app again */ }
}

/** Address to finish connecting at, once, or null when nothing is waiting. */
export function takePendingPhoneConnect(): string | null {
  try {
    const challenge = window.sessionStorage.getItem(PENDING);
    if (!challenge) return null;
    window.sessionStorage.removeItem(PENDING);
    return `/connect-phone?challenge=${encodeURIComponent(challenge)}`;
  } catch { return null; }
}
