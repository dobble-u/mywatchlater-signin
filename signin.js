const EXTENSION_ID = "bkdookojcllllkhhnmmnkljjhpalbahe";
const SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
const EDIT_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
const status = document.getElementById("status");
const button = document.getElementById("connect");
let nonce = new URLSearchParams(location.hash.slice(1)).get("request");
history.replaceState(null, "", location.pathname);
let finished = false;
const show = text => { status.textContent = text; };
const send = message => new Promise((resolve, reject) => {
  try { chrome.runtime.sendMessage(EXTENSION_ID, { ...message, nonce }, result => {
    if (chrome.runtime.lastError || !result?.ok) reject(new Error("HANDOFF_FAILED"));
    else resolve(result);
  }); } catch { reject(new Error("HANDOFF_FAILED")); }
});
async function end(message) {
  finished = true; button.disabled = true;
  try { await send({ type: "cancel" }); } catch { /* Do not display raw errors. */ }
  nonce = null; show(message);
}
const expiry = setTimeout(() => { if (!finished) end("This connection request expired. Start again from the extension."); }, 5 * 60 * 1000);
document.getElementById("cancel").addEventListener("click", () => {
  clearTimeout(expiry); end("Cancelled. You may close this page.");
});
async function init() {
  if (location.protocol !== "https:" || !/^[a-f0-9]{64}$/.test(nonce ?? "") || !globalThis.chrome?.runtime?.sendMessage) throw new Error();
  const config = await send({ type: "ready" });
  if (finished) return;
  if (!/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(config.clientId)) throw new Error();
  const scopes = config.edit === true ? [SCOPE, EDIT_SCOPE] : [SCOPE];
  button.textContent = config.edit === true ? "Connect Google — enable playlist editing" : "Connect Google — read-only";
  document.getElementById("permission").textContent = config.edit === true ? "Editing access requested. Google grants broader YouTube editing capabilities; MyWatchLater uses them only to remove playlist entries after your confirmation. No uploaded video deletion." : "Read-only access to your YouTube playlists.";
  // Google requires the current library to load from its own origin.
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client"; script.async = true;
    script.onload = resolve; script.onerror = reject; document.head.append(script);
  });
  if (finished) return;
  const client = google.accounts.oauth2.initTokenClient({
    client_id: config.clientId, scope: scopes.join(" "), include_granted_scopes: false,
    callback: async response => {
      if (finished) return;
      finished = true; button.disabled = true; clearTimeout(expiry);
      try {
        if (response.error || !google.accounts.oauth2.hasGrantedAllScopes(response, ...scopes)) throw new Error();
        const grant = { access_token: response.access_token, token_type: response.token_type, expires_in: response.expires_in, scope: response.scope };
        await send({ type: "grant", grant });
        grant.access_token = "";
        show("Connected. Return to MyWatchLater. Playlists load automatically if enabled; otherwise click Read my playlists. You may close this page.");
      } catch {
        try { await send({ type: "cancel" }); } catch {}
        show("Authorization or handoff failed. Start again from the extension; share only a short Google error name if one appeared.");
      } finally { response.access_token = ""; nonce = null; }
    },
    error_callback: () => { end("Google's sign-in window could not complete. Start again from the extension."); }
  });
  button.disabled = false;
  show(config.edit === true ? "Ready. Click Connect Google to approve YouTube editing access." : "Ready. Click Connect Google to approve read-only YouTube access.");
  button.addEventListener("click", () => {
    if (finished) return;
    button.disabled = true; show("Complete the Google authorization popup.");
    // Empty prompt avoids GIS's default forced account chooser, while allowing
    // Google to request authentication/consent when required. Not silent refresh.
    try { client.requestAccessToken({ prompt: "" }); }
    catch { end("Unable to open Google authorization. Start again from the extension."); }
  });
}
init().catch(() => { finished = true; button.disabled = true; clearTimeout(expiry); nonce = null; show("No valid extension request. Open this page using MyWatchLater in Edge; ensure the extension is enabled."); });
