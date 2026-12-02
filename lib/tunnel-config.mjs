/**
 * Public tunnel config.
 *
 * `url` is `tls://relay.example.com:9443`; `token` is the shared secret whose
 * hash names the tunnel. The token is persisted (it has to be) but it never
 * leaves the host: `status()`/`config()` report only its presence and the
 * derived tunnel id.
 */
export function normalizeTunnel(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const url = typeof value.url === "string" ? value.url.trim() : "";
  const token = typeof value.token === "string" ? value.token.trim() : "";
  if (url === "" || token === "") return null;
  // Accept what people actually type: an address and a port. "auto" means TLS;
  // a relay without a certificate must be entered as tcp:// (see lib/tunnel.mjs).
  let normalized = url;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(normalized)) {
    if (!/^[A-Za-z0-9._~-]+(:\d+)?$/.test(normalized) && !/^\[[0-9a-fA-F:]+\](:\d+)?$/.test(normalized)) {
      return null;
    }
    normalized = `auto://${normalized}`;
  }
  let protocol = "";
  try { protocol = new URL(normalized).protocol; } catch { return null; }
  if (!["auto:", "tls:", "tcp:", "wss:", "https:"].includes(protocol)) return null;
  const caFile = typeof value.caFile === "string" ? value.caFile.trim() : "";
  return { url: normalized, token, caFile, insecure: value.insecure === true };
}
