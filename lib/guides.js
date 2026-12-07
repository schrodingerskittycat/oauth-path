// Library storage and search. No dependencies.
// Search is alias-aware and typo-tolerant (bigram similarity). It is deliberately not a
// vector database: with ~100 guides, embeddings add an API call and a dependency for no gain.
const fs = require("fs");
const path = require("path");

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const CONFIDENT = 80;   // score at which a hit is treated as "this is the app"
const THRESHOLD = 55;   // minimum score to show in results

function slugify(s) {
  return String(s || "")
    .toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 80) || "app";
}

// Lowercase, strip accents, scheme and www, collapse punctuation.
function norm(s) {
  return String(s || "")
    .toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .trim().replace(/^https?:\/\//, "").replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .replace(/[^a-z0-9. ]+/g, " ").replace(/\s+/g, " ").trim();
}

// Queries may be a name ("Notion") or a URL ("https://www.notion.so").
// For a URL we also try the bare host and its first label ("notion").
function queryForms(q) {
  const forms = new Set([norm(q)]);
  try {
    const host = new URL(/^https?:\/\//i.test(q) ? q : "https://" + q).hostname.replace(/^www\./, "");
    if (host.includes(".")) { forms.add(host); forms.add(host.split(".")[0]); }
  } catch { /* not a URL, the name form is enough */ }
  forms.delete("");
  return [...forms];
}

function bigrams(s) {
  const t = s.replace(/ /g, "");
  const out = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

// Dice coefficient on character bigrams, 0..1.
function similarity(a, b) {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const A = bigrams(a), B = bigrams(b);
  const counts = new Map();
  for (const x of A) counts.set(x, (counts.get(x) || 0) + 1);
  let hit = 0;
  for (const y of B) {
    const c = counts.get(y);
    if (c > 0) { hit++; counts.set(y, c - 1); }
  }
  return (2 * hit) / (A.length + B.length);
}

function scoreEntry(entry, forms) {
  const names = [entry.name, ...(entry.aliases || [])].map(norm).filter(Boolean);
  let best = 0;
  for (const form of forms) {
    for (const name of names) {
      let s = 0;
      if (name === form) s = 100;
      else if (form.length >= 2 && name.startsWith(form)) s = 85;
      else if (form.length >= 3 && name.includes(form)) s = 65;
      else {
        const tokens = name.split(" ");
        const qTokens = form.split(" ");
        if (qTokens.length > 1 && qTokens.every((t) => tokens.includes(t))) s = 75;
        else s = Math.round(similarity(name, form) * 100);
      }
      if (s > best) best = s;
    }
  }
  return best;
}

// Returns { results, confident }. results are sorted by score, best first.
function search(query, entries, limit = 8) {
  const forms = queryForms(String(query || "").slice(0, 200));
  if (!forms.length) return { results: [], confident: false };
  const results = entries
    .map((e) => ({ e, score: scoreEntry(e, forms) }))
    .filter((r) => r.score >= THRESHOLD)
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((r) => ({ slug: r.e.slug, name: r.e.name, score: r.score, source: r.e.source, verdict: r.e.verdict, score5: r.e.score }));
  return { results, confident: results.length > 0 && results[0].score >= CONFIDENT };
}

// The entry an exact-enough query refers to, or null. Used to avoid re-researching.
function findExact(query, entries) {
  const forms = queryForms(String(query || "").slice(0, 200));
  let best = null, bestScore = 0;
  for (const e of entries) {
    const s = scoreEntry(e, forms);
    if (s > bestScore) { best = e; bestScore = s; }
  }
  return bestScore >= CONFIDENT ? best : null;
}

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

function loadLibrary(dataDir) {
  const list = readJsonSafe(path.join(dataDir, "library.json"));
  if (!Array.isArray(list)) throw new Error("data/library.json is missing or invalid");
  return list.map((g) => ({ ...g, source: "library" }));
}

// Shared setup questions that apply to every guide (data/questions.json).
function loadQuestions(dataDir) {
  const list = readJsonSafe(path.join(dataDir, "questions.json"));
  return Array.isArray(list) ? list : [];
}

function loadGenerated(dataDir) {
  const dir = path.join(dataDir, "generated");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJsonSafe(path.join(dir, f)))
    .filter((g) => g && SLUG_RE.test(g.slug))
    .map((g) => ({ ...g, source: "agent" }));
}

// Writes a generated guide. Refuses to overwrite a library slug.
function saveGenerated(dataDir, guide, library) {
  if (!SLUG_RE.test(guide.slug)) throw new Error("invalid slug");
  if (library.some((g) => g.slug === guide.slug)) throw new Error("slug belongs to the library");
  const dir = path.join(dataDir, "generated");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, guide.slug + ".json"), JSON.stringify(guide, null, 2));
}

module.exports = {
  SLUG_RE, CONFIDENT, THRESHOLD,
  slugify, norm, queryForms, similarity, scoreEntry,
  search, findExact, loadLibrary, loadGenerated, loadQuestions, saveGenerated,
};
