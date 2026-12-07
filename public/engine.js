// Shared guidance engine: applies a developer's answers to a guide.
// Used by the browser page and by the tests (Node). No dependencies.
(function (root) {
  const LEVELS = ["none", "maybe", "likely"];
  const APPROVAL_TEXT = {
    none: "No review step described in the docs read",
    maybe: "Review possible: depends on your answers",
    likely: "Review likely before you can launch",
  };

  // answers: { [questionId]: optionValue }
  // Returns the guide as it applies to this developer. The base guide is never mutated.
  function applyAnswers(guide, questions, answers) {
    answers = answers || {};
    let delta = 0;
    let approval = LEVELS.indexOf(guide.approval) >= 0 ? guide.approval : "none";
    const nuances = [...(guide.nuances || [])];
    const blockers = [...(guide.blockers || [])];
    const notes = [];
    const bump = (level) => { if (LEVELS.indexOf(level) > LEVELS.indexOf(approval)) approval = level; };
    let answered = 0;

    for (const q of questions || []) {
      const value = answers[q.id];
      if (value == null) continue;
      const option = (q.options || []).find((o) => o.value === value);
      if (!option) continue;
      answered++;
      const e = option.effects || {};
      delta += Number(e.difficultyDelta) || 0;
      if (e.approval) bump(e.approval);
      for (const n of e.nuances || []) if (!nuances.includes(n)) nuances.push(n);
      for (const b of e.blockers || []) if (!blockers.some((x) => x[0] === b[0])) blockers.push(b);
      if (e.note) notes.push(e.note);
    }

    const score = Math.max(1, Math.min(5, (Number(guide.score) || 3) + delta));
    return {
      score,
      approval,
      approvalText: APPROVAL_TEXT[approval],
      nuances,
      blockers,
      notes,
      answered,
      total: (questions || []).length,
      complete: answered === (questions || []).length,
    };
  }

  // Generic questions first, then the guide's own. Ids must be unique; the guide's win.
  function questionsFor(guide, generic) {
    const seen = new Set();
    const out = [];
    for (const q of [...(guide.questions || []), ...(generic || [])]) {
      if (!q || !q.id || seen.has(q.id)) continue;
      seen.add(q.id);
      out.push(q);
    }
    return out;
  }

  const api = { applyAnswers, questionsFor, APPROVAL_TEXT, LEVELS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OAuthEngine = api;
})(typeof self !== "undefined" ? self : globalThis);
