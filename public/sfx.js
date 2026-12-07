// Original sound effects, synthesised in the browser with the Web Audio API.
// No audio files are downloaded. Sound is off until the visitor turns it on,
// which also satisfies browsers' rule that audio starts from a user gesture.
(function (root) {
  const KEY_SOUND = "oauthpath:sound";
  const KEY_MUSIC = "oauthpath:music";
  let ctx = null, master = null, enabled = false, musicOn = false, pad = null;
  try { enabled = localStorage.getItem(KEY_SOUND) === "on"; } catch (_) {}

  function ensure() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.2;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // One note with an attack and decay envelope. slideTo bends the pitch.
  function tone(freq, start, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + start;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  // Filtered noise sweep, used for movement.
  function whoosh(dur, vol) {
    const c = ensure();
    if (!c) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = "bandpass";
    const t = c.currentTime;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(2200, t + dur);
    const g = c.createGain(); g.gain.value = vol || 0.25;
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t);
  }

  const SOUNDS = {
    blip: () => tone(880, 0, 0.07, "square", 0.22),
    tick: () => tone(420, 0, 0.05, "triangle", 0.3),
    coin: () => { tone(988, 0, 0.08, "square", 0.25); tone(1319, 0.08, 0.14, "square", 0.25); },
    buzz: () => tone(170, 0, 0.28, "sawtooth", 0.2, 80),
    type: () => tone(560 + Math.random() * 160, 0, 0.02, "square", 0.07),
    whoosh: () => whoosh(0.45, 0.25),
    success: () => { [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.16, "square", 0.24)); },
    fanfare: () => {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.18, "square", 0.26));
      tone(1047, 0.5, 0.45, "triangle", 0.3);
      tone(784, 0.5, 0.45, "triangle", 0.18);
    },
  };

  function play(name) {
    if (!enabled) return;
    const f = SOUNDS[name];
    if (f) { try { f(); } catch (_) {} }
  }

  // Soft three-note pad that loops quietly in the background.
  function startMusic() {
    if (!enabled || musicOn) return;
    const c = ensure();
    if (!c) return;
    musicOn = true;
    const freqs = [220, 277.18, 329.63];
    pad = freqs.map((f) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.value = 0.025;
      const lfo = c.createOscillator(), depth = c.createGain();
      lfo.frequency.value = 0.15 + Math.random() * 0.1;
      depth.gain.value = 0.012;
      lfo.connect(depth); depth.connect(g.gain);
      o.connect(g); g.connect(master);
      o.start(); lfo.start();
      return { o, lfo, g };
    });
  }
  function stopMusic() {
    if (!musicOn) return;
    pad.forEach(({ o, lfo }) => { try { o.stop(); lfo.stop(); } catch (_) {} });
    pad = null; musicOn = false;
  }

  const api = {
    play,
    isOn: () => enabled,
    isMusicOn: () => musicOn,
    setEnabled(v) {
      enabled = !!v;
      try { localStorage.setItem(KEY_SOUND, enabled ? "on" : "off"); } catch (_) {}
      if (enabled) { ensure(); play("blip"); } else stopMusic();
    },
    setMusic(v) {
      if (v) startMusic(); else stopMusic();
      try { localStorage.setItem(KEY_MUSIC, v ? "on" : "off"); } catch (_) {}
    },
    musicWanted: () => { try { return localStorage.getItem(KEY_MUSIC) === "on"; } catch (_) { return false; } },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.OAuthSound = api;
})(typeof window !== "undefined" ? window : globalThis);
