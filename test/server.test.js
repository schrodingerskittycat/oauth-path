// Runs the real server against a mock Anthropic API and a temporary data folder.
// No API key or network access is needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createServer } = require("../server");

const REAL_URL = "https://docs.example-crm.test/oauth/register";

// Mock of /v1/messages: returns one retrieved source plus an answer that cites a
// second URL the agent never retrieved. The server must mark only the first as "web".
function startMockAnthropic() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push(JSON.parse(body));
      const answer = {
        name: "Example CRM",
        score: 3,
        verdict: "Some review before distribution.",
        handsOn: "about 2 h",
        wait: "unknown",
        blocker: "Review of redirect URIs",
        stages: [["you", "10 min", "Register the app"], ["provider", "unknown", "Review"], ["you", "1 h", "Submit"], ["agent", "1 h", "Test"]],
        nuances: ["Redirect URIs are checked."],
        blockers: [["redirect mismatch", "Register the exact URI"]],
        can: ["Write the code"],
        you: ["Create the app"],
        evidence: [
          { claim: "Registration steps", url: REAL_URL },
          { claim: "Invented page", url: "https://made-up.example.org/page" },
        ],
      };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        stop_reason: "end_turn",
        content: [
          { type: "web_search_tool_result", content: [{ type: "web_search_result", url: REAL_URL }] },
          { type: "text", text: JSON.stringify(answer) },
        ],
      }));
    });
  });
  return new Promise((resolve) => srv.listen(0, () => resolve({ srv, seen, base: `http://127.0.0.1:${srv.address().port}` })));
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, () => resolve(`http://127.0.0.1:${server.address().port}`)));
}

async function call(base, method, p, body) {
  const r = await fetch(base + p, {
    method, headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}

function tempData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oauthpath-srv-"));
  for (const f of ["library.json", "questions.json"]) {
    fs.copyFileSync(path.join(__dirname, "..", "data", f), path.join(dir, f));
  }
  return dir;
}

test("a guide comes with its own questions plus the shared ones", async () => {
  const srv = createServer({ dataDir: tempData(), apiKey: "" });
  const base = await listen(srv);
  const g = await call(base, "GET", "/api/guides/github");
  const ids = g.json.guide.questions.map((q) => q.id);
  assert.ok(ids.includes("gh_org"));
  assert.ok(ids.includes("audience"));
  assert.equal(new Set(ids).size, ids.length);
  srv.close();
});

test("the guidance engine is served to the page", async () => {
  const srv = createServer({ dataDir: tempData(), apiKey: "" });
  const base = await listen(srv);
  const r = await fetch(base + "/engine.js");
  assert.equal(r.status, 200);
  assert.match(await r.text(), /applyAnswers/);
  srv.close();
});

test("a generated guide gets the shared questions", async () => {
  const mock = await startMockAnthropic();
  const srv = createServer({ dataDir: tempData(), apiKey: "k", base: mock.base, fetchImpl: fetch });
  const base = await listen(srv);
  const r = await call(base, "POST", "/api/generate", { app: "Example CRM" });
  const g = await call(base, "GET", "/api/guides/" + r.json.guide.slug);
  assert.ok(g.json.guide.questions.some((q) => q.id === "audience"));
  srv.close(); mock.srv.close();
});

test("health reports whether live research is configured, without leaking the key", async () => {
  const srv = createServer({ dataDir: tempData(), apiKey: "" });
  const base = await listen(srv);
  const off = await call(base, "GET", "/api/health");
  assert.equal(off.json.liveResearch, false);
  srv.close();
});

test("library and search work with no API key", async () => {
  const srv = createServer({ dataDir: tempData(), apiKey: "" });
  const base = await listen(srv);
  const list = await call(base, "GET", "/api/guides");
  assert.ok(list.json.guides.length >= 4);
  const s = await call(base, "GET", "/api/search?q=slack");
  assert.equal(s.json.results[0].slug, "slack");
  const g = await call(base, "GET", "/api/guides/github");
  assert.equal(g.json.guide.name, "GitHub");
  const missing = await call(base, "GET", "/api/guides/nope");
  assert.equal(missing.status, 404);
  srv.close();
});

test("a library app is answered from the library without calling the agent", async () => {
  const mock = await startMockAnthropic();
  const srv = createServer({ dataDir: tempData(), apiKey: "k", base: mock.base, fetchImpl: fetch });
  const base = await listen(srv);
  const r = await call(base, "POST", "/api/generate", { app: "GitHub" });
  assert.equal(r.json.cached, true);
  assert.equal(mock.seen.length, 0);
  srv.close(); mock.srv.close();
});

test("an unknown app is researched, tags evidence by retrieval, and is saved", async () => {
  const mock = await startMockAnthropic();
  const dataDir = tempData();
  const srv = createServer({ dataDir, apiKey: "k", base: mock.base, fetchImpl: fetch });
  const base = await listen(srv);
  const r = await call(base, "POST", "/api/generate", { app: "Example CRM" });
  assert.equal(r.status, 200);
  assert.equal(r.json.cached, false);
  const ev = r.json.guide.ev;
  assert.deepEqual(ev[0], ["Registration steps", "web", REAL_URL]);
  assert.equal(ev[1][1], "unv", "a URL the agent never retrieved must not be marked as found");
  assert.equal(ev[1][2], "");
  assert.equal(mock.seen[0].model, "claude-sonnet-4-6");
  assert.ok(fs.existsSync(path.join(dataDir, "generated", r.json.guide.slug + ".json")));

  // Second ask is served from the saved guide, not a new research call.
  const again = await call(base, "POST", "/api/generate", { app: "Example CRM" });
  assert.equal(again.json.cached, true);
  assert.equal(mock.seen.length, 1);

  const search = await call(base, "GET", "/api/search?q=example crm");
  assert.equal(search.json.results[0].source, "agent");
  srv.close(); mock.srv.close();
});

test("live research is refused cleanly when no key is set", async () => {
  const srv = createServer({ dataDir: tempData(), apiKey: "" });
  const base = await listen(srv);
  const r = await call(base, "POST", "/api/generate", { app: "Zorblax CRM" });
  assert.equal(r.status, 503);
  assert.match(r.json.error, /ANTHROPIC_API_KEY/);
  srv.close();
});

test("input is validated", async () => {
  const srv = createServer({ dataDir: tempData(), apiKey: "" });
  const base = await listen(srv);
  assert.equal((await call(base, "POST", "/api/generate", { app: "   " })).status, 400);
  assert.equal((await call(base, "GET", "/api/search?q=")).json.results.length, 0);
  srv.close();
});
