/* Shared helpers for host and player pages. */
const PEER_PREFIX = 'new-year-quiz-2026-v1-';
const SHAPES = ['▲', '◆', '●', '■'];
const TEAM_COLORS = ['#e21b3c', '#1368ce', '#d89e00', '#26890c', '#864cbf', '#0aa3a3', '#ff6f00', '#c2185b', '#5d4037', '#455a64'];

const peerOptions = { debug: 1 };

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtValue(q, v) {
  if (q.unit === 'time') {
    const h = Math.floor(v / 60), m = v % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  return Number(v).toLocaleString('sv-SE') + (q.unit ? ' ' + q.unit : '');
}

function haversineKm(a, b) {
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Compass bearing in degrees (0 = north, clockwise) from one [lat, lng] to another. */
function bearingDeg(from, to) {
  const r = d => d * Math.PI / 180;
  const dLng = r(to[1] - from[1]), la = r(from[0]), lb = r(to[0]);
  const y = Math.sin(dLng) * Math.cos(lb), x = Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Labels for a quiz question's options. Picture options may leave them out and get "Bild 1 ▲" etc. */
function optionLabels(q) {
  return q.options || q.images.map((_, k) => `Bild ${k + 1} ${SHAPES[k]}`);
}

/**
 * Picture options for a quiz question: one tile per image, marked with its answer shape.
 * tile(k) may return { tag, cls, extra } to change the element, add classes or add HTML inside.
 */
function imageGridHtml(q, tile = () => ({})) {
  return `<div class="pick-grid n${q.images.length}" style="--n:${q.images.length}">${q.images.map((src, k) => {
    const t = tile(k), tag = t.tag || 'div';
    return `<${tag} class="pick c${k} ${t.cls || ''}" data-v="${k}"><img src="${esc(src)}" alt=""><span class="shape">${SHAPES[k]}</span>${t.extra || ''}</${tag}>`;
  }).join('')}</div>`;
}

/** The text that describes the correct answer. */
function answerText(q) {
  switch (q.type) {
    case 'quiz': return optionLabels(q)[q.answer];
    case 'truefalse': return q.answer ? 'Sant' : 'Falskt';
    case 'slider': return fmtValue(q, q.answer);
    case 'order': return q.items.join(' → ');
    case 'map': return q.answerLabel || 'Se kartan';
    case 'compass': return `${q.answerLabel} (${Math.round(compassTarget(q))}°)`;
    case 'stopwatch': return fmtSeconds(q.target);
  }
  return '';
}

// ---------- party challenges (compass, stopwatch, shake) ----------
/** Seconds of "3, 2, 1" before a stopwatch or shake challenge begins. */
const LEAD = 6;

function fmtSeconds(v) { return Number(v).toFixed(2).replace('.', ',') + ' s'; }

/** "+120", "−120" or "+0". */
function signed(n) { return (n < 0 ? '−' : '+') + Math.abs(n); }

function compassTarget(q) { return bearingDeg(q.from || QUIZ.place, q.target); }

/** Seconds teams get. Stopwatch and shake decide their own length. */
function questionTime(q) {
  if (q.type === 'shake') return LEAD + q.duration + 1; // 1 s extra so the last shakes arrive
  if (q.type === 'stopwatch') return LEAD + Math.ceil(q.target * 1.5) + 5;
  return q.time || QUIZ.defaultTime || 30;
}

/** Where a stopwatch or shake challenge is, ms after the question started. t = seconds since "go". */
function challengeClock(q, ms) {
  const t = ms / 1000 - LEAD;
  if (t < 0) return { phase: 'lead', t, text: -t > 3 ? 'Gör er redo…' : String(Math.ceil(-t)) };
  if (q.type === 'shake') {
    const left = q.duration - t;
    return left > 0 ? { phase: 'go', t, text: String(Math.ceil(left)) } : { phase: 'done', t, text: 'STOPP!' };
  }
  if (t < q.visibleFor) return { phase: 'visible', t, text: fmtSeconds(t) };
  return { phase: 'hidden', t, text: '??,?? s' };
}

/** How far off an answer is (km, degrees, seconds or the slider's own unit). */
function answerError(q, value) {
  let e = NaN;
  if (q.type === 'slider') e = Math.abs(Number(value) - q.answer);
  if (q.type === 'stopwatch') e = Math.abs(Number(value) - q.target);
  if (q.type === 'compass') e = Math.abs(((Number(value) - compassTarget(q)) % 360 + 540) % 360 - 180);
  if (q.type === 'map' && Array.isArray(value)) e = haversineKm(value, q.answer);
  return Number.isFinite(e) ? e : Infinity;
}

/** Describes a team's guess, e.g. "412 km fel". */
function guessText(q, value) {
  const e = answerError(q, value);
  if (q.type === 'slider') return fmtValue(q, value);
  if (q.type === 'map') return `${Math.round(e).toLocaleString('sv-SE')} km fel`;
  if (q.type === 'compass') return `${Math.round(e)}° fel`;
  if (q.type === 'stopwatch') return `${fmtSeconds(value)} (${fmtSeconds(e)} fel)`;
  if (q.type === 'shake') return `Flaskan blev ${Math.floor(value.fill * 100)} % full`;
  return '';
}

/** Questions scored by closeness instead of right/wrong. */
function isGraded(q) { return ['slider', 'compass', 'stopwatch'].includes(q.type) || (q.type === 'map' && !!q.halfPointsAt); }

/** Seconds into the prize ceremony when prize k appears. The team name follows 1.5 s later. Same on both screens. */
function awardDelay(k) { return 0.8 + k * 3; }

/** Champagne bottle. Set the CSS variable --fill (0–1) on a parent to fill it. */
function bottleSvg() {
  const shape = 'M40 24H60V84C60 112 86 116 86 148V244Q86 254 76 254H24Q14 254 14 244V148C14 116 40 112 40 84Z';
  return `<svg class="bottle" viewBox="0 0 100 260" aria-hidden="true">
    <clipPath id="bottle-clip"><path d="${shape}"/></clipPath>
    <path d="${shape}" fill="#123b22"/>
    <g clip-path="url(#bottle-clip)"><rect class="bottle-fill" x="0" y="24" width="100" height="230" fill="#ffd34d"/></g>
    <path d="${shape}" fill="none" stroke="#fff" stroke-width="4"/>
    <rect x="22" y="168" width="56" height="42" rx="4" fill="#fff"/><text x="50" y="196" text-anchor="middle" font-size="20" font-weight="800" fill="#46178f">2026</text>
    <g class="cork"><rect x="38" y="4" width="24" height="24" rx="6" fill="#d9a35b" stroke="#fff" stroke-width="2"/></g>
  </svg>`;
}

/** Compass rose. arrows: [{ deg, color, label, cls }]. */
function roseSvg(arrows, extra = '') {
  const card = [['N', 0], ['Ö', 90], ['S', 180], ['V', 270]].map(([l, d]) => {
    const a = d * Math.PI / 180;
    return `<text x="${200 + 172 * Math.sin(a)}" y="${200 - 172 * Math.cos(a) + 10}" text-anchor="middle" font-size="28" font-weight="800" fill="${l === 'N' ? '#e21b3c' : '#46178f'}">${l}</text>`;
  }).join('');
  const ticks = Array.from({ length: 36 }, (_, k) => k % 9 ? `<line x1="200" y1="18" x2="200" y2="${k % 3 ? 28 : 36}" stroke="#bbb" stroke-width="3" transform="rotate(${k * 10} 200 200)"/>` : '').join('');
  const arr = arrows.map(a => `<g class="rose-arrow ${a.cls || ''}" transform="rotate(${a.deg} 200 200)">
    <path d="M196 200V84H184L200 52L216 84H204V200Z" fill="${a.color}" stroke="#fff" stroke-width="2"/>
    ${a.label ? `<g transform="translate(200 112) rotate(${-a.deg})"><text text-anchor="middle" font-size="15" font-weight="800" fill="#222" stroke="#fff" stroke-width="5" paint-order="stroke">${esc(a.label)}</text></g>` : ''}</g>`).join('');
  return `<svg class="rose" viewBox="0 0 400 400"><circle cx="200" cy="200" r="194" fill="#fff" stroke="#46178f" stroke-width="8"/>${ticks}${card}${extra}${arr}<circle cx="200" cy="200" r="9" fill="#222"/></svg>`;
}

/** Where question i sits among the real questions. Practice questions are not counted. */
function questionPos(questions, i) {
  const real = questions.filter(q => !q.practice);
  return { practice: !!questions[i].practice, num: questions.slice(0, i + 1).filter(q => !q.practice).length, total: real.length };
}

/** 1 when spot on (or within fullWithin), then halves for every `half` you are off. Tapers to 0. */
function closeness(err, half, fullWithin = 0) {
  const a = Math.pow(0.5, Math.max(0, err - fullWithin) / half);
  return a < 0.02 ? 0 : a;
}

/**
 * Score one answer. elapsed and limit are seconds.
 * Correct answers get 500–1000 points depending on speed (like Kahoot).
 * Graded questions get that amount multiplied by how close the guess was.
 * Party challenges ignore speed: only the aim, the timing or the shaking counts.
 */
function scoreAnswer(q, value, elapsed, limit) {
  if (q.type === 'shake') {
    // Full bottle: 700–1000, faster is better. Otherwise up to 700 by how full it got.
    const full = value.fill >= 1;
    return { correct: full, points: Math.round(full ? 700 + 300 * (1 - value.t / q.duration) : 700 * value.fill), accuracy: value.fill };
  }
  const speed = ['compass', 'stopwatch'].includes(q.type) ? 0 : Math.max(0, Math.min(1, elapsed / limit));
  const full = Math.round(1000 * (1 - speed / 2));
  let accuracy = 0;
  if (isGraded(q)) accuracy = closeness(answerError(q, value), q.halfPointsAt, q.fullWithin);
  else if (q.type === 'map') accuracy = answerError(q, value) <= q.radiusKm ? 1 : 0;
  else if (q.type === 'order') accuracy = Array.isArray(value) && value.every((v, i) => v === i) && value.length === q.items.length ? 1 : 0;
  else accuracy = value === q.answer ? 1 : 0;
  return { correct: isGraded(q) ? accuracy >= 0.9 : accuracy === 1, points: Math.round(full * accuracy), accuracy };
}

/** Strip the answer so phones can't peek. */
function publicQuestion(q, orderShuffle) {
  const p = { type: q.type, text: q.text, emoji: q.emoji };
  if (q.type === 'quiz') Object.assign(p, { options: optionLabels(q), images: q.images });
  if (q.type === 'slider') Object.assign(p, { min: q.min, max: q.max, step: q.step || 1, bigStep: q.bigStep || 10, unit: q.unit });
  if (q.type === 'order') p.items = orderShuffle.map(i => ({ i, text: q.items[i] }));
  if (q.type === 'map') Object.assign(p, { markers: q.markers || [], view: q.view, hideLabels: q.hideLabels });
  if (q.type === 'compass') Object.assign(p, { targetName: q.targetName, declination: QUIZ.declination || 0 });
  if (q.type === 'stopwatch') Object.assign(p, { target: q.target, visibleFor: q.visibleFor });
  if (q.type === 'shake') Object.assign(p, { duration: q.duration, fillSeconds: q.fillSeconds });
  return p;
}

/** Leaflet map with labelled markers. Returns the L.Map. */
function makeMap(el, q, onPick) {
  const map = L.map(el, { zoomControl: true, attributionControl: true });
  // hideLabels: satellite pictures without place names, so the answer can't be read off it.
  L.tileLayer(q.hideLabels ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}' : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: q.hideLabels ? 'Tiles &copy; Esri, Maxar, Earthstar Geographics' : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const pts = (q.markers || []).map(m => m.pos);
  (q.markers || []).forEach(m => {
    const cm = L.circleMarker(m.pos, { radius: 9, color: '#fff', weight: 2, fillColor: '#46178f', fillOpacity: 1 })
      .bindTooltip(esc(m.label), { permanent: true, direction: 'top', className: 'map-label', offset: [0, -8] })
      .addTo(map);
    if (onPick) cm.on('click', e => { L.DomEvent.stopPropagation(e); onPick(m.pos); });
  });
  if (onPick) map.on('click', e => { const p = e.latlng.wrap(); onPick([p.lat, p.lng]); });
  if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40] });
  else if (q.view) map.setView(q.view.center, q.view.zoom);
  else map.setView(pts[0] || [30, 10], pts[0] ? 6 : 2); // never centre on the answer
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}

function pinIcon(color, label) {
  return L.divIcon({
    className: 'pin-wrap',
    html: `<div class="pin" style="background:${color}"></div>${label ? `<div class="pin-label" style="background:${color}">${esc(label)}</div>` : ''}`,
    iconSize: [28, 28], iconAnchor: [14, 28],
  });
}

/** Lightweight confetti burst on a full-screen canvas. */
function confetti(duration = 6000) {
  const c = document.createElement('canvas');
  c.className = 'confetti';
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  const resize = () => { c.width = innerWidth; c.height = innerHeight; };
  resize(); addEventListener('resize', resize);
  const colors = ['#e21b3c', '#1368ce', '#d89e00', '#26890c', '#fff', '#ff9ff3'];
  const parts = Array.from({ length: 220 }, () => ({
    x: Math.random() * c.width, y: -20 - Math.random() * c.height,
    w: 6 + Math.random() * 8, h: 8 + Math.random() * 10,
    vy: 2 + Math.random() * 4, vx: -1.5 + Math.random() * 3,
    r: Math.random() * Math.PI, vr: -0.2 + Math.random() * 0.4,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const end = performance.now() + duration;
  (function frame(t) {
    ctx.clearRect(0, 0, c.width, c.height);
    parts.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.r += p.vr;
      if (p.y > c.height && t < end) { p.y = -20; p.x = Math.random() * c.width; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    });
    if (t < end + 4000) requestAnimationFrame(frame); else c.remove();
  })(performance.now());
}
