const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const E = require("../public/engine.js");
const G = require("../lib/guides");

const dataDir = path.join(__dirname, "..", "data");
const library = G.loadLibrary(dataDir);
const shared = G.loadQuestions(dataDir);

const base = { slug: "demo", name: "Demo", score: 2, approval: "none", nuances: ["base note"], blockers: [["base blocker", "fix"]] };
const qs = [
  { id: "a", text: "A?", options: [
    { value: "no", label: "No", effects: {} },
    { value: "yes", label: "Yes", effects: { difficultyDelta: 2, approval: "likely", nuances: ["extra"], blockers: [["new blocker", "fix"]] } },
  ] },
  { id: "b", text: "B?", options: [
    { value: "x", label: "X", effects: { approval: "maybe", nuances: ["extra"] } },
  ] },
];

test("no answers leaves the guide as it is", () => {
  const r = E.applyAnswers(base, qs, {});
  assert.equal(r.score, 2);
  assert.equal(r.approval, "none");
  assert.deepEqual(r.nuances, ["base note"]);
  assert.equal(r.answered, 0);
  assert.equal(r.complete, false);
});

test("an answer adds difficulty, raises approval and adds warnings", () => {
  const r = E.applyAnswers(base, qs, { a: "yes" });
  assert.equal(r.score, 4);
  assert.equal(r.approval, "likely");
  assert.ok(r.nuances.includes("extra"));
  assert.ok(r.blockers.some((b) => b[0] === "new blocker"));
});

test("approval only goes up, never down", () => {
  const r = E.applyAnswers({ ...base, approval: "likely" }, qs, { b: "x" });
  assert.equal(r.approval, "likely");
});

test("difficulty is clamped to 1..5", () => {
  const high = E.applyAnswers({ ...base, score: 5 }, qs, { a: "yes" });
  assert.equal(high.score, 5);
  const low = E.applyAnswers({ ...base, score: 1 }, [{ id: "z", options: [{ value: "v", effects: { difficultyDelta: -3 } }] }], { z: "v" });
  assert.equal(low.score, 1);
});

test("duplicate nuances and blockers are not repeated", () => {
  const r = E.applyAnswers(base, qs, { a: "yes", b: "x" });
  assert.equal(r.nuances.filter((n) => n === "extra").length, 1);
});

test("unknown answers are ignored, not crashing", () => {
  const r = E.applyAnswers(base, qs, { a: "maybe-not-an-option", nope: "x" });
  assert.equal(r.answered, 0);
  assert.equal(r.score, 2);
});

test("base guide is never mutated", () => {
  const copy = JSON.stringify(base);
  E.applyAnswers(base, qs, { a: "yes", b: "x" });
  assert.equal(JSON.stringify(base), copy);
});

test("guide questions come before shared ones, and ids are unique", () => {
  const merged = E.questionsFor({ questions: [{ id: "own" }, { id: "audience", text: "own version" }] }, [{ id: "audience" }, { id: "data" }]);
  assert.deepEqual(merged.map((q) => q.id), ["own", "audience", "data"]);
  assert.equal(merged[1].text, "own version");
});

test("every library guide has a valid approval level and questions with options", () => {
  for (const g of library) {
    assert.ok(E.LEVELS.includes(g.approval), g.slug + " approval");
    const all = E.questionsFor(g, shared);
    assert.ok(all.length >= 4, g.slug + " has at least 4 questions");
    for (const q of all) {
      assert.ok(q.text && q.options && q.options.length >= 2, g.slug + " question " + q.id);
      for (const o of q.options) {
        assert.ok(typeof o.value === "string" && o.label, g.slug + " option");
        if (o.effects && o.effects.approval) assert.ok(E.LEVELS.includes(o.effects.approval), g.slug + " effect approval");
      }
    }
  }
});

test("the library covers at least six apps, including the two sourced additions", () => {
  const slugs = library.map((g) => g.slug);
  assert.ok(library.length >= 6);
  assert.ok(slugs.includes("microsoft-entra"));
  assert.ok(slugs.includes("notion"));
});
