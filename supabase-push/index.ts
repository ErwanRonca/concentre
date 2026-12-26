/* Concentré : fonction Supabase « push », appelée par la base quand un rappel arrive à l'heure (supabase-notifications.sql).
   Réglages : désactiver « Verify JWT » ; secret VAPID_PRIVEE = la clé privée. Le secret d'appel vient de la base et y est vérifié.
   Chiffrement : RFC 8291 (aes128gcm) ; signature : RFC 8292 (VAPID). Aucune dépendance. */
const BASE = "https://hujzumazyaomuqrzgoye.supabase.co", CLE = "sb_publishable_zQR_bTHGeoCwdXP0ets3gw_P5KpeyYf", SITE = "https://concentre.vercel.app";
const enc = new TextEncoder();
const de64 = (t: string) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const en64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const colle = (...L: Uint8Array[]) => { const o = new Uint8Array(L.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of L) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (sel: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sel, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));

/* eph et sel ne sont donnés que par le test */
export async function chiffre(texte: string, p256dh: string, auth: string, eph?: CryptoKeyPair, sel?: Uint8Array) {
  const ua = de64(p256dh), k = eph || await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair, s = sel || crypto.getRandomValues(new Uint8Array(16));
  const moi = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []) }, k.privateKey, 256));
  const ikm = await hkdf(de64(auth), commun, colle(enc.encode("WebPush: info\0"), ua, moi), 32);
  const cek = await hkdf(s, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), iv = await hkdf(s, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), colle(enc.encode(texte), new Uint8Array([2]))));
  return colle(s, new Uint8Array([0, 0, 16, 0, moi.length]), moi, c);
}
export async function vapid(endpoint: string, publique: string, privee: string) {
  const p = de64(publique), cle = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: en64(p.slice(1, 33)), y: en64(p.slice(33, 65)), d: privee }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const t = en64(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))) + "." + en64(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: SITE })));
  return "vapid t=" + t + "." + en64(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, enc.encode(t)))) + ", k=" + publique;
}
const rpc = (fn: string, corps: unknown) => fetch(BASE + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: CLE, "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export async function traite(q: Request, privee: string) {
  const secret = q.headers.get("x-concentre") || "";
  if (!secret) return new Response("non", { status: 401 });
  const r = await rpc("push_a_envoyer", { p_secret: secret });
  if (!r.ok) return new Response("non", { status: 403 });
  const L = await r.json() as { endpoint: string; p256dh: string; auth: string; titre: string; texte: string; publique: string }[];
  const codes = await Promise.all(L.map(async x => {
    try {
      const e = await fetch(x.endpoint, { method: "POST", redirect: "manual", headers: { Authorization: await vapid(x.endpoint, x.publique, privee), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "300", Urgency: "high" }, body: await chiffre(JSON.stringify({ titre: x.titre, texte: x.texte }), x.p256dh, x.auth) });
      if (e.status === 404 || e.status === 410) await rpc("push_mort", { p_secret: secret, p_endpoint: x.endpoint });
      return e.status;
    } catch (_) { return 0; }
  }));
  return Response.json({ codes });
}
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D) D.serve((q: Request) => traite(q, D.env.get("VAPID_PRIVEE") || ""));
