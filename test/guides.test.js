const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const G = require("../lib/guides");

const library = G.loadLibrary(path.join(__dirname, "..", "data"));

test("library loads with unique slugs and valid fields", () => {
  const slugs = library.map((g) => g.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const g of library) {
    assert.match(g.slug, G.SLUG_RE);
    assert.ok(g.stages.length >= 4, g.slug + " needs 4+ stages");
    assert.ok(g.score >= 1 && g.score <= 5, g.slug + " score range");
    for (const s of g.stages) assert.ok(["you", "agent", "provider"].includes(s[0]), g.slug + " owner");
  }
});

test("exact name and alias find the library entry", () => {
  assert.equal(G.search("GitHub", library).results[0].slug, "github");
  assert.equal(G.search("gh", library).results[0].slug, "github");
  assert.equal(G.search("gmail", library).results[0].slug, "google-gmail");
});

test("a website query resolves to the app", () => {
  const r = G.search("https://www.linkedin.com/developers", library);
  assert.equal(r.results[0].slug, "linkedin");
  assert.equal(r.confident, true);
});

test("typos still find the app", () => {
  const r = G.search("githb", library);
  assert.equal(r.results[0].slug, "github");
});

test("an unknown app is not confident, so the UI offers agent research", () => {
  const r = G.search("Zorblax CRM", library);
  assert.equal(r.confident, false);
  assert.equal(r.results.length, 0);
});

test("findExact avoids re-researching a known app", () => {
  assert.equal(G.findExact("Slack", library).slug, "slack");
  assert.equal(G.findExact("Zorblax CRM", library), null);
});

test("slugify makes safe file names", () => {
  assert.equal(G.slugify("Google (Gmail) Pro!"), "google-gmail-pro");
  assert.equal(G.slugify("../../etc"), "etc");
  assert.equal(G.slugify("!!!"), "app");
});

test("saveGenerated refuses to overwrite a library slug", () => {
  const fs = require("fs"), os = require("os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oauthpath-"));
  assert.throws(() => G.saveGenerated(dir, { slug: "github" }, library), /library/);
  assert.throws(() => G.saveGenerated(dir, { slug: "../x" }, library), /invalid slug/);
  G.saveGenerated(dir, { slug: "acme-crm", name: "Acme", stages: [] }, library);
  assert.equal(G.loadGenerated(dir)[0].slug, "acme-crm");
});
