import { Chess } from 'chess.js';
import { ThreeChessBoard } from './board3d.js';
import './style.css';

const app = document.querySelector('#app');
const state = {
  user: null, page: 'dashboard', authMode: 'login', stats: null,
  puzzles: [], activePuzzle: null, board: null, puzzleChess: null,
  selectedSquare: null, solved: false, puzzleMessage: '', filter: 'all',
  chatBusy: false, importBusy: false, geminiConfigured: false
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = value => Number(value || 0).toLocaleString('en-IN');

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function toast(message, error = false) {
  const node = document.querySelector('#toast');
  if (!node) return;
  node.textContent = message;
  node.className = `toast show${error ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 4200);
}

async function boot() {
  try {
    const health = await api('/api/health');
    state.geminiConfigured = Boolean(health.geminiConfigured);
    const { user } = await api('/api/auth/me');
    state.user = user;
    await loadHome();
  } catch {
    renderAuth();
  }
}

function renderAuth() {
  disposeBoard();
  app.innerHTML = `
    <main class="auth-shell">
      <div class="auth-brand"><div class="brand-mark">♞</div><span>GHODA<span>BKL</span> <i>.COM</i></span></div>
      <section class="auth-card">
        <div class="eyebrow">YOUR PERSONAL PERFORMANCE LAB</div>
        <h1>${state.authMode === 'login' ? 'Welcome back.' : 'Create your chess lab.'}</h1>
        <p>850 games. Your real mistakes. A training system built around your decisions.</p>
        <form id="auth-form">
          ${state.authMode === 'register' ? '<label>Display name<input name="username" minlength="2" maxlength="40" required placeholder="Your name" /></label>' : ''}
          <label>Email<input name="email" type="email" autocomplete="email" required placeholder="you@example.com" /></label>
          <label>Password<input name="password" type="password" minlength="10" autocomplete="${state.authMode === 'login' ? 'current-password' : 'new-password'}" required placeholder="At least 10 characters" /></label>
          <button class="btn primary full" type="submit">${state.authMode === 'login' ? 'Sign in' : 'Create account'} <span>↗</span></button>
        </form>
        <button class="text-link" data-action="toggle-auth">${state.authMode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button>
        <div class="auth-foot"><span>PRIVATE BY DEFAULT</span><span>STOCKFISH + GEMINI</span><span>3D TRAINING ARENA</span></div>
      </section>
    </main><div id="toast" class="toast"></div>`;
  app.querySelector('#auth-form').addEventListener('submit', onAuthSubmit);
  app.querySelector('[data-action="toggle-auth"]').addEventListener('click', () => { state.authMode = state.authMode === 'login' ? 'register' : 'login'; renderAuth(); });
}

async function onAuthSubmit(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const register = state.authMode === 'register';
  const payload = { email: form.get('email'), password: form.get('password'), ...(register ? { username: form.get('username') } : {}) };
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true; button.textContent = 'Connecting…';
  try {
    const { user } = await api(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(payload) });
    state.user = user; state.page = 'dashboard'; await loadHome();
  } catch (err) { toast(err.message, true); button.disabled = false; button.textContent = register ? 'Create account ↗' : 'Sign in ↗'; }
}

async function loadHome() {
  try {
    state.stats = await api('/api/archive/summary');
    const result = await api('/api/puzzles');
    state.puzzles = result.items || [];
    render();
  } catch (err) {
    render(); toast(err.message, true);
  }
}

function shell(content) {
  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="side-brand"><div class="brand-mark">♞</div><div><b>GHODA<span>BKL</span> <i>.COM</i></b><small>PERSONAL PERFORMANCE LAB</small></div></div>
        <div class="side-section">WORKSPACE</div>
        <nav>
          ${nav('dashboard','◫','Overview')}
          ${nav('puzzles','♟','Your mistake puzzles',state.stats?.puzzles)}
          ${nav('coach','✳','Gemini chess coach')}
          ${nav('archive','▤','Game archive',state.stats?.games)}
        </nav>
        <div class="side-spacer"></div>
        <div class="sidebar-foot"><div class="online-dot"></div><div><b>Cloud workspace</b><small>MongoDB-backed archive</small></div></div>
        <button class="logout" data-action="logout">↪ Sign out</button>
      </aside>
      <main class="main-area">
        <header class="topbar"><div><div class="eyebrow">GHODABKL.COM / ${esc(state.page.toUpperCase())}</div><strong>${esc(state.user?.username || 'Player')}</strong></div><div class="top-right"><span class="top-pill">1500 RAPID PROJECT</span><span class="avatar">${esc((state.user?.username || 'P')[0].toUpperCase())}</span></div></header>
        <section class="page-content">${content}</section>
      </main>
    </div><div id="toast" class="toast"></div>`;
}

function nav(id, icon, label, count) {
  return `<button class="nav-link ${state.page === id ? 'active' : ''}" data-page="${id}"><span>${icon}</span>${label}${count ? `<em>${fmt(count)}</em>` : ''}</button>`;
}

function render() {
  disposeBoard();
  let content = '';
  if (state.page === 'dashboard') content = dashboardPage();
  else if (state.page === 'puzzles') content = puzzlesPage();
  else if (state.page === 'puzzle') content = puzzlePage();
  else if (state.page === 'coach') content = coachPage();
  else if (state.page === 'archive') content = archivePage();
  app.innerHTML = shell(content);
  bindGlobalEvents();
  if (state.page === 'puzzle' && state.activePuzzle) mountPuzzleBoard();
}

function dashboardPage() {
  const s = state.stats || {};
  const errors = s.errorCounts || {};
  const hasGames = s.games > 0;
  return `
    <div class="page-title-row"><div><div class="eyebrow">YOUR GAME. YOUR DATA. YOUR EDGE.</div><h1>Performance <span>decoded.</span></h1><p>Every insight comes from your own archive. Every puzzle comes from a mistake you actually made.</p></div><div class="rating-target"><small>LONG-TERM TARGET</small><b>600 <i>→</i> 1500</b><span>Rapid rating · one focused hour daily</span></div></div>
    <div class="stat-grid">
      ${stat('GAMES IN CLOUD',fmt(s.games),'MongoDB archive','♟')}
      ${stat('ENGINE SCANS',fmt(s.analyses),'Completed Stockfish records','⌁')}
      ${stat('MISTAKES FOUND',fmt(s.userErrors),'Your own classified moves','!')}
      ${stat('PUZZLES SOLVED',`${fmt(s.solved)} / ${fmt(s.puzzles)}`,'Generated from your mistakes','◇')}
    </div>
    <div class="dashboard-grid">
      <section class="panel archive-panel"><div class="panel-head"><div><div class="eyebrow">CLOUD ARCHIVE</div><h2>${hasGames ? 'Your games are in the cloud.' : 'Bring your games into the cloud.'}</h2></div><span class="status-chip ${hasGames?'good':'wait'}">${hasGames?'CONNECTED':'NOT IMPORTED'}</span></div>
        <p>${hasGames ? `${fmt(s.games)} games stored in your account. Import the old Stockfish backup to create mistake-derived puzzles.` : 'Import the 850-game archive from your existing GhodaBKL.com repository. Your original PGNs are preserved.'}</p>
        <div class="actions-row"><button class="btn primary" data-action="import-legacy" ${state.importBusy?'disabled':''}>${state.importBusy?'Importing…':'Import my 850 games'} ↗</button><button class="btn secondary" data-action="select-backup">Import Stockfish backup</button><input id="backup-file" type="file" accept=".json,application/json" hidden /></div>
        <div class="microcopy">Your old engine evaluations are stored locally in the original browser. Export them once, then upload the JSON backup here.</div>
      </section>
      <section class="panel focus-panel"><div class="eyebrow">YOUR IMPROVEMENT LOOP</div><h2>One hour. One weakness. Every day.</h2><div class="focus-time"><div><b>25</b><small>MIN · REVIEW</small></div><div><b>20</b><small>MIN · PUZZLES</small></div><div><b>10</b><small>MIN · LESSON</small></div><div><b>5</b><small>MIN · RECALL</small></div></div><p>Training targets are driven by your most repeated and highest-cost mistakes.</p></section>
    </div>
    <div class="section-heading"><div><div class="eyebrow">YOUR OWN ERROR SIGNATURE</div><h2>Stockfish evidence</h2></div><span>${fmt(s.scoredMoves)} total scored plies</span></div>
    <div class="evidence-grid">
      ${errorTile('Blunders',errors.Blunder,'Major evaluation drops','red')}
      ${errorTile('Mistakes',errors.Mistake,'Significant missed chances','amber')}
      ${errorTile('Inaccuracies',errors.Inaccuracy,'Smaller concessions','gold')}
    </div>
    <div class="panel cta-panel"><div><div class="eyebrow">MISTAKES → MISSIONS</div><h2>Turn your worst moves into tomorrow’s puzzles.</h2><p>The 3D arena only uses positions from your own completed Stockfish scans.</p></div><button class="btn primary" data-page="puzzles">Open puzzle arena ↗</button></div>
  `;
}

function stat(label,value,sub,icon){return `<div class="stat-card"><div class="stat-top"><span>${label}</span><i>${icon}</i></div><strong>${value}</strong><small>${sub}</small></div>`;}
function errorTile(label,value,sub,tone){return `<div class="evidence-card ${tone}"><div><b>${label}</b><small>${sub}</small></div><strong>${fmt(value)}</strong></div>`;}

function puzzlesPage() {
  const solved = state.puzzles.filter(p=>p.solved).length;
  const rows = state.puzzles.filter(p => state.filter === 'all' || p.classification === state.filter);
  return `
    <div class="page-title-row"><div><div class="eyebrow">TACTICAL REHABILITATION</div><h1>Your mistake <span>arena.</span></h1><p>No random puzzle database. These positions are taken from your own lost opportunities.</p></div><button class="btn primary" data-action="generate-puzzles">↻ Build puzzle bank</button></div>
    <div class="puzzle-banner"><div class="puzzle-banner-icon">♞</div><div><b>${fmt(state.stats?.puzzles)} real positions identified</b><p>Built from ${fmt(state.stats?.analyses)} complete Stockfish scans. Each solution is checked for legality against its original FEN.</p></div><div class="puzzle-banner-stat"><b>${fmt(solved)}</b><small>SOLVED</small></div></div>
    <div class="filter-row"><span>FILTER YOUR MISTAKES</span>${filterChip('all','All')}${filterChip('Blunder','Blunders')}${filterChip('Mistake','Mistakes')}${filterChip('Inaccuracy','Inaccuracies')}</div>
    <div class="puzzle-list">${rows.length ? rows.map((p,i)=>`<button class="puzzle-list-row" data-puzzle="${esc(p._id)}"><span class="puzzle-index">${String(i+1).padStart(2,'0')}</span><span class="puzzle-info"><b>Game #${fmt(p.externalGameId)} · ${esc(p.opponent || 'Opponent')}</b><small>${esc(p.gameDate || 'Date unavailable')} · move ${Math.ceil(Number(p.ply||0)/2)} · ${esc(p.phase || 'Unknown phase')}</small></span><span class="severity ${p.classification.toLowerCase()}">${esc(p.classification)}</span><span class="loss-score">${fmt(p.cpl)} <small>cp</small></span><span class="puzzle-open">${p.solved?'✓':'↗'}</span></button>`).join('') : `<div class="empty-state"><div>♟</div><h3>${state.stats?.analyses ? 'No puzzles in this filter.' : 'Your mistakes are waiting for their first scan.'}</h3><p>${state.stats?.analyses ? 'Try another severity filter.' : 'Import your Stockfish backup from the old GhodaBKL.com browser. The archive itself does not contain engine evaluations, so no puzzle will be fabricated.'}</p><button class="btn secondary" data-page="dashboard">Go to archive import</button></div>`}</div>
    <p class="footnote">Positions are generated only from your moves classified as Blunder, Mistake or Inaccuracy. The expected answer is the legal Stockfish best move saved for that exact position. Alternative good moves may not be accepted in this first version.</p>
  `;
}
function filterChip(key,label){return `<button class="filter-chip ${state.filter===key?'active':''}" data-filter="${key}">${label}</button>`;}

function puzzlePage() {
  const p=state.activePuzzle;
  return `
    <div class="back-row"><button class="text-link" data-page="puzzles">← Back to your puzzle bank</button><span class="severity ${p.classification.toLowerCase()}">${esc(p.classification)}</span></div>
    <div class="page-title-row puzzle-title"><div><div class="eyebrow">YOUR GAME · GAME #${fmt(p.externalGameId)} · MOVE ${Math.ceil(Number(p.ply||0)/2)}</div><h1>Find the <span>better move.</span></h1><p>You chose a move that lost ${fmt(p.cpl)} centipawns. Find the engine-preferred move from the same position.</p></div><div class="position-meta"><small>PHASE</small><b>${esc(p.phase || 'Unknown')}</b><small>VS ${esc(p.opponent || 'Opponent')}</small></div></div>
    <div class="puzzle-layout">
      <section class="board-panel"><div class="board-topline"><span>3D TRAINING BOARD</span><span>DRAG TO ROTATE · SCROLL TO ZOOM</span></div><div id="three-board" class="three-board"></div><div class="board-foot"><span>♙ WHITE</span><span>♟ BLACK</span><span>CLICK A PIECE, THEN A DESTINATION</span></div></section>
      <aside class="puzzle-side panel"><div class="eyebrow">MISSION CONTROL</div><h2>Your move.</h2><p class="mission-copy">Choose the strongest continuation. Think about checks, captures, threats and the safety of your pieces.</p><div class="mission-divider"></div><div class="mission-stat"><span>YOUR ORIGINAL MOVE</span><b>${esc(p.playedSan || 'Hidden until review')}</b></div><div class="mission-stat"><span>ENGINE LOSS</span><b class="loss-text">${fmt(p.cpl)} cp</b></div><div class="mission-stat"><span>ATTEMPTS</span><b>${fmt(p.attempts || 0)}</b></div>
        <div id="puzzle-feedback" class="puzzle-feedback ${state.puzzleMessage ? 'visible' : ''}">${esc(state.puzzleMessage || 'Board ready. Make your move.')}</div>
        ${state.solved ? `<div class="solution-box"><div class="solution-title">✓ ENGINE MOVE FOUND</div><b>${esc(state.solutionSan || 'Correct move')}</b><p>${esc((state.solutionPv || []).join(' ') || 'The saved Stockfish line is not available.')}</p><button class="btn primary full" data-action="explain-puzzle">Explain with Gemini ✳</button></div>` : `<div class="puzzle-controls"><button class="btn secondary full" data-action="reset-puzzle">↺ Reset position</button></div>`}
      </aside>
    </div>
    <div id="gemini-explanation" class="panel explanation-panel" hidden></div>
  `;
}

function coachPage() {
  return `
    <div class="page-title-row"><div><div class="eyebrow">GEMINI PERSONAL CHESS COACH</div><h1>Ask your <span>own archive.</span></h1><p>Questions are grounded in your imported games and completed Stockfish records.</p></div><span class="status-chip ${state.geminiConfigured ? 'good' : 'wait'}">GEMINI SERVER SIDE</span></div>
    <div class="coach-layout"><section class="panel coach-chat"><div class="coach-intro"><div class="coach-orb">✳</div><div><b>GhodaBKL.com Coach</b><small>Powered by your game evidence + Gemini</small></div></div><div id="coach-answer" class="coach-answer"><h2>What should we work on?</h2><p>Ask a question about your real patterns. The coach will use saved archive evidence and avoid inventing evaluations.</p><div class="suggestion-row"><button data-question="What are my biggest recurring mistakes?">My biggest weaknesses</button><button data-question="Compare my results and error patterns as White versus Black.">White vs Black</button><button data-question="Give me a 60-minute training plan based on my recorded mistakes.">My daily training plan</button></div></div><form id="coach-form" class="coach-form"><textarea name="question" required maxlength="1200" placeholder="Ask: Why do I keep dropping pieces in the middlegame?" rows="3"></textarea><button class="btn primary" type="submit">Ask Gemini ↗</button></form><div class="microcopy">AI output can be wrong. The app sends a small set of FENs and aggregated error examples—not your full PGN archive—to Gemini. Google currently states that free-tier API content may be used to improve its products. Use the coach with that in mind.</div></section>
    <aside class="panel coach-context"><div class="eyebrow">CONTEXT AVAILABLE</div><h3>Your evidence base</h3><div class="context-line"><span>Games in cloud</span><b>${fmt(state.stats?.games)}</b></div><div class="context-line"><span>Complete Stockfish scans</span><b>${fmt(state.stats?.analyses)}</b></div><div class="context-line"><span>Your classified errors</span><b>${fmt(state.stats?.userErrors)}</b></div><div class="context-line"><span>Mistake-derived puzzles</span><b>${fmt(state.stats?.puzzles)}</b></div><p class="footnote">Gemini explains evidence; it does not run Stockfish. API requests are rate-limited on the server and the key is never sent to this browser.</p></aside></div>
  `;
}

function archivePage() {
  return `<div class="page-title-row"><div><div class="eyebrow">YOUR CLOUD RECORD</div><h1>Game <span>archive.</span></h1><p>Latest games stored in your private MongoDB account.</p></div><button class="btn secondary" data-action="export">Export backup ↓</button></div><div id="game-table" class="panel table-panel"><div class="loading-line">Loading your archive…</div></div>`;
}

function bindGlobalEvents() {
  app.querySelectorAll('[data-page]').forEach(el => el.addEventListener('click', async () => {
    state.page = el.dataset.page;
    if (state.page === 'puzzles') { const data = await api('/api/puzzles?solved=false').catch(()=>({items:[]})); state.puzzles=data.items||[]; }
    if (state.page === 'archive') await loadGamesTable();
    render();
  }));
  app.querySelectorAll('[data-action]').forEach(el => el.addEventListener('click', () => action(el.dataset.action)));
  app.querySelectorAll('[data-filter]').forEach(el => el.addEventListener('click', () => {state.filter=el.dataset.filter;render();}));
  app.querySelectorAll('[data-puzzle]').forEach(el => el.addEventListener('click', () => openPuzzle(el.dataset.puzzle)));
  app.querySelectorAll('[data-question]').forEach(el => el.addEventListener('click', () => {const input=app.querySelector('#coach-form textarea');if(input){input.value=el.dataset.question;input.focus();}}));
  const form=app.querySelector('#coach-form'); if(form) form.addEventListener('submit',sendCoachQuestion);
  const backup=app.querySelector('#backup-file'); if(backup) backup.addEventListener('change',uploadBackup);
}

async function action(type) {
  try {
    if(type==='logout'){await api('/api/auth/logout',{method:'POST'});state.user=null;state.page='dashboard';renderAuth();return;}
    if(type==='import-legacy'){
      state.importBusy=true;render();
      const result=await api('/api/archive/import-legacy',{method:'POST',body:'{}'});
      state.importBusy=false;toast(`Imported ${fmt(result.received)} legacy games into MongoDB.`);await loadHome();return;
    }
    if(type==='select-backup'){app.querySelector('#backup-file')?.click();return;}
    if(type==='generate-puzzles'){
      const btn=app.querySelector('[data-action="generate-puzzles"]');if(btn){btn.disabled=true;btn.textContent='Building…';}
      const result=await api('/api/puzzles/generate',{method:'POST',body:'{}'});
      state.page='puzzles';
      toast(result.created
        ? `${fmt(result.created)} new puzzles created from ${fmt(result.candidates)} candidates.`
        : `No new puzzles. ${fmt(result.ownClassifiedMistakes)} own classified mistakes found; ${fmt(result.candidates)} valid candidates. Check whether Stockfish analyses are imported and marked complete.`, !result.created && !result.existingPreserved);
      await loadHome();
      render();
      if (!result.created && result.ownClassifiedMistakes === 0) {
        toast('No completed Stockfish mistakes found for your games. Import the Stockfish backup first.', true);
      }
      return;
    }
    if(type==='reset-puzzle'){
      state.puzzleChess=new Chess(state.activePuzzle.fen);state.selectedSquare=null;state.puzzleMessage='Position reset. Find the best move.';render();return;
    }
    if(type==='explain-puzzle'){
      const node=app.querySelector('#gemini-explanation');node.hidden=false;node.innerHTML='<div class="eyebrow">GEMINI ANALYSIS</div><p>Explaining the position…</p>';
      const {explanation}=await api(`/api/puzzles/${state.activePuzzle._id}/explain`,{method:'POST',body:'{}'});
      node.innerHTML=`<div class="eyebrow">GEMINI ANALYSIS</div><div class="markdown-lite">${esc(explanation).replace(/\n/g,'<br>')}</div>`;return;
    }
    if(type==='export'){
      const data=await api('/api/export');downloadJson(data,'ghodabkl-cloud-backup.json');return;
    }
  } catch(err){toast(err.message,true);state.importBusy=false;if(state.page!=='puzzle')render();}
}

async function uploadBackup(event) {
  const file=event.target.files?.[0];if(!file)return;
  try {
    const backup=JSON.parse(await file.text());
    const result=await api('/api/archive/import-backup',{method:'POST',body:JSON.stringify(backup)});
    const a=result.analyses?.imported ?? 0;const g=result.games?.received ?? 0;
    toast(`Backup imported · ${fmt(g)} games · ${fmt(a)} analyses.`);
    await loadHome();
  } catch(err){toast(err.message,true);} finally {event.target.value='';}
}

async function openPuzzle(id) {
  try {
    const {puzzle}=await api(`/api/puzzles/${id}`);
    state.activePuzzle=puzzle;state.page='puzzle';state.selectedSquare=null;state.solved=Boolean(puzzle.solved);state.puzzleChess=new Chess(puzzle.fen);state.puzzleMessage=puzzle.solved?'Already solved. Review the engine explanation.':'Your move. Choose the engine-preferred continuation.';state.solutionSan=puzzle.solutionSan||'';state.solutionPv=puzzle.pv||[];
    render();
  } catch(err){toast(err.message,true);}
}

function mountPuzzleBoard() {
  const container=app.querySelector('#three-board');if(!container)return;
  state.board=new ThreeChessBoard(container,handlePuzzleSquare);
  state.board.setPosition(state.puzzleChess.fen());
}
function disposeBoard(){if(state.board){state.board.dispose();state.board=null;}}

async function handlePuzzleSquare(square) {
  if(state.solved||!state.puzzleChess)return;
  const turn=state.puzzleChess.turn();
  if(state.selectedSquare){
    const options=state.puzzleChess.moves({verbose:true}).filter(m=>m.from===state.selectedSquare&&m.to===square);
    if(options.length){
      const chosen=options.find(m=>m.promotion==='q')||options[0];
      const uci=chosen.from+chosen.to+(chosen.promotion||'');
      try {
        const result=await api(`/api/puzzles/${state.activePuzzle._id}/attempt`,{method:'POST',body:JSON.stringify({uci})});
        if(result.correct){
          state.puzzleChess.move({from:chosen.from,to:chosen.to,promotion:chosen.promotion||'q'});
          state.solved=true;state.solutionSan=result.solutionSan;state.solutionPv=result.pv||[];state.puzzleMessage=`Correct: ${result.solutionSan}. You found the engine move.`;
          state.activePuzzle.attempts=result.attempts;state.board.setPosition(state.puzzleChess.fen());
          const feedback=app.querySelector('#puzzle-feedback');if(feedback){feedback.textContent=state.puzzleMessage;feedback.classList.add('success');}
          const side=app.querySelector('.puzzle-side');if(side){side.querySelector('.puzzle-controls')?.remove();side.insertAdjacentHTML('beforeend',`<div class="solution-box"><div class="solution-title">✓ ENGINE MOVE FOUND</div><b>${esc(result.solutionSan)}</b><p>${esc((result.pv||[]).join(' ')||'Saved engine line unavailable.')}</p><button class="btn primary full" data-action="explain-puzzle">Explain with Gemini ✳</button></div>`);side.querySelector('[data-action="explain-puzzle"]')?.addEventListener('click',()=>action('explain-puzzle'));}
        } else {
          state.puzzleMessage=result.legal?'Not the saved Stockfish best move. Try another candidate.':'That move is not legal.';
          state.selectedSquare=null;state.board.setPosition(state.puzzleChess.fen());
          const feedback=app.querySelector('#puzzle-feedback');if(feedback)feedback.textContent=state.puzzleMessage;
        }
      } catch(err){toast(err.message,true);}
      state.selectedSquare=null;return;
    }
  }
  const piece=state.puzzleChess.get(square);
  if(piece&&piece.color===turn){
    state.selectedSquare=square;
    const targets=state.puzzleChess.moves({verbose:true}).filter(m=>m.from===square).map(m=>m.to);
    state.board.setPosition(state.puzzleChess.fen(),square,targets);
  } else {
    state.selectedSquare=null;state.board.setPosition(state.puzzleChess.fen());
  }
}

async function sendCoachQuestion(event) {
  event.preventDefault();
  const form=event.currentTarget;const question=new FormData(form).get('question')?.trim();if(!question)return;
  const answer=app.querySelector('#coach-answer');
  answer.innerHTML=`<div class="user-question">${esc(question)}</div><div class="coach-loading"><span></span><span></span><span></span> GhodaBKL.com is reviewing your evidence…</div>`;
  form.querySelector('button').disabled=true;
  try {
    const result=await api('/api/ai/coach',{method:'POST',body:JSON.stringify({question})});
    answer.innerHTML=`<div class="user-question">${esc(question)}</div><div class="coach-response"><div class="eyebrow">GHODABKL.COM COACH</div><div class="markdown-lite">${esc(result.answer).replace(/\n/g,'<br>')}</div></div>`;
    form.reset();
  } catch(err){answer.innerHTML=`<div class="notice-error">${esc(err.message)}</div>`;}
  finally {form.querySelector('button').disabled=false;}
}

async function loadGamesTable() {
  const host=app.querySelector('#game-table');if(!host)return;
  try {
    const data=await api('/api/archive/games?limit=50');
    host.innerHTML=`<div class="table-top"><b>${fmt(data.total)} games stored</b><span>Showing latest ${data.items.length}</span></div><div class="table-scroll"><table><thead><tr><th>DATE</th><th>OPPONENT</th><th>COLOUR</th><th>RATING</th><th>RESULT</th><th>MOVES</th></tr></thead><tbody>${data.items.map(g=>`<tr><td>${esc(g.date||'—')}</td><td>${esc(g.opponent||'Opponent')}</td><td>${esc(g.playerColor)}</td><td>${fmt(g.playerRating||0)}</td><td><span class="result ${esc(g.outcome)}">${esc(g.outcome)}</span></td><td>${Math.ceil(Number(g.plies||0)/2)}</td></tr>`).join('')}</tbody></table></div>`;
  } catch(err){host.innerHTML=`<div class="notice-error">${esc(err.message)}</div>`;}
}

function downloadJson(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}

boot();
