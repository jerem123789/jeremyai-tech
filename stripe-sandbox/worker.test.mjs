import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { receive } from "./worker.mjs";
const now = 1780000000;
const secret = "whsec_fixture_only";
const base = {
  id: "evt_001", type: "checkout.session.completed", livemode: false,
  data: { object: {
    object: "checkout.session", livemode: false, id: "cs_test_001", payment_intent: "pi_001",
    payment_link: "plink_001", mode: "payment", status: "complete", payment_status: "paid",
    currency: "eur", amount_subtotal: 4900, amount_total: 4900
  } }
};
function fixture() {
  const rows = new Map();
  const env = {
    STRIPE_WEBHOOK_SECRET: secret, STRIPE_KIT_PAYMENT_LINK_ID: "plink_001",
    STRIPE_KIT_SUBTOTAL_CENTS: "4900",
    ORDERS: { prepare(sql) {
      assert.match(sql, /ON CONFLICT DO NOTHING$/);
      return { bind(...args) { return { async run() {
        if (rows.has(args[0]) || [...rows.values()].some(x => x[1] === args[1] || x[2] === args[2])) return { meta: { changes: 0 } };
        rows.set(args[0], args);
        return { meta: { changes: 1 } };
      } }; } };
    } }
  };
  return { rows, env };
}
function signed(event = base, timestamp = now, alter = false, rotation = false) {
  const body = JSON.stringify(event);
  const signature = createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
  return new Request("https://sandbox.invalid/stripe/webhook", {
    method: "POST", body: body + (alter ? " " : ""),
    headers: { "Stripe-Signature": `t=${timestamp},${rotation ? "v1=" + "a".repeat(64) + "," : ""}v1=${signature}` }
  });
}
test("a confirmed sandbox payment records one order", async () => {
  const { rows, env } = fixture();
  const r = await receive(signed(base, now, false, true), env, now);
  assert.equal(r.status, 200); assert.equal((await r.json()).recorded, true); assert.equal(rows.size, 1);
});
test("duplicate events and later events for the same checkout do not duplicate orders", async () => {
  const { rows, env } = fixture();
  await receive(signed(), env, now);
  assert.equal((await (await receive(signed(), env, now)).json()).recorded, false);
  assert.equal((await (await receive(signed({ ...base, id: "evt_002", type: "checkout.session.async_payment_succeeded" }), env, now)).json()).recorded, false);
  assert.equal(rows.size, 1);
});
test("forged, expired or future signatures do not record an order", async () => {
  const { env, rows } = fixture();
  for (const req of [signed(base, now, true), signed(base, now - 301), signed(base, now + 301)]) assert.equal((await receive(req, env, now)).status, 400);
  assert.equal(rows.size, 0);
});
test("refused, unpaid, wrong link, wrong amount and production events are ignored", async () => {
  const { env, rows } = fixture();
  for (const patch of [{payment_status:"unpaid"}, {payment_link:"plink_002"}, {amount_subtotal:100}, {livemode:true}]) {
    const event = { ...base, data: { object: { ...base.data.object, ...patch } } };
    assert.equal((await (await receive(signed(event), env, now)).json()).recorded, false);
  }
  for (const event of [{...base, livemode:true},{...base,type:"checkout.session.async_payment_failed"}]) {
    assert.equal((await (await receive(signed(event), env, now)).json()).recorded, false);
  }
  assert.equal(rows.size, 0);
});
test("unconfigured or unavailable storage responds 503 so Stripe can retry", async () => {
  const { env } = fixture();
  assert.equal((await receive(signed(), {}, now)).status, 503);
  env.ORDERS.prepare = () => { throw new Error("offline"); };
  assert.equal((await receive(signed(), env, now)).status, 503);
});
