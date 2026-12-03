import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "./worker.mjs";
const origin = "https://sandbox.invalid";
const session = "cs_test_checkout001";
const secret = "whsec_fixture_only";
const cookieName = "__Host-jeremyai-stripe-test";
function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  let reads = 0;
  const env = {
    SANDBOX_ORIGIN: origin, STRIPE_KIT_TEST_LINK: "https://buy.stripe.com/test_Fixture",
    STRIPE_KIT_PAYMENT_LINK_ID: "plink_001", STRIPE_WEBHOOK_SECRET: secret, STRIPE_KIT_SUBTOTAL_CENTS: "4900",
    ORDERS: { prepare(sql) { const stmt = db.prepare(sql); return { bind(...args) {
      return { async run() { return {meta:{changes:Number(stmt.run(...args).changes)}}; }, async first() { return stmt.get(...args); } };
    } }; } },
    PRIVATE_KITS: { async get(key) {
      assert.equal(key, "kit-ia-dirigeant-demo.txt"); reads++;
      return { body: new Response("fichier factice").body };
    } }
  };
  return {env, db, reads:()=>reads};
}
const request = (path, options={}) => new Request(origin+path,options);
async function start(env) {
  const r = await worker.fetch(request("/stripe/start"), env);
  assert.equal(r.status,303);
  const css = r.headers.get("set-cookie");
  assert.match(css, /Secure; HttpOnly; SameSite=Lax/);
  const cookie = css.split(";")[0];
  const ref = new URL(r.headers.get("location")).searchParams.get("client_reference_id");
  assert.equal(ref, createHash("sha256").update(cookie.slice(cookieName.length+1)).digest("hex"));
  assert.match(r.headers.get("location"),/^https:\/\/buy\.stripe\.com\/test_/);
  return {cookie,ref};
}
function hook(env, type, obj) {
  const body = JSON.stringify({id:"evt_123",type,livemode:false,data:{object:obj}});
  const t = Math.floor(Date.now()/1000);
  const signature = createHmac("sha256",secret).update(t+"."+body).digest("hex");
  return worker.fetch(request("/stripe/webhook",{method:"POST",body,headers:{"Stripe-Signature":`t=${t},v1=${signature}`}}),env);
}
function payment(env, ref, status="paid") {
  return hook(env,"checkout.session.completed",{object:"checkout.session",livemode:false,id:session,payment_intent:"pi_001",
    payment_link:"plink_001",mode:"payment",status:"complete",payment_status:status,currency:"eur",amount_subtotal:4900,amount_total:4900,
    client_reference_id:ref});
}
function refund(env) {
  return hook(env,"charge.refunded",{object:"charge",livemode:false,refunded:true,payment_intent:"pi_001",metadata:{offer:"kit_ia_dirigeant"}});
}
function download(env, cookie="", from=origin) {
  return worker.fetch(request("/stripe/download",{method:"POST",body:new URLSearchParams({session_id:session}),
    headers:{"Cookie":cookie,"Origin":from}}),env);
}
test("confirmation then matching browser downloads only the private sample",async()=>{
  const {env,reads}=fixture();
  const {cookie,ref}=await start(env);
  assert.equal((await download(env,cookie)).status,404);
  assert.equal((await payment(env,ref)).status,200);
  assert.equal((await worker.fetch(request("/stripe/success?session_id="+session,{headers:{Cookie:cookie}}),env)).status,200);
  const r=await download(env,cookie);
  assert.equal(r.status,200); assert.equal(await r.text(),"fichier factice");assert.equal(reads(),1);
  assert.match(r.headers.get("cache-control"),/no-store/);
});
test("an unpaid purchase and the wrong browser cannot access the sample",async()=>{
  const {env,reads}=fixture();
  const {cookie,ref}=await start(env), other=await start(env);
  await payment(env,ref,"unpaid");
  assert.equal((await download(env,cookie)).status,404);
  await payment(env,ref);
  assert.equal((await download(env,other.cookie)).status,404);
  assert.equal((await download(env)).status,404);
  assert.equal((await download(env,cookie,"https://other.invalid")).status,403);
  assert.equal(reads(),0);
});
test("refund before or after payment makes access unavailable, as does expiry",async()=>{
  for (const reason of ["before","after","expiry"]) {
    const {env,db,reads}=fixture();
    const {cookie,ref}=await start(env);
    if(reason==="before") await refund(env);
    await payment(env,ref);
    if(reason==="after") await refund(env);
    if(reason==="expiry") db.exec("UPDATE kit_test_orders SET created_at='2000-01-01 00:00:00'");
    assert.equal((await download(env,cookie)).status,404); assert.equal(reads(),0);
  }
});
test("direct Stripe payment without browser reference and a live checkout URL fail closed",async()=>{
  const {env}=fixture();
  const {cookie}=await start(env);
  await payment(env,undefined);
  assert.equal((await download(env,cookie)).status,404);
  env.STRIPE_KIT_TEST_LINK="https://buy.stripe.com/liveFixture";
  assert.equal((await worker.fetch(request("/stripe/start"),env)).status,503);
});
