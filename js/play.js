/* Player (team phone) page. */
(function () {
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const P = {
    room: (params.get('room') || localStorage.getItem('nyq26-room') || '').toUpperCase(),
    name: localStorage.getItem('nyq26-name') || '',
    color: '#46178f', score: 0, joined: false, q: null, qi: -1, endsAt: 0,
  };
  let peer = null, conn = null, timer = null, map = null, retryTimer = null, cleanup = null;

  function setColor(c) { P.color = c; document.documentElement.style.setProperty('--team', c); }

  // ---------- motion sensors ----------
  /** iPhones only share compass and motion after a tap and a "Tillåt". Call this from a tap. */
  async function askSensors() {
    const need = [window.DeviceOrientationEvent, window.DeviceMotionEvent].filter(E => E && typeof E.requestPermission === 'function');
    if (!need.length) return true;
    try { P.sensors = (await Promise.all(need.map(E => E.requestPermission()))).every(r => r === 'granted'); }
    catch { P.sensors = false; }
    return P.sensors;
  }
  function sensorsNeedTap() {
    return P.sensors === undefined && !!window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function';
  }

  // ---------- networking ----------
  function connect() {
    clearTimeout(retryTimer);
    if (!peer || peer.destroyed) {
      peer = new Peer(peerOptions);
      peer.on('open', () => { if (!conn || !conn.open) openConn(); });
      peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => peer.reconnect(), 1000); });
      peer.on('error', err => {
        console.warn('peer error', err.type, err);
        if (err.type === 'peer-unavailable') {
          if (!P.joined) { renderJoin('Hittar inget quiz med koden ' + P.room + '. Kolla koden!'); return; }
        }
        scheduleRetry();
      });
    } else if (peer.open) openConn();
  }

  function openConn() {
    const old = conn, c = peer.connect(PEER_PREFIX + P.room, { reliable: true });
    conn = c; // set first, so closing the old connection doesn't trigger another reconnect
    if (old) { try { old.close(); } catch { } }
    c.on('open', () => c.send({ t: 'join', name: P.name }));
    c.on('data', msg => { if (c === conn) onMessage(msg); });
    c.on('close', () => { if (c === conn && P.joined) { renderStatus('Tappade anslutningen – återansluter…'); scheduleRetry(); } });
    c.on('error', () => { if (c === conn) scheduleRetry(); });
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, 2500);
  }

  function sendAnswer(value) {
    if (!conn || !conn.open) { renderStatus('Inte ansluten – försöker igen…'); scheduleRetry(); return; }
    conn.send({ t: 'answer', q: P.qi, value });
    renderStatus('Svar skickat! 🤞', 'Väntar på de andra lagen…');
  }

  function onMessage(msg) {
    switch (msg.t) {
      case 'welcome':
        P.joined = true; P.name = msg.name; P.score = msg.score; setColor(msg.color);
        localStorage.setItem('nyq26-name', P.name); localStorage.setItem('nyq26-room', P.room);
        break;
      case 'lobby':
        renderStatus('Ni är med! 🎉', 'Titta på storskärmen – quizet startar snart.'); break;
      case 'question':
        P.qi = msg.q; P.q = msg.data; P.label = msg.label; P.endsAt = Date.now() + msg.remaining;
        P.startedAt = performance.now() - msg.elapsed; P.fill = msg.fill || 0;
        renderQuestion(); break;
      case 'intro':
        renderStatus('IT\'S KRISS QUIZ TIME! 🎆', 'Titta på storskärmen!'); break;
      case 'wager':
        P.label = msg.label; P.score = msg.score; P.endsAt = Date.now() + msg.remaining; renderWager(msg); break;
      case 'betOk':
        renderStatus(msg.bet ? `${msg.bet} poäng satsade! 🎰` : 'Ni satsade inget 😇', 'Lycka till…'); break;
      case 'scoreboard':
        P.score = msg.score; renderScoreboard(msg); break;
      case 'answered':
        renderStatus('Svar skickat! 🤞', 'Väntar på de andra lagen…'); break;
      case 'reveal':
        P.score = msg.score; renderReveal(msg); break;
      case 'awards':
        P.score = msg.score; renderAwards(msg); break;
      case 'end':
        P.score = msg.score; renderEnd(msg); break;
    }
  }

  // ---------- rendering ----------
  function destroyMap() { if (map) { map.remove(); map = null; } }

  function topbar() {
    return `<div class="p-top"><span class="p-team">${esc(P.name)}</span>
      ${P.label ? `<span>${esc(P.label)}</span>` : ''}
      <span id="p-timer" class="p-timer"></span><span class="p-score">${P.score} p</span></div>`;
  }

  function show(html) { clearInterval(timer); if (cleanup) { cleanup(); cleanup = null; } destroyMap(); app.innerHTML = html; }

  function renderJoin(error) {
    show(`
      <div class="center-screen"><form class="card big-card join-form" id="join">
        <h1>🎆 Nyårsquiz 2026</h1>
        <label>Rumskod<input id="room" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(P.room)}" placeholder="ABCD" required></label>
        <label>Lagnamn<input id="name" maxlength="24" autocomplete="off" value="${esc(P.name)}" placeholder="t.ex. Bubbelgänget" required></label>
        ${error ? `<p class="error">${esc(error)}</p>` : ''}
        <button class="btn btn-primary btn-big" type="submit">Gå med!</button>
      </form></div>`);
    document.getElementById('join').onsubmit = e => {
      e.preventDefault();
      P.room = document.getElementById('room').value.trim().toUpperCase();
      P.name = document.getElementById('name').value.trim();
      if (!P.room || !P.name) return;
      P.joined = false;
      askSensors();
      renderStatus('Ansluter…');
      connect();
    };
  }

  function renderStatus(title, sub) {
    show(`${P.joined ? topbar() : ''}<div class="center-screen"><div class="card big-card">
      <h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : '<div class="spinner"></div>'}</div></div>`);
  }

  function startTimer(ownClock = false) {
    const t = () => {
      const left = Math.max(0, Math.ceil((P.endsAt - Date.now()) / 1000));
      const el = document.getElementById('p-timer');
      // The stopwatch and shake challenges show their own clock (or hide it on purpose).
      if (el) el.textContent = ownClock ? '' : '⏱ ' + left;
      if (left <= 0) { clearInterval(timer); renderStatus('Tiden är ute! ⌛', 'Titta på storskärmen.'); }
    };
    clearInterval(timer); t(); timer = setInterval(t, 250);
  }

  function renderQuestion() {
    const q = P.q;
    let body = '';
    if (q.type === 'quiz' && q.images) body = `${imageGridHtml(q, () => ({ tag: 'button' }))}
        <div class="row-buttons"><button class="btn btn-primary btn-big" id="send" disabled>Tryck på en bild för att sätta nålen</button></div>`;
    else if (q.type === 'quiz') body = `<div class="p-answers">${q.options.map((o, k) => `<button class="answer c${k}" data-v="${k}"><span class="shape">${SHAPES[k]}</span>${esc(o)}</button>`).join('')}</div>`;
    if (q.type === 'truefalse') body = `<div class="p-answers"><button class="answer c1" data-v="1"><span class="shape">${SHAPES[1]}</span>Sant</button><button class="answer c0" data-v="0"><span class="shape">${SHAPES[0]}</span>Falskt</button></div>`;
    if (q.type === 'slider') body = sliderHtml(q);
    if (q.type === 'order') body = `<div class="order-picked" id="picked"></div><div class="p-answers" id="pool"></div>
        <div class="row-buttons"><button class="btn btn-light" id="undo">↩ Ångra</button><button class="btn btn-primary" id="send" disabled>Skicka</button></div>`;
    if (q.type === 'map') body = `<div id="map" class="map p-map"></div><div class="row-buttons"><button class="btn btn-primary btn-big" id="send" disabled>Tryck på kartan för att sätta nålen</button></div>`;

    if (q.type === 'compass') body = `<div id="aim" class="aim"></div><button class="btn btn-primary btn-big" id="send" disabled>LÅS 🔒</button>`;
    if (q.type === 'stopwatch') body = `<div id="challenge-clock" class="challenge-clock"></div><button class="stop-btn" id="stop" disabled>STOPP</button>`;
    if (q.type === 'shake') body = `<div id="challenge-clock" class="challenge-clock small"></div>
        <div class="shake-box" id="shake-box" style="--fill:${P.fill}">${bottleSvg()}</div><div id="shake-help" class="hint"></div>`;

    show(`${topbar()}<div class="p-screen"><h2 class="p-question">${esc(q.text)}</h2>${body}</div>`);
    startTimer(q.type === 'stopwatch' || q.type === 'shake');
    if (q.type === 'compass') wireCompass(q);
    if (q.type === 'stopwatch') wireStopwatch(q);
    if (q.type === 'shake') wireShake(q);

    if (q.type === 'quiz' && q.images) wirePick();
    else if (q.type === 'quiz') app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => sendAnswer(Number(b.dataset.v)));
    if (q.type === 'truefalse') app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => sendAnswer(b.dataset.v === '1'));
    if (q.type === 'slider') wireSlider(q);
    if (q.type === 'order') wireOrder(q);
    if (q.type === 'map') wireMap(q);
  }

  function sliderHtml(q, sendText = 'Skicka svar') {
    return `<div class="card slider-card">
        <div class="slider-value" id="sv"></div>
        <input type="range" id="range" min="${q.min}" max="${q.max}" step="${q.step}">
        <div class="slider-minmax"><span>${esc(fmtValue(q, q.min))}</span><span>${esc(fmtValue(q, q.max))}</span></div>
        <div class="nudge">
          <button class="btn btn-light" data-d="${-q.bigStep}">−${esc(q.unit === 'time' ? q.bigStep + ' min' : q.bigStep)}</button>
          <button class="btn btn-light" data-d="${-q.step}">−${esc(q.unit === 'time' ? q.step + ' min' : q.step)}</button>
          <button class="btn btn-light" data-d="${q.step}">+${esc(q.unit === 'time' ? q.step + ' min' : q.step)}</button>
          <button class="btn btn-light" data-d="${q.bigStep}">+${esc(q.unit === 'time' ? q.bigStep + ' min' : q.bigStep)}</button>
        </div>
      </div>
      <button class="btn btn-primary btn-big" id="send">${esc(sendText)}</button>`;
  }

  function wireSlider(q, onSend = sendAnswer) {
    const r = document.getElementById('range'), sv = document.getElementById('sv');
    r.value = q.min; // starting in the middle would give away points for just pressing send
    const upd = () => sv.textContent = fmtValue(q, Number(r.value));
    r.oninput = upd; upd();
    app.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      r.value = Math.min(q.max, Math.max(q.min, Number(r.value) + Number(b.dataset.d))); upd();
    });
    document.getElementById('send').onclick = () => onSend(Number(r.value));
  }

  // ---------- betting ----------
  function renderWager(m) {
    const q = { min: 0, max: m.max, step: 1, bigStep: Math.max(10, Math.round(m.max / 10)), unit: 'poäng' };
    show(`${topbar()}<div class="p-screen casino">
      <h1 class="neon">🎰 CASINO TIME</h1><h2 class="neon pink">RISK IT OR LOSE IT</h2>
      <p class="hint">${m.category ? `Sista frågan: <b>${esc(m.category)}</b><br>` : ''}Rätt svar: ni vinner insatsen. Fel: ni förlorar den.</p>
      ${m.max > 0 ? sliderHtml(q, 'Satsa! 🎲') : '<div class="card"><p>Ni har inga poäng att satsa, men ni kan fortfarande svara på frågan!</p></div><button class="btn btn-primary btn-big" id="send">Okej!</button>'}
      <p class="hint small">Hinner ni inte trycka satsar ni inget.</p></div>`);
    startTimer();
    const bet = value => { if (conn && conn.open) conn.send({ t: 'bet', value }); };
    if (m.max > 0) wireSlider(q, bet); else document.getElementById('send').onclick = () => bet(0);
  }

  // ---------- compass ----------
  function wireCompass(q) {
    const aim = document.getElementById('aim'), btn = document.getElementById('send');
    let heading = null, vx = 0, vy = 0, waiting = null;
    btn.onclick = () => heading !== null && sendAnswer(Math.round(heading * 10) / 10);

    const onTurn = e => {
      let h = null;
      if (typeof e.webkitCompassHeading === 'number') { if (!(e.webkitCompassAccuracy < 0)) h = e.webkitCompassHeading; }
      else if (e.alpha !== null && (e.absolute || e.type === 'deviceorientationabsolute')) h = 360 - e.alpha;
      if (h === null) return;
      // Magnetic north -> true north, and follow the screen if the phone is held sideways.
      h += q.declination + ((screen.orientation && screen.orientation.angle) || 0);
      const a = h * Math.PI / 180, k = heading === null ? 1 : 0.2; // smooth out jitter
      vx += (Math.cos(a) - vx) * k; vy += (Math.sin(a) - vy) * k;
      heading = (Math.atan2(vy, vx) * 180 / Math.PI + 360) % 360;
      clearTimeout(waiting);
      btn.disabled = false;
    };
    const stop = () => {
      clearTimeout(waiting);
      removeEventListener('deviceorientation', onTurn);
      removeEventListener('deviceorientationabsolute', onTurn);
    };
    const manualLink = () => { const b = document.getElementById('no-compass'); if (b) b.onclick = manual; };

    function live() {
      aim.innerHTML = `<div class="aim-arrow">⬆</div><p class="hint">Håll mobilen platt. Pilen ska peka mot <b>${esc(q.targetName)}</b>.</p>
        <button class="link-btn" id="no-compass">Kompassen funkar inte</button>`;
      manualLink();
      addEventListener('deviceorientation', onTurn);
      addEventListener('deviceorientationabsolute', onTurn);
      waiting = setTimeout(manual, 2500);
    }

    /** No compass: turn an arrow on a compass rose with a finger instead. */
    function manual() {
      stop();
      heading = null; btn.disabled = true;
      aim.innerHTML = `<p class="hint">Dra pilen åt det håll <b>${esc(q.targetName)}</b> ligger. Norr är uppåt.</p>${roseSvg([{ deg: 0, color: P.color, cls: 'mine' }])}`;
      const rose = aim.querySelector('.rose'), arrow = aim.querySelector('.mine');
      const turn = e => {
        const r = rose.getBoundingClientRect();
        heading = (Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180 / Math.PI + 360) % 360;
        arrow.setAttribute('transform', `rotate(${heading} 200 200)`);
        btn.disabled = false;
      };
      rose.onpointerdown = e => { rose.setPointerCapture(e.pointerId); turn(e); };
      rose.onpointermove = e => { if (rose.hasPointerCapture(e.pointerId)) turn(e); };
    }

    let alive = true;
    cleanup = () => { alive = false; stop(); };
    if (P.sensors === false) manual();
    else if (sensorsNeedTap()) {
      aim.innerHTML = `<button class="btn btn-light btn-big" id="perm">🧭 Aktivera kompassen</button><button class="link-btn" id="no-compass">Kompassen funkar inte</button>`;
      manualLink();
      document.getElementById('perm').onclick = async () => { const ok = await askSensors(); if (alive) (ok ? live : manual)(); };
    } else live();
  }

  // ---------- stopwatch and shake ----------
  /** Runs onFrame(clock) every frame until the screen changes. */
  function runChallenge(q, onFrame) {
    const el = document.getElementById('challenge-clock');
    (function frame() {
      if (!el.isConnected) return;
      const c = challengeClock(q, performance.now() - P.startedAt);
      el.textContent = c.text; el.dataset.phase = c.phase;
      onFrame(c);
      requestAnimationFrame(frame);
    })();
  }

  function wireStopwatch(q) {
    const btn = document.getElementById('stop');
    runChallenge(q, c => { btn.disabled = c.phase !== 'hidden'; });
    btn.onpointerdown = () => {
      const c = challengeClock(q, performance.now() - P.startedAt);
      if (c.phase === 'hidden') sendAnswer(Math.round(c.t * 100) / 100);
    };
  }

  function wireShake(q) {
    const box = document.getElementById('shake-box'), help = document.getElementById('shake-help');
    let fill = P.fill, sent = fill, lastSend = 0, lastMotion = 0, hasMotion = false, clock = { phase: 'lead' };

    const add = amount => {
      if (clock.phase !== 'go' || fill >= 1) return;
      fill = Math.min(1, fill + amount);
      box.style.setProperty('--fill', fill);
      if (fill >= 1) help.textContent = 'FULL FLASKA! 🍾';
    };
    const onMotion = e => {
      const pure = e.acceleration && e.acceleration.x !== null, a = pure ? e.acceleration : e.accelerationIncludingGravity;
      if (!a || a.x === null) return;
      const now = performance.now(), dt = lastMotion ? Math.min(0.1, (now - lastMotion) / 1000) : 0;
      lastMotion = now;
      if (!hasMotion) { hasMotion = true; helpText(); }
      const force = Math.abs(Math.hypot(a.x, a.y, a.z) - (pure ? 0 : 9.81));
      // Under 4 m/s² is just holding the phone; from 20 m/s² the bottle fills at full speed.
      add(Math.max(0, Math.min(1, (force - 4) / 16)) * dt / q.fillSeconds);
    };
    // Phones without a motion sensor tap instead: about 8 taps a second fills it like a good shake.
    box.onpointerdown = () => { if (!hasMotion) add(1 / (8 * (q.fillSeconds + 2))); };

    function helpText() {
      if (sensorsNeedTap()) {
        help.innerHTML = '<button class="btn btn-light btn-big" id="perm">📱 Aktivera skakningen</button>';
        document.getElementById('perm').onclick = async () => { await askSensors(); if (help.isConnected) helpText(); };
      } else help.textContent = hasMotion ? 'Håll hårt och SKAKA!' : 'Skaka! Händer inget? Tryck snabbt på flaskan.';
    }
    helpText();
    addEventListener('devicemotion', onMotion);
    cleanup = () => removeEventListener('devicemotion', onMotion);

    runChallenge(q, c => {
      clock = c;
      box.classList.toggle('shaking', c.phase === 'go' && fill < 1);
      const now = performance.now();
      if (fill > sent && (fill >= 1 || c.phase === 'done' || now - lastSend > 200) && conn && conn.open) {
        conn.send({ t: 'shake', q: P.qi, fill });
        sent = fill; lastSend = now;
      }
    });
  }

  function wireOrder(q) {
    const picked = [];
    const draw = () => {
      document.getElementById('picked').innerHTML = q.items.map((_, k) => {
        const it = picked[k] !== undefined ? q.items.find(x => x.i === picked[k]) : null;
        return `<div class="slot ${it ? 'filled' : ''}"><b>${k + 1}.</b> ${it ? esc(it.text) : ''}</div>`;
      }).join('');
      document.getElementById('pool').innerHTML = q.items.map((it, k) => picked.includes(it.i) ? '' :
        `<button class="answer c${k}" data-i="${it.i}"><span class="shape">${SHAPES[k]}</span>${esc(it.text)}</button>`).join('');
      app.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { picked.push(Number(b.dataset.i)); draw(); });
      document.getElementById('send').disabled = picked.length !== q.items.length;
    };
    document.getElementById('undo').onclick = () => { picked.pop(); draw(); };
    document.getElementById('send').onclick = () => sendAnswer(picked.slice());
    draw();
  }

  function wireMap(q) {
    let pin = null, pos = null;
    const btn = document.getElementById('send');
    map = makeMap(document.getElementById('map'), q, p => {
      pos = p;
      if (pin) pin.setLatLng(p); else pin = L.marker(p, { icon: pinIcon(P.color) }).addTo(map);
      btn.disabled = false; btn.textContent = 'Skicka svar 📍';
    });
    btn.onclick = () => pos && sendAnswer(pos);
  }

  /** Picture question: tapping a picture drops the team's pin where you tapped. */
  function wirePick() {
    let choice = null;
    const btn = document.getElementById('send');
    app.querySelectorAll('.pick').forEach(tile => tile.onclick = e => {
      app.querySelectorAll('.pick-pin').forEach(p => p.remove());
      app.querySelectorAll('.pick').forEach(t => t.classList.toggle('picked', t === tile));
      const r = tile.getBoundingClientRect();
      tile.insertAdjacentHTML('beforeend', `<span class="pick-pin" style="left:${e.clientX - r.left}px;top:${e.clientY - r.top}px"><span class="pin" style="background:${P.color}"></span></span>`);
      choice = Number(tile.dataset.v);
      btn.disabled = false; btn.textContent = 'Skicka svar 📍';
    });
    btn.onclick = () => choice !== null && sendAnswer(choice);
  }

  function renderReveal(m) {
    const good = m.correct;
    const partial = !good && m.points > 0;
    const total = m.points + (m.bet || 0);
    show(`${topbar()}<div class="center-screen reveal-screen ${good ? 'good' : partial ? 'partial' : 'bad'}">
      <div class="big-icon">${good ? '✅' : partial ? '👌' : m.answered ? '❌' : '⌛'}</div>
      <h1>${good ? 'Rätt!' : partial ? 'Nära!' : m.answered ? 'Fel' : 'Inget svar'}</h1>
      <div class="points">${signed(total)}</div>
      ${m.bet ? `<p>🎰 Insatsen: <b>${signed(m.bet)}</b></p>` : ''}
      ${m.guess ? `<p><b>${esc(m.guess)}</b></p>` : ''}
      ${m.answerText ? `<p>Rätt svar: <b>${esc(m.answerText)}</b></p>` : ''}
      ${m.explanation ? `<p class="explain-text">💡 ${esc(m.explanation)}</p>` : ''}
      ${m.practice ? '<p>🧪 Testfråga – poängen räknas inte. Ju närmare, desto fler poäng!</p>' : `<p>Ni ligger på plats <b>${m.rank}</b> av ${m.of}</p>`}
    </div>`);
    if (good) confetti(2000);
  }

  /** Tap the bottle to send a champagne emoji to the big screen. */
  function cheerHtml() { return '<button class="cheer-btn" id="cheer" aria-label="Skicka champagne">🍾</button><p>Tryck för att skåla på storskärmen!</p>'; }
  function wireCheer() {
    document.getElementById('cheer').onclick = () => { if (conn && conn.open) conn.send({ t: 'cheer' }); };
  }

  function renderScoreboard(m) {
    show(`${topbar()}<div class="center-screen reveal-screen">
      <h1>Plats ${m.rank} av ${m.of}</h1><div class="points">${m.score} poäng</div>${cheerHtml()}</div>`);
    wireCheer();
  }

  /** The team's own prizes. Each appears when the big screen reveals it. */
  function renderAwards(m) {
    show(`${topbar()}<div class="center-screen reveal-screen">
      <h1>Prisutdelning 🏅</h1><p>Titta på storskärmen!</p>
      ${m.prizes.map(p => `<div class="award-winner p-prize" style="--delay:${awardDelay(p.k)}s"><b>${p.icon} Ni vann ${esc(p.title)}!</b><br>${esc(p.detail)}</div>`).join('')}
      ${cheerHtml()}</div>`);
    wireCheer();
  }

  function renderEnd(m) {
    show(`${topbar()}<div class="center-screen reveal-screen good">
      <div class="big-icon">${['🥇', '🥈', '🥉'][m.rank - 1] || '🎉'}</div>
      <h1>Plats ${m.rank} av ${m.of}</h1>
      <div class="points">${m.score} poäng</div>
      ${m.prizes.map(p => `<p><b>${p.icon} ${esc(p.title)}</b></p>`).join('')}
      <p>Gott nytt år! 🎆</p>${cheerHtml()}
    </div>`);
    wireCheer();
    if (m.rank <= 3) confetti(6000);
  }

  // Auto-rejoin if this phone already joined this room (e.g. after a refresh).
  if (P.room && P.name && localStorage.getItem('nyq26-room') === P.room) { renderStatus('Återansluter…'); connect(); }
  else renderJoin();
})();
