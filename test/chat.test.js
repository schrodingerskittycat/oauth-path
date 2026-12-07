const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const C = require("../lib/chat");
const G = require("../lib/guides");
const { createServer } = require("../server");

const dataDir = path.join(__dirname, "..", "data");
const library = G.loadLibrary(dataDir);
const all = [...library, ...G.loadGenerated(dataDir)];
const find = (slug) => all.find((g) => g.slug === slug);

const demo = {
  slug: "demo", name: "Demo", aliases: ["demo app"], verdict: "A demo guide.", handsOn: "an afternoon",
  wait: "two weeks", blocker: "a missing redirect URL",
  stages: [
    ["you", "minutes", "Create the app in the console."],
    ["you", "minutes", "Sign in and approve the consent screen."],
    ["provider", "two weeks", "The provider reviews the app."],
  ],
  nuances: ["Scopes you do not use must be removed."],
  blockers: [["Redirect URL rejected", "Add the exact callback URL in the console."]],
  can: ["Create the app"], you: ["Approve consent"], ev: [],
};

test("a step number in the question returns that step", () => {
  const a = C.answer("what is step 2?", demo);
  assert.equal(a.found, true);
  assert.equal(a.step, 2);
  assert.match(a.text, /^Step 2:/);
});

test("'log in' matches a step that says sign in and consent", () => {
  const a = C.answer("how do I log in?", demo);
  assert.equal(a.found, true);
  assert.equal(a.step, 2);
});

test("a question about waiting finds the timing or review step", () => {
  const a = C.answer("how long will approval take?", demo);
  assert.equal(a.found, true);
  assert.ok(a.step === 3 || /Time|review/.test(a.text), a.text);
});

test("an error or stuck question finds the matching blocker", () => {
  const a = C.answer("I am stuck, the redirect is rejected", demo);
  assert.equal(a.found, true);
  assert.match(a.text, /Blocker: If Redirect URL rejected/);
  assert.equal(a.step, null);
});

test("a question the guide does not cover says so instead of guessing", () => {
  const a = C.answer("what is the weather in Lisbon", demo);
  assert.equal(a.found, false);
  assert.equal(a.text, C.NOT_FOUND);
});

test("findGuide picks a guide by name or alias inside a question", () => {
  assert.equal(C.findGuide("how do I set up Dropbox?", all).slug, "dropbox-api");
  assert.equal(C.findGuide("Is the demo app hard?", [demo]).slug, "demo");
  assert.equal(C.findGuide("what is the weather", all), null);
});

test("every guide in the library answers a timing question", () => {
  for (const g of all) {
    const a = C.answer("how long does it take to get approved?", g);
    assert.equal(a.found, true, g.slug + " had no answer");
  }
});

test("with a key, the model answers from the guide and sees only that guide", async () => {
  let sent = null;
  const fakeFetch = async (url, opts) => {
    sent = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ content: [{ type: "text", text: "Step 2 covers signing in." }] }) };
  };
  const server = createServer({ apiKey: "test-key", fetchImpl: fakeFetch, dataDir });
  await new Promise((r) => server.listen(0, r));
  const base = "http://localhost:" + server.address().port;
  try {
    const r = await fetch(base + "/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: "dropbox-api", question: "how do I log in?" }) });
    const d = await r.json();
    assert.equal(d.mode, "model");
    assert.equal(d.text, "Step 2 covers signing in.");
    assert.match(sent.messages[0].content, /Dropbox API|dropbox/i);
    assert.doesNotMatch(sent.messages[0].content, /zoom|hubspot/i);
  } finally {
    server.close();
  }
});

test("if the model call fails, the guide-text answer is used", async () => {
  const failing = async () => ({ ok: false, status: 500, json: async () => ({}) });
  const server = createServer({ apiKey: "test-key", fetchImpl: failing, dataDir });
  await new Promise((r) => server.listen(0, r));
  const base = "http://localhost:" + server.address().port;
  try {
    const r = await fetch(base + "/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: "dropbox-api", question: "what is step 1?" }) });
    const d = await r.json();
    assert.equal(d.mode, "guide");
    assert.equal(d.step, 1);
  } finally {
    server.close();
  }
});

test("chat endpoint answers from the guide with no key", async () => {
  const server = createServer({ apiKey: "" });
  await new Promise((r) => server.listen(0, r));
  const base = "http://localhost:" + server.address().port;
  try {
    const post = (body) => fetch(base + "/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    const ok = await post({ slug: "dropbox-api", question: "what is step 1?" });
    assert.equal(ok.status, 200);
    const d = await ok.json();
    assert.equal(d.mode, "guide");
    assert.equal(d.guide.slug, "dropbox-api");
    assert.equal(d.step, 1);

    const none = await post({ question: "what is the weather" });
    const nd = await none.json();
    assert.equal(nd.mode, "none");
    assert.equal(nd.guide, null);

    assert.equal((await post({ slug: "dropbox-api", question: "" })).status, 400);
    assert.equal((await post({ slug: "no-such-guide", question: "hi" })).status, 404);
  } finally {
    server.close();
  }
});
