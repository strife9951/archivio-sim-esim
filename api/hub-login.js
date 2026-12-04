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

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return key;
}

function requestHost(req) {
  const forwarded = req.headers["x-forwarded-host"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return String(raw || req.headers.host || "").split(",")[0].trim().toLowerCase();
}

async function readTicket(token, host, secret) {
  const [body, signature] = String(token || "").split(".");
  if (!body || !signature) return null;
  const key = await hmac(secret);
  const ok = await crypto.subtle.verify("HMAC", key, base64UrlToBytes(signature), new TextEncoder().encode(body));
  if (!ok) return null;
  try {
    const ticket = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body)));
    if (ticket.host !== host) return null;
    if (!ticket.email || !String(ticket.email).includes("@")) return null;
    if (!ticket.exp || ticket.exp < Date.now() / 1000) return null;
    return ticket;
  } catch {
    return null;
  }
}

async function signSession(email, secret) {
  const exp = Math.floor(Date.now() / 1000) + WEEK;
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ email, exp })));
  const key = await hmac(secret);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

function hub() {
  return "https://dashboard.pkmn.space/?app=" + encodeURIComponent("https://archivio-sim-esim.vercel.app/");
}

module.exports = async (req, res) => {
  const secret = process.env.ESIM_HUB_SECRET || process.env.HUB_SSO_SECRET;
  if (!secret) {
    res.writeHead(302, { location: hub(), "cache-control": "no-store" });
    res.end();
    return;
  }
  const url = new URL(req.url, "https://archivio-sim-esim.vercel.app");
  const ticket = await readTicket(url.searchParams.get("token"), requestHost(req), secret);
  if (!ticket) {
    res.writeHead(302, { location: hub(), "cache-control": "no-store" });
    res.end();
    return;
  }
  const session = await signSession(ticket.email, secret);
  const cookie = `${COOKIE}=${session}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${WEEK}`;
  res.writeHead(302, {
    "set-cookie": cookie,
    location: "/",
    "cache-control": "no-store",
  });
  res.end();
};
