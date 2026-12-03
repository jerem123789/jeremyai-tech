// Prototype isolé : ne traite que les événements Stripe en mode test.
import { delivery } from "./delivery.mjs";
const encoder = new TextEncoder();
const PAYMENT_TYPES = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);
const MAX_BODY_BYTES = 256 * 1024;

function result(status, body) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function bodyWithLimit(request) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function authentic(bytes, header, secret, now) {
  const values = (header ?? "").split(",").map(x => x.trim());
  const times = values.filter(x => /^t=\d{1,12}$/.test(x)).map(x => x.slice(2));
  if (times.length !== 1 || Math.abs(now - Number(times[0])) > 300) return false;
  const signatures = values.filter(x => /^v1=[a-f0-9]{64}$/i.test(x)).slice(0, 8);
  if (!signatures.length) return false;
  const prefix = encoder.encode(times[0] + ".");
  const data = new Uint8Array(prefix.length + bytes.length);
  data.set(prefix);
  data.set(bytes, prefix.length);
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const checks = await Promise.all(signatures.map(x => {
    const mac = Uint8Array.from(x.slice(3).match(/.{2}/g), v => parseInt(v, 16));
    return crypto.subtle.verify("HMAC", key, mac, data);
  }));
  return checks.some(Boolean);
}

export async function receive(request, env, now = Math.floor(Date.now() / 1000)) {
  if (new URL(request.url).pathname !== "/stripe/webhook") return result(404, { error: "not_found" });
  if (request.method !== "POST") return result(405, { error: "method_not_allowed" });
  const expected = Number(env.STRIPE_KIT_SUBTOTAL_CENTS);
  if (!env.ORDERS || !String(env.STRIPE_WEBHOOK_SECRET ?? "").startsWith("whsec_") ||
      !/^plink_[a-zA-Z0-9]+$/.test(env.STRIPE_KIT_PAYMENT_LINK_ID ?? "") ||
      !Number.isSafeInteger(expected) || expected <= 0) {
    return result(503, { error: "sandbox_not_configured" });
  }

  let bytes, event;
  try {
    bytes = await bodyWithLimit(request);
    if (!bytes) return result(413, { error: "body_too_large" });
    if (!await authentic(bytes, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET, now)) {
      return result(400, { error: "invalid_signature" });
    }
    event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return result(400, { error: "invalid_request" });
  }

  if (event?.livemode === false && event.type === "charge.refunded") {
    const charge = event.data?.object;
    if (charge?.object !== "charge" || charge.livemode !== false || charge.refunded !== true ||
        charge.metadata?.offer !== "kit_ia_dirigeant" || !/^pi_[a-zA-Z0-9]+$/.test(charge.payment_intent ?? "")) {
      return result(200, { received: true, recorded: false });
    }
    try {
      await env.ORDERS.prepare("INSERT INTO kit_test_revocations (payment_intent_id) VALUES (?) ON CONFLICT DO NOTHING")
        .bind(charge.payment_intent).run();
      return result(200, { received: true, revoked: true });
    } catch {
      return result(503, { error: "storage_unavailable" });
    }
  }

  const session = event?.data?.object;
  if (event?.livemode !== false || !PAYMENT_TYPES.has(event?.type) ||
      !/^evt_[a-zA-Z0-9]+$/.test(event.id ?? "") || session?.object !== "checkout.session" ||
      session.livemode !== false || !/^cs_test_[a-zA-Z0-9]+$/.test(session.id ?? "") ||
      session.payment_link !== env.STRIPE_KIT_PAYMENT_LINK_ID || session.mode !== "payment" ||
      session.status !== "complete" || session.payment_status !== "paid" ||
      session.currency !== "eur" || session.amount_subtotal !== expected ||
      !Number.isSafeInteger(session.amount_total) || session.amount_total < expected ||
      !/^pi_[a-zA-Z0-9]+$/.test(session.payment_intent ?? "")) {
    return result(200, { received: true, recorded: false });
  }

  try {
    const write = await env.ORDERS.prepare(
      "INSERT INTO kit_test_orders (session_id, payment_intent_id, first_event_id, amount_total, browser_ref) " +
      "VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING"
    ).bind(session.id, session.payment_intent, event.id, session.amount_total,
      /^[0-9a-f]{64}$/.test(session.client_reference_id ?? "") ? session.client_reference_id : null).run();
    return result(200, { received: true, recorded: (write.meta?.changes ?? 0) === 1 });
  } catch {
    return result(503, { error: "storage_unavailable" });
  }
}
export default {
  fetch(request, env) {
    return new URL(request.url).pathname === "/stripe/webhook" ? receive(request, env) : delivery(request, env);
  }
};
