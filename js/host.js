/* Host screen: runs on the TV / laptop. Owns all game state. */
(function () {
  const Q = QUIZ.questions;
  const app = document.getElementById('app');
  const SAVE_KEY = 'new-year-quiz-2026-host';
  const S = {
    code: null, phase: 'start', qi: -1,
    teams: new Map(),      // name -> { name, score, prevRank, color, conn, bet, gamble: { share, result }, answers: { [qi]: {value, elapsed, points, correct} } }
    startAt: 0, endsAt: 0, limit: 30, orderShuffle: null,
  };
  let peer = null, timer = null, map = null, openRetries = 0;

  // ---------- persistence (survives an accidental refresh of the host page) ----------
  function save() {
    const teams = [...S.teams.values()].map(t => ({ name: t.name, score: t.score, prevRank: t.prevRank, color: t.color, bet: t.bet, gamble: t.gamble, answers: t.answers }));
    localStorage.setItem(SAVE_KEY, JSON.stringify({ code: S.code, qi: S.qi, phase: S.phase, teams, orderShuffle: S.orderShuffle }));
  }
  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
  }

  // ---------- networking ----------
  function newCode() {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    return Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  }

  function openPeer(code, resuming, onOpen) {
    S.code = code;
    renderStatus(resuming ? 'Återansluter rummet…' : 'Skapar rum…');
    peer = new Peer(PEER_PREFIX + code, peerOptions);
    let opened = false;
    peer.on('open', () => {
      openRetries = 0;
      // PeerJS fires 'open' again after a dropped connection: keep playing where we were.
      if (opened) { render(); return; }
      opened = true;
      if (onOpen) onOpen();
      else if (resuming) render();
      else { S.phase = 'lobby'; save(); render(); }
    });
    peer.on('connection', conn => {
      conn.on('data', msg => onMessage(conn, msg));
      conn.on('close', () => onClose(conn));
      conn.on('error', () => onClose(conn));
    });
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => peer.reconnect(), 1000); });
    peer.on('error', err => {
      console.warn('peer error', err.type, err);
      if (err.type === 'unavailable-id') {
        peer.destroy();
        if (resuming && openRetries++ < 10) setTimeout(() => openPeer(code, true, onOpen), 3000);
        else openPeer(newCode(), false);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        renderStatus('Tappade kontakten med servern – försöker igen…');
        setTimeout(() => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); }, 2000);
      }
    });
  }

  function send(team, msg) {
    if (team.conn && team.conn.open) { try { team.conn.send(msg); } catch (e) { console.warn(e); } }
  }

  function onClose(conn) {
    for (const t of S.teams.values()) if (t.conn === conn) t.conn = null;
    refreshTeams();
  }

  function onMessage(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'join') {
      const name = String(msg.name || '').trim().slice(0, 24);
      if (!name) return;
      let team = S.teams.get(name.toLowerCase());
      if (!team) {
        team = { name, score: 0, bet: 0, prevRank: null, color: TEAM_COLORS[S.teams.size % TEAM_COLORS.length], conn: null, answers: {} };
        S.teams.set(name.toLowerCase(), team);
        Sound.play('join');
      }
      if (team.conn && team.conn !== conn) { try { team.conn.close(); } catch { } }
      team.conn = conn;
      send(team, { t: 'welcome', name: team.name, color: team.color, score: team.score, title: QUIZ.title });
      syncTeam(team);
      save();
      refreshTeams();
    } else if (msg.t === 'answer') {
      const team = teamOf(conn);
      if (!team || S.phase !== 'question' || Q[S.qi].type === 'shake' || msg.q !== S.qi || team.answers[S.qi]) return;
      const elapsed = Math.min(S.limit, (Date.now() - S.startAt) / 1000);
      const res = scoreAnswer(Q[S.qi], msg.value, elapsed, S.limit);
      team.answers[S.qi] = { value: msg.value, elapsed, points: res.points, correct: res.correct };
      send(team, { t: 'answered' });
      Sound.play('answer');
      refreshTeams();
      if (everyoneOnline(t => t.answers[S.qi])) endSoon(700);
    } else if (msg.t === 'shake') {
      const team = teamOf(conn), q = Q[S.qi];
      if (!team || S.phase !== 'question' || msg.q !== S.qi || q.type !== 'shake') return;
      const prev = team.answers[S.qi] ? team.answers[S.qi].value : { fill: 0, t: 0 };
      if (prev.fill >= 1) return;
      const elapsed = (Date.now() - S.startAt) / 1000;
      const value = { fill: Math.max(prev.fill, Math.min(1, Number(msg.fill) || 0)), t: Math.max(0, Math.min(q.duration, elapsed - LEAD)) };
      const res = scoreAnswer(q, value, elapsed, S.limit);
      team.answers[S.qi] = { value, elapsed, points: res.points, correct: res.correct };
      updateBottles();
      if (value.fill >= 1 && everyoneOnline(t => t.answers[S.qi] && t.answers[S.qi].value.fill >= 1)) endSoon(2000);
    } else if (msg.t === 'bet') {
      const team = teamOf(conn);
      if (!team || S.phase !== 'wager' || team.betLocked) return;
      team.bet = Math.max(0, Math.min(maxBet(team), Math.round(Number(msg.value) || 0)));
      team.betLocked = true;
      send(team, { t: 'betOk', bet: team.bet });
      Sound.play('coin');
      save();
      refreshBets();
      if (everyoneOnline(t => t.betLocked)) endSoon(1200);
    } else if (msg.t === 'cheer') {
      const team = teamOf(conn);
      if (!team || !['scoreboard', 'awards', 'final'].includes(S.phase) || Date.now() - (team.lastCheer || 0) < 150) return;
      team.lastCheer = Date.now();
      Sound.play('pop');
      cheer(team);
    }
  }

  function teamOf(conn) { return [...S.teams.values()].find(t => t.conn === conn); }
  function everyoneOnline(done) {
    const online = [...S.teams.values()].filter(t => t.conn && t.conn.open);
    return online.length > 0 && online.every(done);
  }
  /** Move on shortly, unless the host already did. */
  function endSoon(ms) {
    const qi = S.qi, phase = S.phase;
    setTimeout(() => { if (S.qi === qi && S.phase === phase) timeUp(); }, ms);
  }

  // ---------- betting ----------
  function maxBet(team) { return Math.floor(Math.max(0, team.score) / 2); }
  /** Points won or lost on the bet for the current question. */
  function betResult(team) {
    if (!Q[S.qi].wager || !team.bet) return 0;
    const a = team.answers[S.qi];
    return a && a.correct ? team.bet : -team.bet;
  }

  /** A champagne bottle flies up over the big screen. */
  function cheer(team) {
    if (document.querySelectorAll('.cheer').length > 60) return;
    const el = document.createElement('div');
    el.className = 'cheer';
    el.style.left = 4 + Math.random() * 88 + 'vw';
    el.style.setProperty('--tilt', -30 + Math.random() * 60 + 'deg');
    el.innerHTML = `🍾<span class="chip" style="background:${team.color}">${esc(team.name)}</span>`;
    el.onanimationend = e => { if (e.target === el) el.remove(); };
    document.body.appendChild(el);
  }

  /** The team's name rains down over the big screen. */
  function rainName(team) {
    for (let k = 0; k < 28; k++) {
      const el = document.createElement('span');
      el.className = 'chip name-rain';
      el.textContent = team.name;
      el.style.cssText = `background:${team.color};left:${Math.random() * 92}vw;font-size:${1 + Math.random() * 1.2}rem;--tilt:${-25 + Math.random() * 50}deg;animation-delay:${Math.random() * 1.6}s`;
      el.onanimationend = () => el.remove();
      document.body.appendChild(el);
    }
  }

  /** Celebrate overtakes: one hurray, then the names of climbers now in the top 5, highest score first. */
  function celebrateClimbers() {
    const climbers = ranking().filter(t => climbed(t) > 0), qi = S.qi;
    if (!climbers.length || S.celebrated === qi) return;
    S.celebrated = qi;
    const later = (ms, fn) => setTimeout(() => { if (S.phase === 'scoreboard' && S.qi === qi) fn(); }, ms);
    later(1500, () => Sound.play('hurray')); // when the rows have changed places
    climbers.filter(t => rankOf(t) <= 5).forEach((t, k) => later(1500 + k * 1700, () => { rainName(t); if (k) Sound.play('whoosh'); }));
  }

  /** Bring a (re)joining phone up to date with the current phase. */
  function syncTeam(team) {
    if (S.phase === 'lobby') send(team, { t: 'lobby' });
    else if (S.phase === 'intro') send(team, { t: 'intro' });
    else if (S.phase === 'wager') send(team, team.betLocked ? { t: 'betOk', bet: team.bet } : wagerMsg(team));
    else if (S.phase === 'question') {
      if (Q[S.qi].type !== 'shake' && team.answers[S.qi]) send(team, { t: 'answered' });
      else send(team, questionMsg(team));
    } else if (S.phase === 'reveal') send(team, revealMsg(team));
    else if (S.phase === 'scoreboard') send(team, scoreboardMsg(team));
    else if (S.phase === 'awards') send(team, awardsMsg(team));
    else if (S.phase === 'final') send(team, finalMsg(team));
  }

  function broadcast(fn) { for (const t of S.teams.values()) send(t, typeof fn === 'function' ? fn(t) : fn); }

  function questionMsg(team) {
    const a = team.answers[S.qi];
    return {
      t: 'question', q: S.qi, label: questionLabel(), remaining: Math.max(0, S.endsAt - Date.now()), elapsed: Date.now() - S.startAt,
      fill: Q[S.qi].type === 'shake' && a ? a.value.fill : 0, data: publicQuestion(Q[S.qi], S.orderShuffle),
    };
  }
  function questionLabel() {
    const pos = questionPos(Q, S.qi);
    return pos.practice ? 'Test' : pos.num + '/' + pos.total;
  }
  function wagerMsg(team) { return { t: 'wager', label: questionLabel(), max: maxBet(team), score: team.score, category: Q[S.qi].category, remaining: Math.max(0, S.endsAt - Date.now()) }; }
  function scoreboardMsg(team) { return { t: 'scoreboard', score: team.score, rank: rankOf(team), of: S.teams.size }; }

  function ranking() { return [...S.teams.values()].sort((a, b) => b.score - a.score); }
  function rankOf(team) { return ranking().indexOf(team) + 1; }
  /** Places gained on the last question. Negative if the team dropped. */
  function climbed(team) { return team.prevRank ? team.prevRank - rankOf(team) : 0; }

  function revealMsg(team) {
    const a = team.answers[S.qi];
    return { t: 'reveal', q: S.qi, answered: !!a, correct: a ? a.correct : false, points: a ? a.points : 0, bet: betResult(team), guess: a ? guessText(Q[S.qi], a.value) : '', score: team.score, rank: rankOf(team), of: S.teams.size, answerText: answerText(Q[S.qi]), explanation: Q[S.qi].explanation, practice: !!Q[S.qi].practice };
  }
  function awardsMsg(team) { return { t: 'awards', score: team.score, prizes: prizesOf(team) }; }
  function finalMsg(team) { return { t: 'end', score: team.score, rank: rankOf(team), of: S.teams.size, prizes: prizesOf(team) }; }

  // ---------- prizes ----------
  /** Side prizes. Teams that tie share the prize; a prize nobody earned is left out. */
  function awards() {
    const teams = [...S.teams.values()];
    /** Teams with the highest value. valueOf returns null for teams that aren't in the running. */
    const best = valueOf => {
      const list = teams.map(team => ({ team, v: valueOf(team) })).filter(x => x.v !== null);
      const top = Math.max(...list.map(x => x.v));
      return { teams: list.filter(x => x.v === top).map(x => x.team), v: top };
    };
    /** f(question, answer) for each of a team's counted answers, without nulls. */
    const each = (team, f) => Q.map((q, i) => !q.practice && team.answers[i] ? f(q, team.answers[i]) : null).filter(v => v !== null);
    const maxOrNull = list => list.length ? Math.max(...list) : null;

    const fast = best(t => maxOrNull(each(t, (q, a) => ['quiz', 'truefalse', 'order'].includes(q.type) && a.correct ? -a.elapsed : null)));
    const lost = best(t => maxOrNull(each(t, (q, a) => q.type === 'map' && answerError(q, a.value) > (q.fullWithin || q.radiusKm || 0) ? Math.round(answerError(q, a.value)) : null)));
    const gamble = best(t => t.gamble ? t.gamble.share : null);
    return [
      { icon: '⚡', title: 'Snabbaste fingret', teams: fast.teams, detail: `Rätt svar på ${fmtSeconds(-fast.v)}` },
      { icon: '🧭', title: 'Mest vilse på kartan', teams: lost.teams, detail: `${lost.v.toLocaleString('sv-SE')} km fel` },
      { icon: '🎰', title: 'Största gamblern', teams: gamble.teams, detail: `Satsade ${gamble.v} % av poängen`, note: t => signed(t.gamble.result) },
    ].filter(a => a.teams.length);
  }
  /** A team's own prizes. k = when in the ceremony each one is revealed. */
  function prizesOf(team) {
    return awards().map((a, k) => ({ k, icon: a.icon, title: a.title, detail: a.detail, won: a.teams.includes(team) })).filter(a => a.won);
  }

  // ---------- game flow ----------
  function startIntro() {
    S.phase = 'intro';
    broadcast({ t: 'intro' });
    render();
    setTimeout(() => { if (S.phase === 'intro') goTo(0); }, 8000);
  }

  /** Go to question i, by way of the casino if teams may bet on it. */
  function goTo(i) { if (Q[i].wager) startWager(i); else startQuestion(i); }

  function startWager(i) {
    S.qi = i; S.phase = 'wager';
    for (const t of S.teams.values()) { t.bet = 0; t.betLocked = false; }
    startClock(QUIZ.wagerTime || 30);
    broadcast(t => wagerMsg(t));
    save();
    render();
  }

  function startClock(seconds) {
    S.limit = seconds;
    S.startAt = Date.now();
    S.endsAt = S.startAt + seconds * 1000;
    clearInterval(timer);
    timer = setInterval(tick, 200);
  }

  function startQuestion(i) {
    S.qi = i; S.phase = 'question';
    const q = Q[i];
    if (q.type === 'order') {
      const idx = q.items.map((_, k) => k);
      do { S.orderShuffle = shuffle(idx); } while (S.orderShuffle.every((v, k) => v === k));
    } else S.orderShuffle = null;
    for (const t of S.teams.values()) delete t.answers[i];
    startClock(questionTime(q));
    broadcast(t => questionMsg(t));
    save();
    render();
  }

  function tick() {
    const left = Math.max(0, Math.ceil((S.endsAt - Date.now()) / 1000));
    const el = document.getElementById('timer');
    if (el && left > 0 && left <= 5 && el.textContent !== String(left)) Sound.play('tick');
    if (el) { el.textContent = left; el.classList.toggle('urgent', left <= 5); }
    if (Date.now() >= S.endsAt) timeUp();
  }

  function timeUp() {
    if (S.phase === 'wager') startQuestion(S.qi);
    else reveal();
  }

  function reveal() {
    if (S.phase !== 'question') return;
    clearInterval(timer);
    const before = ranking();
    // Before anyone has points there are no places to climb from.
    before.forEach((t, k) => t.prevRank = before[0].score > 0 ? k + 1 : null);
    for (const t of S.teams.values()) {
      const a = t.answers[S.qi];
      if (t.bet && Q[S.qi].wager) t.gamble = { share: Math.round(50 * t.bet / maxBet(t)), result: betResult(t) };
      t.lastPoints = (a && !Q[S.qi].practice ? a.points : 0) + betResult(t);
      t.score += t.lastPoints;
    }
    S.phase = 'reveal';
    broadcast(t => revealMsg(t));
    save();
    render();
  }

  function next() {
    if (S.phase === 'lobby') startIntro();
    else if (S.phase === 'intro') goTo(0);
    else if (S.phase === 'question' || S.phase === 'wager') timeUp();
    else if (S.phase === 'reveal' && !Q[S.qi].practice) { S.phase = 'scoreboard'; broadcast(t => scoreboardMsg(t)); save(); render(); }
    else if (S.phase === 'reveal' || S.phase === 'scoreboard') {
      if (S.qi + 1 < Q.length) goTo(S.qi + 1);
      else if (awards().length) { S.phase = 'awards'; broadcast(t => awardsMsg(t)); save(); render(); }
      else showFinal();
    } else if (S.phase === 'awards') showFinal();
  }
  function showFinal() {
    S.phase = 'final';
    broadcast(t => finalMsg(t));
    save();
    render();
  }

  // ---------- rendering ----------
  function destroyMap() { if (map) { map.remove(); map = null; } }

  function renderStatus(text) {
    destroyMap();
    app.innerHTML = `<div class="center-screen"><div class="card big-card"><div class="spinner"></div><p>${esc(text)}</p></div></div>`;
  }

  function joinUrl() { return new URL('play.html?room=' + S.code, location.href).href; }

  /** Tell the sound which screen is up. */
  function updateSound() {
    const q = Q[S.qi];
    Sound.scene(S.phase + S.qi, S.phase, {
      type: q && q.type, words: (QUIZ.intro || [QUIZ.title])[0].split(' ').length, count: S.phase === 'awards' ? awards().length : 0,
      good: [...S.teams.values()].some(t => t.answers[S.qi] && t.answers[S.qi].points > 0),
    });
  }

  function render() {
    destroyMap();
    document.querySelectorAll('.name-rain').forEach(el => el.remove());
    updateSound();
    ({ lobby: renderLobby, intro: renderIntro, wager: renderWager, question: renderQuestion, reveal: renderReveal, scoreboard: renderScoreboard, awards: renderAwards, final: renderFinal }[S.phase] || (() => { }))();
  }

  function teamChips() {
    const teams = [...S.teams.values()];
    if (!teams.length) return '<p class="muted">Inga lag ännu – skanna QR-koden!</p>';
    return teams.map(t => `<span class="chip ${t.conn && t.conn.open ? '' : 'offline'}" style="background:${t.color}">${esc(t.name)}</span>`).join('');
  }

  function refreshTeams() {
    const el = document.getElementById('teams');
    if (el) el.innerHTML = teamChips();
    const cnt = document.getElementById('answer-count');
    if (cnt) cnt.textContent = [...S.teams.values()].filter(t => t.answers[S.qi]).length;
    const tot = document.getElementById('team-count');
    if (tot) tot.textContent = S.teams.size;
  }

  function renderLobby() {
    const url = joinUrl();
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    app.innerHTML = `
      <div class="lobby">
        <h1 class="title">${esc(QUIZ.title)}</h1>
        <p class="subtitle">${esc(QUIZ.subtitle || '')}</p>
        <div class="lobby-grid">
          <div class="card join-card">
            <div class="qr">${qr.createSvgTag({ cellSize: 7, margin: 2, scalable: true })}</div>
            <p>Skanna eller gå till</p>
            <p class="url">${esc(url.replace(/^https?:\/\//, ''))}</p>
            <p>Rumskod</p>
            <div class="code">${esc(S.code)}</div>
          </div>
          <div class="card teams-card">
            <h2>Lag (<span id="team-count">${S.teams.size}</span>)</h2>
            <div id="teams" class="chips">${teamChips()}</div>
          </div>
        </div>
        <div class="host-actions">
          <button class="btn btn-primary btn-big" id="next">Starta quizet ▶</button>
        </div>
      </div>`;
    document.getElementById('next').onclick = next;
  }

  /** Opening animation: 2026 disappears in the rear-view mirror. */
  function renderIntro() {
    const [title, year, tail] = QUIZ.intro || [QUIZ.title, '', ''];
    app.innerHTML = `
      <div class="intro">
        <div class="intro-mirror"><div class="mirror-glass">
          <div class="mirror-sun"></div><div class="mirror-road"><i></i></div><div class="mirror-year">2026</div>
        </div></div>
        <h1 class="intro-title">${title.split(' ').map((w, k) => `<span style="animation-delay:${0.4 + k * 0.45}s">${esc(w)}</span>`).join(' ')}</h1>
        <p class="intro-year">${esc(year)}</p><p class="intro-tail">${esc(tail)}</p>
        <button class="btn btn-light" id="next">Kör! ▶</button>
      </div>`;
    document.getElementById('next').onclick = next;
    setTimeout(() => { if (S.phase === 'intro') confetti(3000); }, 2400);
  }

  function renderWager() {
    const q = Q[S.qi], symbols = ['🍒', '🍾', '💎', '7️⃣', '🍋', '🎆'];
    const reel = k => `<div class="reel"><div class="reel-strip" style="animation-duration:${1.6 + k * 0.8}s">${Array.from({ length: 12 }, (_, j) => `<span>${symbols[(j + k * 2) % 6]}</span>`).join('')}<span>🍾</span></div></div>`;
    app.innerHTML = `
      <div class="q-screen casino">
        <h1 class="neon">🎰 CASINO TIME 🎰</h1>
        <div class="reels">${[0, 1, 2].map(reel).join('')}</div>
        <h2 class="neon pink">RISK IT OR LOSE IT</h2>
        <div class="card casino-rules">
          <p>Satsa upp till <b>hälften av era poäng</b> på sista frågan${q.category ? `. Ämne: <b>${esc(q.category)}</b>` : ''}</p>
          <div class="odds"><span class="win">Rätt svar: ni vinner lika mycket som ni satsat</span><span class="lose">Fel svar: ni förlorar insatsen</span></div>
        </div>
        <div class="casino-foot"><div id="timer" class="timer">${S.limit}</div>
          <div class="card casino-bets" id="bets"></div>
          <button class="btn btn-light" id="next">Visa frågan ▶</button></div>
      </div>`;
    document.getElementById('next').onclick = next;
    refreshBets();
    tick();
  }

  function refreshBets() {
    const el = document.getElementById('bets');
    if (el) el.innerHTML = [...S.teams.values()].map(t => `<span class="chip ${t.betLocked ? '' : 'offline'}" style="background:${t.color}">${t.betLocked ? '🔒' : '🤔'} ${esc(t.name)}</span>`).join('');
  }

  // ---------- champagne ----------
  /** First full bottle wins. If none is full, the fullest one wins when time is up. */
  function shakeWinner() {
    const list = [...S.teams.values()].filter(t => t.answers[S.qi] && t.answers[S.qi].value.fill > 0)
      .map(team => ({ team, ...team.answers[S.qi].value }));
    const full = list.filter(x => x.fill >= 1).sort((a, b) => a.t - b.t);
    if (full.length) return full[0].team;
    return S.phase === 'reveal' && list.length ? list.sort((a, b) => b.fill - a.fill)[0].team : null;
  }

  function bottlesHtml() {
    return [...S.teams.values()].map(t => `<div class="bottle-card" style="background:${t.color}">
      <div class="spray">${'<i></i>'.repeat(14)}</div>${bottleSvg()}<b>${esc(t.name)}</b><span class="bottle-pct"></span></div>`).join('') || '<p class="hint">Inga lag</p>';
  }

  function updateBottles() {
    const box = document.getElementById('bottles');
    if (!box) return;
    const teams = [...S.teams.values()], winner = shakeWinner();
    if (box.querySelectorAll('.bottle-card').length !== teams.length) box.innerHTML = bottlesHtml();
    box.querySelectorAll('.bottle-card').forEach((card, k) => {
      const a = teams[k].answers[S.qi], fill = a ? a.value.fill : 0;
      card.style.setProperty('--fill', fill);
      if (teams[k] === winner && !card.classList.contains('popped')) Sound.play('pop');
      card.classList.toggle('popped', teams[k] === winner);
      card.querySelector('.bottle-pct').textContent = (teams[k] === winner ? '🥇 ' : '') + Math.floor(fill * 100) + ' %' + (S.phase === 'reveal' && a ? ` · +${a.points}` : '');
    });
  }

  /** Big clock for stopwatch and shake challenges. Stops by itself when the screen changes. */
  function runChallengeClock(q) {
    const el = document.getElementById('challenge-clock');
    (function frame() {
      if (!el.isConnected) return;
      const c = challengeClock(q, Date.now() - S.startAt);
      if (el.dataset.phase && c.phase !== el.dataset.phase) Sound.play({ hidden: 'whoosh', done: 'horn' }[c.phase] || 'go');
      else if (c.phase === 'lead' && c.text !== el.textContent && Number(c.text)) Sound.play('tick');
      el.textContent = c.text;
      el.dataset.phase = c.phase;
      requestAnimationFrame(frame);
    })();
  }

  function mediaHtml(q) {
    if (q.type === 'stopwatch') return '<div id="challenge-clock" class="challenge-clock"></div>';
    if (q.type === 'shake') return '<div class="shake-stage"><div id="challenge-clock" class="challenge-clock small"></div><div id="bottles" class="bottles"></div></div>';
    if (q.type === 'compass') return roseSvg([], '<text x="200" y="235" text-anchor="middle" font-size="100">' + q.emoji + '</text>');
    if (q.images) return imageGridHtml(q);
    if (q.image) return `<img class="q-image" src="${esc(q.image)}" alt="">`;
    return `<div class="q-emoji">${q.emoji || '❓'}</div>`;
  }

  function header(q) {
    const pos = questionPos(Q, S.qi);
    const num = pos.practice ? '🧪 Testfråga – poängen räknas inte' : `Fråga ${pos.num} / ${pos.total}`;
    return `<div class="q-header"><span class="q-num">${num}</span><h1>${esc(q.text)}</h1></div>`;
  }

  function renderQuestion() {
    const q = Q[S.qi];
    let bottom = '';
    if (q.type === 'quiz' && q.images) bottom = `<p class="hint">Sätt en nål på rätt bild i mobilen 📍</p>`;
    else if (q.type === 'quiz') bottom = `<div class="answers">${q.options.map((o, k) => `<div class="answer c${k}"><span class="shape">${SHAPES[k]}</span>${esc(o)}</div>`).join('')}</div>`;
    if (q.type === 'truefalse') bottom = `<div class="answers two"><div class="answer c1"><span class="shape">${SHAPES[1]}</span>Sant</div><div class="answer c0"><span class="shape">${SHAPES[0]}</span>Falskt</div></div>`;
    if (q.type === 'slider') bottom = `<div class="card slider-host"><span>${esc(fmtValue(q, q.min))}</span><div class="slider-track"></div><span>${esc(fmtValue(q, q.max))}</span><p>Dra reglaget i mobilen!${q.practice ? ' Ju närmare rätt svar, desto fler poäng – och snabbt svar ger mer.' : ''}</p></div>`;
    if (q.type === 'order') bottom = `<div class="answers">${S.orderShuffle.map((i, k) => `<div class="answer c${k}"><span class="shape">${SHAPES[k]}</span>${esc(q.items[i])}</div>`).join('')}</div><p class="hint">Sätt alternativen i rätt ordning i mobilen</p>`;
    if (q.type === 'map') bottom = `<p class="hint">Sätt en nål på kartan i mobilen 📍${q.halfPointsAt ? ' Ju närmare, desto fler poäng!' : ''}</p>`;
    if (q.type === 'compass') bottom = `<p class="hint">Håll mobilen platt, sikta med toppen av den och tryck LÅS 🧭</p>`;
    if (q.type === 'stopwatch') bottom = `<p class="hint">Klockan göms efter ${q.visibleFor} sekunder. Räkna själva och tryck STOPP i mobilen!</p>`;
    if (q.type === 'shake') bottom = `<p class="hint">Håll hårt i mobilen och skaka i ${q.duration} sekunder! 📱💨</p>`;
    const ownClock = q.type === 'stopwatch' || q.type === 'shake'; // a countdown would give the hidden time away

    app.innerHTML = `
      <div class="q-screen">
        ${header(q)}
        <div class="q-middle">
          <div class="side">${ownClock ? '' : `<div id="timer" class="timer">${S.limit}</div>`}</div>
          <div class="media ${q.images || q.type === 'shake' ? 'wide' : ''}">${q.type === 'map' ? '<div id="map" class="map"></div>' : mediaHtml(q)}</div>
          <div class="side"><div class="answered" ${q.type === 'shake' ? 'hidden' : ''}><span id="answer-count">0</span><small>av <span id="team-count">${S.teams.size}</span> svar</small></div>
            <button class="btn btn-light" id="next">Hoppa över ⏭</button></div>
        </div>
        ${bottom}
      </div>`;
    document.getElementById('next').onclick = next;
    if (q.type === 'map') map = makeMap(document.getElementById('map'), q);
    if (ownClock) runChallengeClock(q);
    updateBottles();
    refreshTeams();
    tick();
  }

  /** Every team's guess, closest first. */
  function guessList(q, answers) {
    const sorted = answers.filter(x => x.a).sort((p, r) => answerError(q, p.a.value) - answerError(q, r.a.value));
    return `<div class="card guess-list">${sorted.length ? sorted.map(x => `
      <div class="guess"><span class="dot" style="background:${x.t.color}"></span><b>${esc(x.t.name)}</b>
        <span>${esc(guessText(q, x.a.value))}</span><span class="pts">+${x.a.points}</span></div>`).join('') : '<p class="muted">Ingen svarade 🙈</p>'}
    </div>`;
  }

  function renderReveal() {
    const q = Q[S.qi];
    const teams = [...S.teams.values()];
    const answers = teams.map(t => ({ t, a: t.answers[S.qi] }));
    let body = '';

    if (q.type === 'quiz' && q.images) {
      // Each picture carries the pins of the teams that chose it.
      body = `
        <div class="q-middle"><div class="media wide">${imageGridHtml(q, k => ({
          cls: k === q.answer ? 'correct' : 'wrong',
          extra: (k === q.answer ? '<span class="tick">✔</span>' : '') + `<div class="pins">${answers.filter(x => x.a && x.a.value === k)
            .map(x => `<span class="chip" style="background:${x.t.color}">📍 ${esc(x.t.name)}</span>`).join('')}</div>`,
        }))}</div></div>
        ${whoList(answers, x => x.a && x.a.value === q.answer, 'Rätt svar')}`;
    } else if (q.type === 'quiz' || q.type === 'truefalse') {
      const opts = q.type === 'quiz' ? optionLabels(q) : ['Sant', 'Falskt'];
      const colors = q.type === 'quiz' ? [0, 1, 2, 3] : [1, 0];
      const correctIdx = q.type === 'quiz' ? q.answer : (q.answer ? 0 : 1);
      const val = k => q.type === 'quiz' ? k : (k === 0);
      const counts = opts.map((_, k) => answers.filter(x => x.a && x.a.value === val(k)).length);
      const max = Math.max(1, ...counts);
      body = `
        <div class="bars">${opts.map((o, k) => `
          <div class="bar-col"><div class="bar-num">${counts[k]}</div><div class="bar c${colors[k]}" style="height:${14 + 80 * counts[k] / max}px"></div></div>`).join('')}
        </div>
        <div class="answers ${opts.length === 2 ? 'two' : ''}">${opts.map((o, k) => `
          <div class="answer c${colors[k]} ${k === correctIdx ? 'correct' : 'wrong'}"><span class="shape">${SHAPES[colors[k]]}</span>${esc(o)}${k === correctIdx ? '<span class="tick">✔</span>' : ''}</div>`).join('')}
        </div>
        ${whoList(answers, x => x.a && x.a.value === val(correctIdx), 'Rätt svar')}`;
    }

    if (q.type === 'slider') {
      body = `
        <div class="card big-answer"><small>Rätt svar</small><div>${esc(fmtValue(q, q.answer))}</div></div>
        ${q.practice ? `<p class="hint">Ju närmare, desto fler poäng. Den här gången räknas de inte – nu kör vi på riktigt!</p>` : ''}
        ${guessList(q, answers)}`;
    }

    if (q.type === 'order') {
      body = `
        <div class="answers order-reveal">${q.items.map((it, k) => `<div class="answer c${k} correct"><span class="shape">${k + 1}</span>${esc(it)}</div>`).join('')}</div>
        ${whoList(answers, x => x.a && x.a.correct, 'Rätt ordning')}`;
    }

    if (q.type === 'map') {
      body = `<div class="q-middle"><div class="media wide"><div id="map" class="map"></div></div></div>
        <div class="${isGraded(q) ? 'answer-split' : ''}"><div class="card big-answer slim"><small>Rätt svar</small><div>${esc(q.answerLabel || '')}</div></div>
        ${isGraded(q) ? guessList(q, answers) : ''}</div>
        ${isGraded(q) ? '' : whoList(answers, x => x.a && x.a.correct, 'Rätt')}`;
    }

    if (q.type === 'stopwatch') body = `<div class="card big-answer"><small>Rätt tid</small><div>${esc(answerText(q))}</div></div>${guessList(q, answers)}`;

    if (q.type === 'compass') {
      const deg = compassTarget(q), a = q.fullWithin * Math.PI / 180, x = 185 * Math.sin(a), y = 185 * Math.cos(a);
      const wedge = `<path d="M200 200L${200 - x} ${200 - y}A185 185 0 0 1 ${200 + x} ${200 - y}Z" fill="#26890c" fill-opacity=".3" transform="rotate(${deg} 200 200)"/>
        <text x="${200 + 130 * Math.sin(deg * Math.PI / 180)}" y="${212 - 130 * Math.cos(deg * Math.PI / 180)}" text-anchor="middle" font-size="36">${q.emoji}</text>`;
      body = `<div class="compass-reveal">${roseSvg(answers.filter(z => z.a).map(z => ({ deg: z.a.value, color: z.t.color, label: z.t.name })), wedge)}
        <div><div class="card big-answer slim"><small>Rätt riktning</small><div>${esc(answerText(q))}</div></div>${guessList(q, answers)}</div></div>`;
    }

    if (q.type === 'shake') {
      const w = shakeWinner();
      body = `<div class="card big-answer slim"><small>Champagnemästare</small><div>${w ? '🍾 ' + esc(w.name) : 'Ingen skakade 😴'}</div></div><div id="bottles" class="bottles"></div>`;
    }

    if (q.wager) body += `<div class="card who"><b>🎰 Insatser:</b> ${teams.map(t => `<span class="chip" style="background:${t.color}">${esc(t.name)} ${t.bet ? signed(betResult(t)) : 'satsade inget'}</span>`).join('')}</div>`;

    app.innerHTML = `
      <div class="q-screen reveal">
        ${header(q)}
        ${body}
        ${q.explanation ? `<div class="card explain">💡 ${esc(q.explanation)}</div>` : ''}
        <div class="host-actions"><button class="btn btn-primary" id="next">${q.practice ? 'Starta quizet ▶' : 'Poängställning ▶'}</button></div>
      </div>`;
    document.getElementById('next').onclick = next;

    updateBottles();
    if (q.type === 'map') {
      map = makeMap(document.getElementById('map'), { ...q, hideLabels: false });
      if (q.radiusKm) L.circle(q.answer, { radius: q.radiusKm * 1000, color: '#26890c', weight: 3, fillOpacity: 0.2 }).addTo(map);
      const pts = [q.answer];
      answers.filter(x => x.a).forEach(x => {
        if (isGraded(q)) L.polyline([x.a.value, q.answer], { color: x.t.color, weight: 4, dashArray: '8 8' }).addTo(map);
        L.marker(x.a.value, { icon: pinIcon(x.t.color, x.t.name + (isGraded(q) ? ': ' + guessText(q, x.a.value) : '')) }).addTo(map);
        pts.push(x.a.value);
      });
      if (isGraded(q)) L.marker(q.answer, { icon: L.divIcon({ className: 'map-target', html: q.emoji || '⭐', iconSize: [44, 44] }) }).addTo(map);
      (q.markers || []).forEach(m => pts.push(m.pos));
      map.fitBounds(pts, { padding: [50, 50], maxZoom: isGraded(q) ? 9 : 19 });
    }
    if (answers.some(x => x.a && x.a.correct)) confetti(2500);
  }

  function whoList(answers, isRight, label) {
    const right = answers.filter(isRight);
    return `<div class="card who"><b>${label}:</b> ${right.length ? right.map(x => `<span class="chip" style="background:${x.t.color}">${esc(x.t.name)} +${x.a.points}</span>`).join('') : '<span class="muted">ingen 😅</span>'}</div>`;
  }

  function renderScoreboard() {
    const list = ranking();
    const last = S.qi + 1 >= Q.length;
    app.innerHTML = `
      <div class="q-screen">
        <div class="q-header"><h1>Poängställning</h1></div>
        <div class="scoreboard">${list.map((t, k) => {
          const moved = climbed(t);
          return `<div class="score-row ${t.prevRank ? 'moving' : ''} ${moved > 0 ? 'climber' : ''}" style="--from:${moved}${t.prevRank ? '' : `;animation-delay:${k * 80}ms`}">
            <span class="rank">${k + 1}</span>
            <span class="dot" style="background:${t.color}"></span>
            <span class="name">${esc(t.name)}</span>
            ${moved > 0 ? `<span class="up">🎉 ▲${moved}</span>` : ''}
            ${t.lastPoints ? `<span class="gain ${t.lastPoints < 0 ? 'loss' : ''}">${signed(t.lastPoints)}</span>` : ''}
            <span class="score">${t.score}</span></div>`;
        }).join('') || '<p class="muted">Inga lag</p>'}</div>
        <div class="host-actions"><button class="btn btn-primary" id="next">${last ? (awards().length ? 'Prisutdelning 🏅' : 'Visa vinnarna 🏆') : 'Nästa fråga ▶'}</button></div>
      </div>`;
    document.getElementById('next').onclick = next;
    celebrateClimbers();
  }

  function renderAwards() {
    app.innerHTML = `
      <div class="q-screen">
        <h1 class="title">🏅 Prisutdelning 🏅</h1>
        <div class="awards">${awards().map((a, k) => `
          <div class="card award" style="--delay:${awardDelay(k)}s">
            <div class="award-icon">${a.icon}</div><h2>${esc(a.title)}</h2>
            <div class="award-winner">${a.teams.map(t => `<span class="chip" style="background:${t.color}">${esc(t.name)}${a.note ? ' ' + a.note(t) : ''}</span>`).join('')}<p>${esc(a.detail)}</p></div>
          </div>`).join('')}</div>
        <div class="host-actions"><button class="btn btn-primary" id="next">Visa vinnarna 🏆</button></div>
      </div>`;
    document.getElementById('next').onclick = next;
    confetti(9000);
  }

  function renderFinal() {
    const list = ranking();
    const podium = [1, 0, 2].map(k => list[k] ? `
      <div class="podium-col p${k + 1}">
        <div class="podium-name">${esc(list[k].name)}</div>
        <div class="podium-score">${list[k].score} p</div>
        <div class="podium-block">${['🥇', '🥈', '🥉'][k]}</div>
      </div>` : '<div class="podium-col"></div>').join('');
    app.innerHTML = `
      <div class="q-screen final">
        <h1 class="title">🎆 ${esc(QUIZ.subtitle || 'Gott nytt år!')} 🎆</h1>
        <div class="podium">${podium}</div>
        <div class="host-actions"><button class="btn btn-light" id="restart">Nytt quiz</button></div>
      </div>`;
    document.getElementById('restart').onclick = () => {
      if (confirm('Starta ett helt nytt quiz? Poängen nollställs.')) { localStorage.removeItem(SAVE_KEY); location.reload(); }
    };
    confetti(10000);
  }

  // ---------- start ----------
  function renderStart(saved) {
    app.innerHTML = `
      <div class="center-screen"><div class="card big-card">
        <h2>Det finns ett pågående quiz</h2>
        <p>Rum <b>${esc(saved.code)}</b> · ${saved.teams.length} lag · ${saved.phase === 'final' ? 'avslutat' : saved.phase === 'lobby' ? 'i lobbyn' : (questionPos(Q, saved.qi).practice ? 'testfrågan' : 'fråga ' + questionPos(Q, saved.qi).num)}</p>
        <div class="row-buttons">
          <button class="btn btn-primary" id="resume">Fortsätt där vi var</button>
          <button class="btn btn-light" id="fresh">Starta nytt quiz</button>
        </div>
      </div></div>`;
    document.getElementById('resume').onclick = () => resume(saved);
    document.getElementById('fresh').onclick = () => { localStorage.removeItem(SAVE_KEY); openPeer(newCode(), false); };
  }

  function resume(saved) {
    S.qi = saved.qi;
    S.orderShuffle = saved.orderShuffle;
    saved.teams.forEach(t => S.teams.set(t.name.toLowerCase(), { ...t, conn: null }));
    // A question that was running is restarted from scratch.
    if (saved.phase === 'question') {
      openPeer(saved.code, true, () => startQuestion(saved.qi));
    } else if (saved.phase === 'wager') {
      openPeer(saved.code, true, () => startWager(saved.qi));
    } else {
      S.phase = saved.phase;
      openPeer(saved.code, true);
    }
  }

  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && document.getElementById('next')) { e.preventDefault(); next(); }
  });

  const saved = loadSaved();
  if (saved && saved.code && saved.teams) renderStart(saved);
  else openPeer(newCode(), false);
})();
