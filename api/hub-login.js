const COOKIE = "esim_hub";
const WEEK = 60 * 60 * 24 * 7;

function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hmac(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function requestHost(req) {
  const forwarded = req.headers["x-forwarded-host"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return String(raw || req.headers.host || "").split(",")[0].trim().toLowerCase();
}

function originFor(host) {
  return `https://${host || "esim.pkmn.space"}`;
}

async function readTicket(token, host, secrets) {
  const [body, signature] = String(token || "").split(".");
  if (!body || !signature) return null;
  for (const secret of secrets) {
    const key = await hmac(secret);
    const ok = await crypto.subtle.verify("HMAC", key, base64UrlToBytes(signature), new TextEncoder().encode(body));
    if (!ok) continue;
    try {
      const ticket = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body)));
      if (ticket.host !== host && ticket.host !== "esim.pkmn.space" && ticket.host !== "archivio-sim-esim.vercel.app") return null;
      if (!ticket.email || !String(ticket.email).includes("@")) return null;
      if (!ticket.exp || ticket.exp < Date.now() / 1000) return null;
      return ticket;
    } catch {
      return null;
    }
  }
  return null;
}

async function signSession(email, secret) {
  const exp = Math.floor(Date.now() / 1000) + WEEK;
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ email, exp })));
  const key = await hmac(secret);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

function secretsFromEnv() {
  return [process.env.ESIM_HUB_SECRET, process.env.HUB_SSO_SECRET].map((value) => value && value.trim()).filter(Boolean);
}

module.exports = async (req, res) => {
  const host = requestHost(req);
  const origin = originFor(host);
  const home = `${origin}/`;
  const secrets = secretsFromEnv();
  const url = new URL(req.url, origin);
  const ticket = secrets.length ? await readTicket(url.searchParams.get("token"), host, secrets) : null;
  const next = url.searchParams.get("next");
  const destination = next && next.startsWith("/") && !next.startsWith("//") ? `${origin}${next}` : home;
  if (!ticket) {
    res.writeHead(302, { location: home, "cache-control": "no-store" });
    res.end();
    return;
  }
  const session = await signSession(ticket.email, secrets[0]);
  const cookie = `${COOKIE}=${session}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${WEEK}`;
  res.writeHead(302, {
    "set-cookie": cookie,
    location: destination,
    "cache-control": "no-store",
  });
  res.end();
};
