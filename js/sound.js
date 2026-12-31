/* Music and sound effects for the big screen. Everything is synthesised here, so there are no audio files. */
const Sound = (function () {
  const MUTE_KEY = 'nyq26-muted';
  const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
  let ctx = null, master = null, bus = null, noiseBuf = null, loopTimer = null;
  let current = null, muted = localStorage.getItem(MUTE_KEY) === '1';

  // ---------- music ----------
  /*
   * One string per bar, 16 steps per bar, "." = silence.
   *   lead   – digits are steps in the scale, 0 = key note
   *   chords – chord of each bar as a scale step (triads are built from it)
   *   bass   – 0 = root, 1 = fifth, 2 = octave      pluck – 0–2 = chord notes
   */
  const TRACKS = {
    lobby: {
      bpm: 112, key: 60, scale: MAJOR, chords: [0, 5, 3, 4],
      lead: ['4..2..4.7..4.2..', '5..7..5.4..2.0..', '3..5..7.5..3.5..', '4..6..8.6..4....',
        '7..4..2.4..7.9..', '9..7..5.7.......', '5..3..5.7..5.3..', '4.4.6.6.8...6...'],
      bass: '0..0..2.1..0..1.', pluck: '..0...1...2...1.', kick: 'x.......x.x.....', snap: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx',
    },
    question: {
      bpm: 122, key: 57, scale: MINOR, chords: [0, 5, 3, 4],
      lead: ['7...9.7...4...2.', '5...4.2...0.....', '3...5.3...7.5...', '4.4...1...4.....',
        '7.7...9...b...9.', '9...7.5...7.....', '5.5...3...5.7...', '8...8.4.........'],
      bass: '0...0.2...0.1...', pluck: '0.1.2.1.0.1.2.1.', kick: 'x...x...x...x...', snap: '....x.......x..x', hat: '..x...x...x...x.',
    },
    casino: {
      bpm: 146, key: 60, scale: MAJOR, chords: [0, 3, 0, 4],
      lead: ['4.4.5.4.2.4.7...', '5.5.7.5.3.5.a...', '9.7.4.2.4.7.4...', '6.6.8.6.4.6.8...'],
      bass: '0...1...2...1...', pluck: '..2...2...2...2.', kick: 'x.......x.......', snap: '....x.......x...', hat: 'x..xx..xx..xx..x',
    },
    shake: {
      bpm: 164, key: 57, scale: MINOR, chords: [0, 0, 5, 6],
      lead: ['7.7.9.7.b.9.7.4.', '7.7.9.7.b.c.b.9.', 'c.c.b.9.c.b.9.7.', 'd.d.b.d.d.b.d.e.'],
      bass: '0.2.0.2.0.2.0.2.', pluck: '0120120120120121', kick: 'x...x...x...x.x.', snap: '....x.......x.xx', hat: 'xxxxxxxxxxxxxxxx',
    },
  };

  const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);
  const degree = (tr, d) => tr.key + tr.scale[d % 7] + 12 * Math.floor(d / 7);

  function tone(out, t, midi, dur, { type = 'triangle', vol = 0.2, to = null } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz(midi), t);
    if (to !== null) o.frequency.exponentialRampToValueAtTime(hz(to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(out, t, dur, { vol = 0.2, freq = 4000, filter = 'highpass', to = null, attack = 0 } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = filter; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(attack ? 0.0001 : vol, t);
    if (attack) g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t); s.stop(t + dur + 0.02);
  }

  function playStep(tr, out, n, t) {
    const i = n % 16, bar = Math.floor(n / 16), len = 60 / tr.bpm / 4;
    const root = tr.chords[bar % tr.chords.length];
    const at = pattern => pattern[i] === '.' ? null : parseInt(pattern[i], 36);
    const lead = at(tr.lead[bar % tr.lead.length]), bass = at(tr.bass), pluck = at(tr.pluck);
    if (lead !== null) {
      tone(out, t, degree(tr, lead) + 12, 0.32, { vol: 0.16 });
      tone(out, t, degree(tr, lead) + 24, 0.08, { type: 'sine', vol: 0.06 }); // wooden marimba click
    }
    if (bass !== null) tone(out, t, degree(tr, root) - 24 + [0, 7, 12][bass], len * 2.2, { vol: 0.3 });
    if (pluck !== null) tone(out, t, degree(tr, root + pluck * 2), 0.16, { type: 'square', vol: 0.035 });
    if (tr.kick[i] === 'x') tone(out, t, 45, 0.14, { type: 'sine', vol: 0.45, to: 24 });
    if (tr.snap[i] === 'x') noise(out, t, 0.09, { vol: 0.16, freq: 1900, filter: 'bandpass' });
    if (tr.hat[i] === 'x') noise(out, t, 0.03, { vol: 0.045, freq: 8000 });
  }

  /** Loop a track on the scene's bus, starting `delay` seconds from now. */
  function loop(name, delay = 0, vol = 0.55) {
    const tr = TRACKS[name], len = 60 / tr.bpm / 4, out = ctx.createGain();
    out.gain.value = vol;
    out.connect(bus);
    let n = 0, t = ctx.currentTime + 0.06 + delay;
    clearInterval(loopTimer);
    loopTimer = setInterval(() => {
      if (t < ctx.currentTime - 0.3) t = ctx.currentTime + 0.05; // the tab was asleep: don't play catch-up
      while (t < ctx.currentTime + 0.3) playStep(tr, out, n++, t), t += len;
    }, 60);
  }

  // ---------- effects ----------
  const chord = (out, t, notes, dur, opt) => notes.forEach(m => tone(out, t, m, dur, opt));
  const FX = {
    join: (o, t) => { tone(o, t, 72, 0.12); tone(o, t + 0.09, 79, 0.2); },
    answer: (o, t) => tone(o, t, 76 + Math.floor(Math.random() * 4) * 2, 0.12, { type: 'sine', vol: 0.28, to: 88 }),
    coin: (o, t) => { tone(o, t, 83, 0.08, { type: 'square', vol: 0.09 }); tone(o, t + 0.08, 88, 0.4, { type: 'square', vol: 0.09 }); },
    tick: (o, t) => tone(o, t, 84, 0.09, { type: 'square', vol: 0.12 }),
    go: (o, t) => chord(o, t, [84, 88, 91], 0.5, { type: 'square', vol: 0.07 }),
    whoosh: (o, t) => noise(o, t, 0.5, { vol: 0.3, freq: 400, to: 5000, filter: 'bandpass' }),
    slam: (o, t) => { tone(o, t, 40, 0.35, { type: 'sine', vol: 0.7, to: 22 }); noise(o, t, 0.2, { vol: 0.3, freq: 900, filter: 'lowpass' }); },
    pop: (o, t) => { tone(o, t, 58, 0.09, { type: 'sine', vol: 0.7, to: 88 }); noise(o, t + 0.05, 0.9, { vol: 0.18, freq: 5000 }); },
    horn: (o, t) => chord(o, t, [57, 61, 64], 0.8, { type: 'sawtooth', vol: 0.09 }),
    correct: (o, t) => [72, 76, 79, 84].forEach((m, k) => tone(o, t + k * 0.09, m, k === 3 ? 0.7 : 0.2, { vol: 0.28 })),
    wrong: (o, t) => [58, 57, 56, 55].forEach((m, k) => tone(o, t + k * 0.28, m, k === 3 ? 1 : 0.3, { type: 'sawtooth', vol: 0.12, to: k === 3 ? 51 : null })),
    drumroll: (o, t) => { for (let k = 0; k < 26; k++) noise(o, t + k * 0.05, 0.06, { vol: 0.05 + k * 0.006, freq: 1500, filter: 'bandpass' }); },
    tada: (o, t) => { chord(o, t, [67, 71, 74], 0.16, { type: 'sawtooth', vol: 0.08 }); chord(o, t + 0.17, [72, 76, 79, 84], 1.1, { type: 'sawtooth', vol: 0.08 }); noise(o, t + 0.17, 0.9, { vol: 0.12, freq: 6000 }); },
    hurray: (o, t) => { // a cheering crowd: noise swells, voices slide up, a few people whistle
      noise(o, t, 2.4, { vol: 0.35, freq: 1100, filter: 'bandpass', attack: 0.35 });
      noise(o, t, 2, { vol: 0.12, freq: 2600, filter: 'bandpass', attack: 0.5 });
      for (let k = 0; k < 9; k++) { const m = 55 + Math.random() * 16; tone(o, t + Math.random() * 0.25, m, 1 + Math.random() * 0.7, { type: 'sawtooth', vol: 0.035, to: m + 5 + Math.random() * 4 }); }
      [0.3, 0.75, 1.1].forEach(d => tone(o, t + d, 92, 0.3, { type: 'sine', vol: 0.07, to: 99 }));
      [72, 76, 79, 84].forEach((m, k) => tone(o, t + k * 0.08, m, 0.35, { vol: 0.2 }));
    },
    fanfare: (o, t) => {
      [[0, 67], [0.15, 67], [0.3, 67], [0.45, 72], [0.8, 70], [1.05, 72], [1.35, 76]].forEach(([d, m]) => chord(o, t + d, [m, m - 5], 0.3, { type: 'sawtooth', vol: 0.09 }));
      chord(o, t + 1.7, [72, 76, 79, 84], 1.6, { type: 'sawtooth', vol: 0.09 });
      noise(o, t + 1.7, 1.4, { vol: 0.14, freq: 6000 });
    },
  };

  const running = () => ctx && ctx.state === 'running';

  /** Play an effect. Silent until someone has clicked the page (a browser rule). */
  function play(name) { if (running() && !muted) FX[name](master, ctx.currentTime + 0.01); }

  // ---------- scenes ----------
  /** What each screen sounds like. at(name, delay) plays an effect that is cut off if the screen changes. */
  const SCENES = {
    lobby: () => loop('lobby'),
    intro: (at, o) => {
      at('whoosh', 0);
      for (let k = 0; k < o.words; k++) at('slam', 0.65 + k * 0.45);
      at('fanfare', 2.6);
      loop('lobby', 6, 0.4);
    },
    wager: at => { at('coin', 0); loop('casino'); },
    question: (at, o) => {
      if (o.type === 'stopwatch') return; // music would give teams a beat to count by
      loop(o.type === 'shake' ? 'shake' : 'question', o.type === 'shake' ? LEAD : 0);
    },
    reveal: (at, o) => at(o.good ? 'correct' : 'wrong', 0),
    scoreboard: at => { at('whoosh', 0); loop('lobby', 0.3, 0.4); },
    awards: (at, o) => {
      for (let k = 0; k < o.count; k++) { at('drumroll', awardDelay(k)); at('tada', awardDelay(k) + 1.5); }
      loop('lobby', awardDelay(o.count) + 0.5, 0.4);
    },
    final: at => { at('fanfare', 0.2); loop('lobby', 4.2); },
  };

  /** Switch to a screen's sound. Calling it again with the same id changes nothing. */
  function scene(id, name, opts = {}) {
    if (current && current.id === id) return;
    current = { id, name, opts };
    if (running()) startScene();
  }

  function startScene() {
    clearInterval(loopTimer);
    if (bus) { // fade the old screen out, including effects it had planned
      const old = bus;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      setTimeout(() => old.disconnect(), 400);
    }
    bus = ctx.createGain();
    bus.connect(master);
    if (current && SCENES[current.name]) SCENES[current.name]((fx, delay) => FX[fx](bus, ctx.currentTime + 0.02 + delay), current.opts);
  }

  // ---------- on/off ----------
  const btn = document.createElement('button');
  btn.className = 'sound-btn';
  document.body.appendChild(btn);
  function label() { btn.textContent = !running() ? '🔈 Tryck för ljud' : muted ? '🔇' : '🔊'; btn.title = 'Ljud av/på (M)'; }

  async function unlock() {
    if (running()) return;
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
      const limiter = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(limiter).connect(ctx.destination);
      ctx.onstatechange = label;
    }
    const first = !bus;
    await ctx.resume();
    label();
    if (first && !bus) startScene();
  }

  function toggle() {
    muted = !muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.03);
    label();
  }

  btn.onclick = async () => { btn.blur(); if (running()) toggle(); else { if (muted) toggle(); await unlock(); } };
  document.addEventListener('pointerdown', e => { if (e.target !== btn) unlock(); });
  document.addEventListener('keydown', e => { if (e.key.toLowerCase() === 'm') { if (running()) toggle(); } else unlock(); });
  label();

  return { scene, play };
})();
