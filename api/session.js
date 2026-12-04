const COOKIE = "esim_hub";

function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function cookieOf(req) {
  const raw = req.headers.cookie || "";
  const part = raw.split(";").map((item) => item.trim()).find((item) => item.startsWith(COOKIE + "="));
  return part ? part.slice(COOKIE.length + 1) : "";
}

module.exports = async (req, res) => {
  const secret = process.env.ESIM_HUB_SECRET || process.env.HUB_SSO_SECRET;
  const token = cookieOf(req);
  const [body, signature] = token.split(".");
  if (!secret || !body || !signature) {
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false }));
    return;
  }
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, base64UrlToBytes(signature), new TextEncoder().encode(body));
  if (!ok) {
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false }));
    return;
  }
  try {
    const session = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body)));
    if (!session.email || session.exp < Date.now() / 1000) throw new Error("expired");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify({ ok: true, email: session.email }));
  } catch {
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false }));
  }
};
