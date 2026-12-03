const encoder = new TextEncoder();
const duration = 24 * 60 * 60;
const cookieName = "__Host-jeremyai-stripe-test";
const sessionPattern = /^cs_test_[a-zA-Z0-9]{1,200}$/;
const noncePattern = /^[0-9a-f]{64}$/;
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
};
const hex = data => Array.from(new Uint8Array(data), x => x.toString(16).padStart(2, "0")).join("");
const hash = async nonce => hex(await crypto.subtle.digest("SHA-256", encoder.encode(nonce)));
const respond = (body, status = 200, extra = {}) => new Response(body, {
  status, headers: { ...headers, "Content-Type": "text/plain; charset=UTF-8", ...extra }
});
function cookie(request) {
  const values = (request.headers.get("Cookie") ?? "").split(";").map(x => x.trim())
    .filter(x => x.startsWith(cookieName + "=")).map(x => x.slice(cookieName.length + 1));
  return values.length === 1 && noncePattern.test(values[0]) ? values[0] : null;
}

export async function delivery(request, env) {
  const url = new URL(request.url);
  if (!["/stripe/start", "/stripe/success", "/stripe/download"].includes(url.pathname)) {
    return respond("Page introuvable.", 404);
  }
  // Require a dedicated HTTPS sandbox origin and the actual Stripe test host.
  if (url.protocol !== "https:" || url.origin !== env.SANDBOX_ORIGIN ||
      !/^https:\/\/buy\.stripe\.com\/test_[a-zA-Z0-9]+$/.test(env.STRIPE_KIT_TEST_LINK ?? "") ||
      !env.ORDERS || !env.PRIVATE_KITS) return respond("Téléchargement de test non configuré.", 503);

  if (url.pathname === "/stripe/start") {
    if (request.method !== "GET") return respond("Méthode refusée.", 405);
    const nonce = cookie(request) ?? hex(crypto.getRandomValues(new Uint8Array(32)));
    const payment = new URL(env.STRIPE_KIT_TEST_LINK);
    // Stripe only receives the hash; the browser proof is kept in an HTTPS-only cookie.
    payment.searchParams.set("client_reference_id", await hash(nonce));
    return respond(null, 303, {
      Location: payment.href,
      "Set-Cookie": cookieName + "=" + nonce + "; Max-Age=" + duration + "; Path=/; Secure; HttpOnly; SameSite=Lax"
    });
  }

  if (url.pathname === "/stripe/success") {
    if (request.method !== "GET") return respond("Méthode refusée.", 405);
    const id = url.searchParams.get("session_id") ?? "";
    if (!sessionPattern.test(id) || !cookie(request)) return respond("Reprenez sur le navigateur utilisé pour le test.", 404);
    return respond('<!doctype html><html lang="fr"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kit IA Dirigeant : test Stripe</title><h1>Téléchargement de test</h1><p>Aucun débit réel. Le fichier est disponible uniquement après confirmation par Stripe.</p><form method="post" action="/stripe/download"><input type="hidden" name="session_id" value="' + id + '"><button>Télécharger le fichier de test</button></form></html>', 200, {"Content-Type":"text/html; charset=UTF-8"});
  }

  if (request.method !== "POST") return respond("Méthode refusée.", 405);
  if (request.headers.get("Origin") !== url.origin) return respond("Requête refusée.", 403);
  const nonce = cookie(request);
  if (!nonce) return respond("Téléchargement non disponible.", 404);
  if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) {
    return respond("Requête invalide.", 400);
  }
  const reader = request.body?.getReader();
  if (!reader) return respond("Requête invalide.", 400);
  let length = 0;
  let form = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 512) {
        await reader.cancel();
        return respond("Requête invalide.", 400);
      }
      form += new TextDecoder().decode(part.value);
    }
  } finally { reader.releaseLock(); }
  const id = new URLSearchParams(form).get("session_id") ?? "";
  if (!sessionPattern.test(id)) return respond("Téléchargement non disponible.", 404);
  try {
    const order = await env.ORDERS.prepare(
      "SELECT o.session_id FROM kit_test_orders o WHERE o.session_id = ? AND o.browser_ref = ? " +
      "AND o.created_at >= datetime('now', '-24 hours') " +
      "AND NOT EXISTS (SELECT 1 FROM kit_test_revocations r WHERE r.payment_intent_id = o.payment_intent_id)"
    ).bind(id, await hash(nonce)).first();
    if (!order) return respond("Téléchargement non disponible. Si votre paiement vient d’être confirmé, revenez en arrière et réessayez dans quelques instants.", 404);
    // Never serve the real kit in the sandbox. The private test bucket contains a harmless sample.
    const asset = await env.PRIVATE_KITS.get("kit-ia-dirigeant-demo.txt");
    if (!asset?.body) return respond("Fichier de test indisponible.", 503);
    return respond(asset.body, 200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="kit-ia-dirigeant-demo.txt"'
    });
  } catch {
    return respond("Service de test indisponible.", 503);
  }
}
