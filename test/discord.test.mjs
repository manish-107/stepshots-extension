import test from "node:test";
import assert from "node:assert/strict";
import { batches, message, send, WEBHOOK } from "../src/discord.js";
import { cleanUrl, siteAllowed } from "../src/store.js";

const pic = (size) => ({ blob: new Blob([new Uint8Array(size)], { type: "image/png" }) });
const report = (n, extra = {}) => ({ id: "ab12", kind: "Bug", title: "Fee missing", details: "", started: "", sent: 0,
  shots: Array.from({ length: n }, (_, i) => ({ note: `note ${i}`, url: "https://a.test/x", title: "t", steps: [], width: 1, height: 1 })), ...extra });

test("splits by count and by size", () => {
  assert.deepEqual(batches(Array.from({ length: 20 }, () => pic(10))).map((b) => b.length), [9, 9, 2]);
  assert.deepEqual(batches([pic(5e6), pic(5e6), pic(1e6)]).map((b) => b.length), [1, 2]);
});

test("the fullest message stays under Discord's 2,000 characters", () => {
  const r = report(60, { details: "*".repeat(1500), title: "_".repeat(140) });
  r.shots.forEach((s) => { s.note = "*".repeat(300); s.url = `https://a.test/${"a".repeat(270)}`; });
  assert.ok(message(r, "x".repeat(60), 0, 7).length <= 2000);
});

test("a short message", () => {
  const r = report(3, { title: "Total is wrong" });
  r.shots[1].note = "";
  assert.equal(message(r, "Tess", 0, 1), "**Bug: Total is wrong**\n\n1. note 0\n3. note 2\n\n<https://a.test/x> · from Tess");
  assert.equal(message(r, "Tess", 1, 2), "**Bug: Total is wrong** (2 of 2)");
});

test("continues after a failed message instead of sending twice", async (t) => {
  const seen = [];
  let fail = true;
  t.mock.method(globalThis, "fetch", async (_url, { body }) => {
    if (seen.length === 1 && fail) { fail = false; return new Response('{"message":"down"}', { status: 500 }); }
    seen.push([...body.keys()].length);
    return new Response("{}");
  });
  const r = report(12), pictures = r.shots.map(() => pic(10));
  const onSent = (n) => { r.sent = n; };
  await assert.rejects(send("https://x", r, pictures, "", onSent), /down/);
  await send("https://x", r, pictures, "", onSent);
  assert.deepEqual(seen, [11, 4]); // text + 9 shots + report.json, then text + 3 shots
});

test("hides secrets in links", () => {
  assert.equal(cleanUrl("https://u:p@a.test/x?id=5&access_token=abc&code=9#id_token=zz"), "https://a.test/x?id=5&access_token=hidden&code=hidden");
  assert.equal(cleanUrl("https://a.test/#/cart"), "https://a.test/#/cart");
});

test("site list", () => {
  assert.ok(siteAllowed("https://any.test/", ""));
  assert.ok(siteAllowed("https://dev.shop.test/a", "shop.test"));
  assert.ok(siteAllowed("http://localhost:3000/", "https://localhost:3000/\nother.test"));
  assert.ok(!siteAllowed("http://localhost:3001/", "localhost:3000"));
  assert.ok(!siteAllowed("https://notshop.test/", "shop.test"));
});

test("webhook links", () => {
  assert.ok(WEBHOOK.test("https://discord.com/api/webhooks/123/ab-C_d"));
  assert.ok(!WEBHOOK.test("https://discord.com.evil.test/api/webhooks/123/abc"));
});
