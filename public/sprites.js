// Original pixel-art party. Each sprite is a text grid; "." is transparent.
// Rendered as crisp SVG so they stay sharp at any size.
(function (root) {
  const SPRITES = {
    // You: the explorer who makes the decisions.
    explorer: {
      palette: { H: "#facc15", S: "#fcd9b0", E: "#1e293b", B: "#38bdf8", D: "#1e3a8a", T: "#78350f" },
      rows: [
        "....HHHH....", "...HHHHHH...", "..HHHHHHHH..", "....SSSS....",
        "...SSSSSS...", "...SESSES...", "...SSSSSS...", "....BBBB....",
        "...BBBBBB...", "..SBBBBBBS..", "..SBBBBBBS..", "....DDDD....",
        "....DD..DD..", "...TTT..TTT.",
      ],
    },
    // Agent: Bolt, a small helper robot that does the building.
    bolt: {
      palette: { M: "#94a3b8", C: "#22d3ee", G: "#475569", L: "#334155" },
      rows: [
        ".....C......", ".....G......", "..MMMMMMMM..", "..MCCMMCCM..",
        "..MMMMMMMM..", "..MGGGGGGM..", ".MMMMMMMMMM.", ".MMCMMMMCMM.",
        ".MMMMMMMMMM.", "...MMMMMM...", "...MM..MM...", "..LL....LL..",
      ],
    },
    // Provider: the gatekeeper who reviews and approves.
    gate: {
      palette: { P: "#a78bfa", K: "#1e1b4b", G: "#facc15" },
      rows: [
        "....PPPP....", "...PPPPPP...", "...PKKKKP...", "..PPPPPPPP..",
        "..PGGGGGGP..", ".PPPPGGPPPP.", ".PPPPGGPPPP.", ".PPPPPPPPPP.",
        ".PPPPPPPPPP.", "..PPPPPPPP..", "...PP..PP...", "...KK..KK...",
      ],
    },
    // Scenery and effects for the adventure scene.
    tree: {
      palette: { G: "#15803d", L: "#4ade80", T: "#78350f" },
      rows: [
        "...GGG...", "..GGGGG..", ".GGGGGGG.", ".GGLGGGG.",
        "GGGGGGGGG", "GGGGLGGGG", ".GGGGGGG.", "..GGGGG..",
        "...TTT...", "...TTT...", "...TTT...", "..TTTTT..",
      ],
    },
    castle: {
      palette: { S: "#64748b", W: "#fde68a", D: "#1e1b4b", R: "#be123c" },
      rows: [
        "R..R..R..R..", "SS.SS.SS.SS.", "SSSSSSSSSSSS", "SSWSSSSSSWSS",
        "SSSSSSSSSSSS", "SSSSDDDDSSSS", "SSSSDDDDSSSS", "SSSSDDDDSSSS",
      ],
    },
    coin: {
      palette: { Y: "#facc15", L: "#fef9c3", O: "#a16207" },
      rows: ["..OO..", ".OYYO.", "OYLYYO", "OYYYYO", "OYYYYO", ".OYYO."],
    },
    sparkle: {
      palette: { S: "#fef9c3" },
      rows: [".S.", "SSS", ".S."],
    },
  };

  // Which character speaks for each owner in a guide's path.
  const ROLE = { you: "explorer", agent: "bolt", provider: "gate" };

  function svg(name, opts) {
    const o = opts || {};
    const sprite = SPRITES[name];
    if (!sprite) return "";
    const size = o.size || 48;
    const w = sprite.rows[0].length, h = sprite.rows.length;
    let cells = "";
    sprite.rows.forEach((row, y) => {
      for (let x = 0; x < w; x++) {
        const c = row[x];
        if (c !== "." && sprite.palette[c]) {
          cells += `<rect x="${x}" y="${y}" width="1" height="1" fill="${sprite.palette[c]}"/>`;
        }
      }
    });
    const cls = "sprite" + (o.cls ? " " + o.cls : "");
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" width="${size}" height="${Math.round(size * h / w)}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${cells}</svg>`;
  }

  const api = { SPRITES, ROLE, svg, names: Object.keys(SPRITES) };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OAuthSprites = api;
})(typeof self !== "undefined" ? self : globalThis);
