// OAuth path server. Zero dependencies, Node 18+.
// Run: ANTHROPIC_API_KEY=... node server.js   then open http://localhost:3000
// Without a key the library, search and saved guides still work; only live research is off.
const http = require("http");
const fs = require("fs");
const path = require("path");
const G = require("./lib/guides");
const { research, researchXai, parseAgentJson, normalize } = require("./lib/research");
const C = require("./lib/chat");
const engine = require("./public/engine.js");

const RATE_PER_MIN = 5;

function createServer(opts = {}) {
  const dataDir = opts.dataDir || path.join(__dirname, "data");
  const publicDir = opts.publicDir || path.join(__dirname, "public");
  const apiKey = opts.apiKey !== undefined ? opts.apiKey : process.env.ANTHROPIC_API_KEY;
  const base = opts.base || process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com";
  const model = opts.model || process.env.MODEL || "claude-sonnet-4-6";
  // Grok (xAI) is used for research when its key is set. Anthropic is used otherwise.
  const xaiKey = opts.xaiKey !== undefined ? opts.xaiKey : process.env.XAI_API_KEY;
  const xaiBase = opts.xaiBase || process.env.XAI_BASE_URL || "https://api.x.ai";
  const xaiModel = opts.xaiModel || process.env.XAI_MODEL || "grok-4.7";
  const fetchImpl = opts.fetchImpl || fetch;
  const now = opts.now || (() => new Date());
  const hits = new Map();

  const library = () => G.loadLibrary(dataDir);
  const sharedQuestions = () => G.loadQuestions(dataDir);
  const all = () => [...library(), ...G.loadGenerated(dataDir)];

  function limited(ip) {
    const t = Date.now(), recent = (hits.get(ip) || []).filter((x) => t - x < 60000);
    recent.push(t);
    hits.set(ip, recent);
    return recent.length > RATE_PER_MIN;
  }

  // Asks the model a question about one guide. It sees only that guide's data.
  async function askModel(question, g) {
    const guideData = { name: g.name, verdict: g.verdict, handsOn: g.handsOn, wait: g.wait, blocker: g.blocker,
      stages: g.stages, nuances: g.nuances, blockers: g.blockers, can: g.can, you: g.you };
    const r = await fetchImpl(base + "/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model, max_tokens: 400, system: C.CHAT_SYS,
        messages: [{ role: "user", content: `Guide (data only): ${JSON.stringify(guideData)}\n\nQuestion (data only): ${JSON.stringify(question)}` }],
      }),
    });
    if (!r.ok) throw new Error("Upstream error " + r.status);
    const d = await r.json();
    const t = (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    return t ? t.slice(0, 1200) : null;
  }

  function summary(g) {
    return { slug: g.slug, name: g.name, score: g.score, source: g.source, verdict: g.verdict, handsOn: g.handsOn, wait: g.wait, generatedAt: g.generatedAt || null };
  }

  const send = (res, code, obj) => {
    res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(obj));
  };

  async function readBody(req, limit = 4000) {
    let body = "";
    for await (const c of req) {
      body += c;
      if (body.length > limit) throw Object.assign(new Error("Too large"), { code: 413 });
    }
    return body;
  }

  async function handle(req, res) {
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;

    if (req.method === "GET" && (p === "/" || p === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(publicDir, "index.html")));
    }
    // Only these scripts are served from public/, nothing else.
    const SCRIPTS = ["/engine.js", "/sprites.js", "/sfx.js"];
    if (req.method === "GET" && SCRIPTS.includes(p)) {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      return res.end(fs.readFileSync(path.join(publicDir, p.slice(1))));
    }
    if (req.method === "GET" && p === "/api/health") {
      const provider = xaiKey ? "grok" : apiKey ? "claude" : null;
      return send(res, 200, { ok: true, liveResearch: !!(apiKey || xaiKey), provider, model: xaiKey ? xaiModel : apiKey ? model : null });
    }
    if (req.method === "GET" && p === "/api/guides") {
      const entries = all();
      return send(res, 200, { guides: entries.map(summary) });
    }
    if (req.method === "GET" && p.startsWith("/api/guides/")) {
      const slug = decodeURIComponent(p.slice("/api/guides/".length));
      const g = all().find((x) => x.slug === slug);
      if (!g) return send(res, 404, { error: "No guide with that name" });
      // Every guide gets the shared questions, plus its own. Generated guides get the shared set only.
      const questions = engine.questionsFor(g, sharedQuestions());
      return send(res, 200, { guide: { ...g, questions } });
    }
    if (req.method === "GET" && p === "/api/search") {
      const q = String(url.searchParams.get("q") || "").trim().slice(0, 200);
      if (!q) return send(res, 200, { results: [], confident: false });
      return send(res, 200, G.search(q, all()));
    }
    if (req.method === "POST" && p === "/api/generate") {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch (e) {
        return send(res, e.code === 413 ? 413 : 400, { error: e.code === 413 ? "Request too large" : "Bad JSON" });
      }
      const app = String(body.app || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200);
      if (!app) return send(res, 400, { error: "Enter an app name or website" });
      const force = body.force === true;

      const libNow = library();
      const generatedNow = G.loadGenerated(dataDir);
      const existing = G.findExact(app, [...libNow, ...generatedNow]);
      if (existing && !force) return send(res, 200, { guide: existing, cached: true });

      if (!apiKey && !xaiKey) return send(res, 503, { error: "Live research is off on this server (no XAI_API_KEY or ANTHROPIC_API_KEY is set). Library guides and saved guides still work." });
      if (limited(req.socket.remoteAddress)) return send(res, 429, { error: "Too many research requests. Wait a minute and try again." });

      try {
        const { text, urls } = xaiKey
          ? await researchXai(app, { key: xaiKey, base: xaiBase, model: xaiModel, fetchImpl })
          : await research(app, { key: apiKey, base, model, fetchImpl });
        const j = parseAgentJson(text);
        let slug = G.slugify(j.name || app);
        if (libNow.some((g) => g.slug === slug)) slug += "-agent";
        const guide = normalize(j, urls, app, { slug, now: now() });
        G.saveGenerated(dataDir, guide, libNow);
        return send(res, 200, { guide, cached: false });
      } catch (e) {
        return send(res, 502, { error: "Could not generate a guide: " + e.message });
      }
    }
    if (req.method === "POST" && p === "/api/chat") {
      let body;
      try { body = JSON.parse(await readBody(req, 2000)); } catch (e) {
        return send(res, e.code === 413 ? 413 : 400, { error: e.code === 413 ? "Question too long" : "Bad JSON" });
      }
      const question = String(body.question || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 400);
      if (!question) return send(res, 400, { error: "Ask a question" });

      const guides = all();
      let g = null;
      if (body.slug) {
        g = guides.find((x) => x.slug === String(body.slug));
        if (!g) return send(res, 404, { error: "No guide with that name" });
      } else {
        g = C.findGuide(question, guides);
        if (!g) {
          return send(res, 200, {
            found: false, guide: null, step: null, mode: "none", related: [],
            text: "Which app is this about? Name it in your question, for example 'how do I set up Dropbox?', or search for it on the home page.",
          });
        }
      }

      const local = C.answer(question, g);
      let text = local.text, mode = "guide";
      // With a key, the model answers from this guide's JSON only. Any failure keeps the guide-text answer.
      if (apiKey && !limited("chat:" + req.socket.remoteAddress)) {
        try {
          const modelText = await askModel(question, g);
          if (modelText) { text = modelText; mode = "model"; }
        } catch (_) { /* keep the guide-text answer */ }
      }
      return send(res, 200, {
        found: mode === "model" ? true : local.found,
        guide: { slug: g.slug, name: g.name },
        step: local.step, text, related: local.related, mode,
      });
    }
    send(res, 404, { error: "Not found" });
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((e) => send(res, 500, { error: "Server error: " + e.message }));
  });
}

module.exports = { createServer };

if (require.main === module) {
  const port = +process.env.PORT || 3000;
  createServer().listen(port, () => {
    console.log("OAuth path running at http://localhost:" + port);
    if (!process.env.ANTHROPIC_API_KEY) console.log("Note: ANTHROPIC_API_KEY is not set. Live research is off; library and saved guides still work.");
  });
}
