// Runs on Orange Sound Guild pages so the Connect button can link this browser in one click.
(() => {
  const post = (type, extra) => window.postMessage(Object.assign({ source: "osg-tracker-ext", type }, extra || {}), window.location.origin);
  const announce = () => {
    try {
      chrome.storage.local.get(["key", "username"], (s) =>
        post("status", { connected: !!(s && s.key), username: (s && s.username) || null, version: chrome.runtime.getManifest().version }),
      );
    } catch (_) {
      /* extension was updated; the page needs a reload */
    }
  };
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const d = event.data;
    if (!d || d.source !== "osg-site") return;
    if (d.type === "ping") announce();
    if (d.type === "connect" && typeof d.key === "string" && d.key.length < 500) {
      chrome.runtime.sendMessage({ type: "connect", key: d.key, origin: window.location.origin }, (reply) => {
        if (chrome.runtime.lastError || !reply || !reply.ok) post("error", { message: (reply && reply.error) || "Could not connect. Try again." });
        announce();
      });
    }
    if (d.type === "disconnect") chrome.runtime.sendMessage({ type: "disconnect" }, () => announce());
  });
  announce();
})();
