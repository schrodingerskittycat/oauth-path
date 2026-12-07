const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { researchXai } = require("../lib/research");
const { createServer } = require("../server");

const dataDir = path.join(__dirname, "..", "data");

// A response shaped like the Responses API docs: message -> output_text with url_citation annotations.
const grokReply = {
  output: [
    { type: "web_search_call", id: "ws_1" },
    {
      type: "message",
      content: [{
        type: "output_text",
        text: "{\"name\":\"Demo\"}",
        annotations: [
          { type: "url_citation", url: "https://docs.example.com/oauth", title: "1" },
          { type: "url_citation", url: "https://docs.example.com/review", title: "2" },
        ],
      }],
    },
  ],
};

test("researchXai sends the web_search tool and reads text and cited URLs", async () => {
  let sent = null;
  const fakeFetch = async (url, opts) => {
    sent = { url, body: JSON.parse(opts.body), auth: opts.headers.authorization };
    return { ok: true, json: async () => grokReply };
  };
  const { text, urls } = await researchXai("Demo", { key: "k", fetchImpl: fakeFetch });
  assert.equal(sent.url, "https://api.x.ai/v1/responses");
  assert.equal(sent.auth, "Bearer k");
  assert.deepEqual(sent.body.tools, [{ type: "web_search" }]);
  assert.equal(text, "{\"name\":\"Demo\"}");
  assert.deepEqual([...urls].sort(), ["https://docs.example.com/oauth", "https://docs.example.com/review"]);
});

test("researchXai reports upstream failures", async () => {
  const failing = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(researchXai("Demo", { key: "bad", fetchImpl: failing }), /Upstream error 401/);
});

test("health reports Grok as the provider when its key is set", async () => {
  const server = createServer({ apiKey: "", xaiKey: "xk", dataDir });
  await new Promise((r) => server.listen(0, r));
  const base = "http://localhost:" + server.address().port;
  try {
    const d = await (await fetch(base + "/api/health")).json();
    assert.equal(d.liveResearch, true);
    assert.equal(d.provider, "grok");
    assert.equal(d.model, "grok-4.7");
  } finally {
    server.close();
  }
});
