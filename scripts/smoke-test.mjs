#!/usr/bin/env node
// End-to-end checks mirroring the assignment's automated grader.
// Usage: node scripts/smoke-test.mjs <base-url>      (or set BASE_URL)
// TTL checks that use x-test-now-ms need the server running with TEST_MODE=1.

const base = (process.argv[2] || process.env.BASE_URL || "").replace(/\/+$/, "");
if (!base) {
  console.error("Usage: node scripts/smoke-test.mjs <base-url>");
  process.exit(2);
}

let failures = 0;
function check(name, cond, extra = "") {
  if (cond) console.log(`  PASS  ${name}`);
  else {
    failures++;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

async function req(method, path, { body, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, type: res.headers.get("content-type") || "", text, json };
}

const isJson = (r) => r.type.includes("application/json") && r.json !== undefined;
const create = (body, headers) => req("POST", "/api/pastes", { body, headers });
const fetchPaste = (id, headers) => req("GET", `/api/pastes/${id}`, { headers });

console.log(`Testing ${base}\n`);

console.log("Service");
const h = await req("GET", "/api/healthz");
check("healthz 200 + JSON", h.status === 200 && isJson(h), h.text);
check("healthz ok:true", h.json?.ok === true, h.text);

console.log("Creation");
const c = await create({ content: "hello <script>alert(1)</script> world" });
check("create 2xx + JSON", c.status >= 200 && c.status < 300 && isJson(c), c.text);
check("returns id + url", typeof c.json?.id === "string" && typeof c.json?.url === "string");
const u = new URL(c.json.url);
check("url points to /p/:id on this domain", u.pathname === `/p/${c.json.id}` && u.host === new URL(base).host, c.json.url);

console.log("Retrieval");
const f = await fetchPaste(c.json.id);
check("API fetch returns original content", f.status === 200 && f.json?.content === "hello <script>alert(1)</script> world", f.text);
check("unlimited -> remaining_views null, expires_at null", f.json?.remaining_views === null && f.json?.expires_at === null, f.text);
const p = await req("GET", `/p/${c.json.id}`);
check("HTML view 200 text/html", p.status === 200 && p.type.includes("text/html"));
check("HTML contains escaped content", p.text.includes("hello &lt;script&gt;alert(1)&lt;/script&gt; world"));
check("HTML does not contain raw script", !p.text.includes("<script>alert(1)</script>"));

console.log("View limits");
const v1 = await create({ content: "one", max_views: 1 });
const a = await fetchPaste(v1.json.id);
check("max_views=1: first fetch 200, remaining 0", a.status === 200 && a.json?.remaining_views === 0, a.text);
const b = await fetchPaste(v1.json.id);
check("max_views=1: second fetch 404 JSON", b.status === 404 && isJson(b), b.text);
const v2 = await create({ content: "two", max_views: 2 });
const r1 = await fetchPaste(v2.json.id), r2 = await fetchPaste(v2.json.id), r3 = await fetchPaste(v2.json.id);
check("max_views=2: 200, 200, 404", r1.status === 200 && r2.status === 200 && r3.status === 404, `${r1.status},${r2.status},${r3.status}`);
check("max_views=2: remaining 1 then 0", r1.json?.remaining_views === 1 && r2.json?.remaining_views === 0);
const hp = await req("GET", `/p/${v2.json.id}`);
check("HTML view of exhausted paste -> 404", hp.status === 404);

console.log("TTL (requires TEST_MODE=1)");
const now = Date.now();
const t = await create({ content: "ttl", ttl_seconds: 60 }, { "x-test-now-ms": String(now) });
const before = await fetchPaste(t.json.id, { "x-test-now-ms": String(now + 59_000) });
check("available before expiry", before.status === 200, before.text);
check("expires_at is ISO", before.json?.expires_at === new Date(now + 60_000).toISOString(), before.json?.expires_at);
const after = await fetchPaste(t.json.id, { "x-test-now-ms": String(now + 60_001) });
check("404 after expiry", after.status === 404 && isJson(after), after.text);
const htmlAfter = await req("GET", `/p/${t.json.id}`, { headers: { "x-test-now-ms": String(now + 61_000) } });
check("HTML 404 after expiry", htmlAfter.status === 404);

console.log("Combined");
const cb = await create({ content: "both", ttl_seconds: 100, max_views: 5 }, { "x-test-now-ms": String(now) });
const cb1 = await fetchPaste(cb.json.id, { "x-test-now-ms": String(now + 1000) });
const cb2 = await fetchPaste(cb.json.id, { "x-test-now-ms": String(now + 200_000) });
check("TTL triggers first", cb1.status === 200 && cb2.status === 404);
const cv = await create({ content: "both2", ttl_seconds: 1000, max_views: 1 });
await fetchPaste(cv.json.id);
const cv2 = await fetchPaste(cv.json.id);
check("view limit triggers first", cv2.status === 404);

console.log("Errors");
for (const [name, body] of [
  ["missing content", {}],
  ["empty content", { content: "" }],
  ["non-string content", { content: 123 }],
  ["ttl 0", { content: "x", ttl_seconds: 0 }],
  ["ttl float", { content: "x", ttl_seconds: 1.5 }],
  ["ttl string", { content: "x", ttl_seconds: "10" }],
  ["max_views 0", { content: "x", max_views: 0 }],
  ["max_views negative", { content: "x", max_views: -1 }],
  ["array body", []],
  ["malformed JSON", "{not json"],
]) {
  const r = await create(body);
  check(`invalid: ${name} -> 4xx JSON`, r.status >= 400 && r.status < 500 && isJson(r) && typeof r.json.error === "string", `${r.status} ${r.text}`);
}
const missing = await fetchPaste("doesnotexist");
check("missing paste -> 404 JSON", missing.status === 404 && isJson(missing));
const missingHtml = await req("GET", "/p/doesnotexist");
check("missing paste HTML -> 404", missingHtml.status === 404);

console.log("Concurrency");
const cc = await create({ content: "race", max_views: 3 });
const results = await Promise.all(Array.from({ length: 20 }, () => fetchPaste(cc.json.id)));
const oks = results.filter((r) => r.status === 200);
check("20 parallel fetches of max_views=3 -> exactly 3 x 200", oks.length === 3, `got ${oks.length}`);
check("no negative remaining_views", oks.every((r) => r.json.remaining_views >= 0));
check("others are 404", results.filter((r) => r.status === 404).length === 17);

console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
