const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../public/sprites.js");

test("every sprite is a clean rectangle using only palette colours", () => {
  for (const name of S.names) {
    const { rows, palette } = S.SPRITES[name];
    const w = rows[0].length;
    for (const row of rows) {
      assert.equal(row.length, w, name + " has a ragged row");
      for (const c of row) {
        assert.ok(c === "." || palette[c], name + " uses unknown colour " + c);
      }
    }
  }
});

test("each owner role maps to a character that exists", () => {
  for (const role of ["you", "agent", "provider"]) {
    assert.ok(S.names.includes(S.ROLE[role]), role);
  }
});

test("svg output is a crisp pixel image", () => {
  const out = S.svg("bolt", { size: 40 });
  assert.match(out, /^<svg class="sprite" viewBox="0 0 12 12"/);
  assert.match(out, /shape-rendering="crispEdges"/);
  assert.ok((out.match(/<rect/g) || []).length > 20);
  assert.equal(S.svg("nope"), "");
});
