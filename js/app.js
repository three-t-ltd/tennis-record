// ============================================================
//  app.js ― UIコントローラ / ルーター / 各画面
// ============================================================
import * as store from './store.js';
import { PRESETS, clonePreset, computeState, scoreString, partialScoreString } from './scoring.js';
import { computeSummary } from './stats.js';

// ---- DOM ヘルパー ------------------------------------------
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
}
const $app = () => document.getElementById('app');
const $header = () => document.getElementById('user-area');

// ---- フォーマッタ ------------------------------------------
const pct = x => x == null ? '—' : Math.round(x * 100) + '%';
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${y}.${m}.${d}`;
}
const esc = s => (s ?? '').toString();

// アバター用イニシャル
function initials(name) {
  return (name || '?').trim().slice(0, 2);
}

// 写真があれば写真、無ければイニシャルのアバターを返す
function avatarNode(photo, color, name, cls = '') {
  const el = h('div', { class: 'player-avatar ' + cls, style: photo ? 'background:#e6ebe4' : `background:${color || '#16a34a'}` });
  if (photo) el.append(h('img', { class: 'avatar-img', src: photo, alt: '' }));
  else el.textContent = initials(name);
  return el;
}

// 写真ピッカー（タップで撮影/選択→縮小して state.photo に保存）
function avatarPicker(state, cls = '', onChange) {
  const input = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
  const btn = h('button', { class: 'avatar-picker ' + cls, type: 'button', title: '写真を設定' });
  const draw = () => { btn.innerHTML = ''; btn.append(avatarNode(state.photo, state.color, state.name, cls), h('span', { class: 'cam-badge' }, '📷')); };
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    if (input.files[0]) {
      try { state.photo = await compressImage(input.files[0], 400, 0.78); draw(); if (onChange) onChange(state.photo); }
      catch { /* ignore */ }
    }
    input.value = '';
  });
  draw();
  const wrap = h('div', { class: 'avatar-picker-wrap' }, btn, input);
  wrap.redraw = draw;
  return wrap;
}

// ============================================================
//  ブート
// ============================================================
let booted = false;
let lastAuthKey = null;
const authKey = () => { const s = store.getSnapshot(); return `${s.mode}|${s.ready}|${!!s.user}`; };
store.onChange((snap) => {
  renderHeader();
  // ログイン/ログアウトなど認証状態が変わったら自動で画面を切り替える
  const key = authKey();
  if (booted && key !== lastAuthKey) { lastAuthKey = key; route(); }
});
init();

async function init() {
  await store.init();
  booted = true;
  lastAuthKey = authKey();
  renderHeader();
  route();
}
window.addEventListener('hashchange', route);

// ---- ヘッダーの認証エリア ----------------------------------
function renderHeader() {
  const area = $header();
  if (!area) return;
  area.innerHTML = '';
  const snap = store.getSnapshot();

  if (snap.mode === 'local') {
    area.append(h('span', { class: 'mode-chip', title: 'この端末に保存されています' }, '📴 ローカル保存'));
    return;
  }
  if (!snap.ready) { area.append(h('span', { class: 'mode-chip' }, '…')); return; }

  if (snap.user) {
    const av = snap.user.photo
      ? h('img', { class: 'avatar', src: snap.user.photo, alt: '' })
      : h('div', { class: 'avatar avatar-fallback' }, initials(snap.user.name));
    const menu = h('button', { class: 'user-btn', onclick: () => toggleUserMenu(snap.user) }, av);
    area.append(menu);
  } else {
    area.append(h('button', { class: 'btn btn-google', onclick: () => store.signIn().catch(err => alert('ログインに失敗しました: ' + err.message)) },
      googleIcon(), 'Googleでログイン'));
  }
}

function toggleUserMenu(user) {
  const existing = document.querySelector('.user-menu');
  if (existing) { existing.remove(); return; }
  const menu = h('div', { class: 'user-menu' },
    h('div', { class: 'user-menu-name' }, user.name || 'ユーザー'),
    h('div', { class: 'user-menu-email' }, user.email || ''),
    h('button', { class: 'btn btn-ghost', onclick: async () => { menu.remove(); await store.signOut(); location.hash = '#/'; } }, 'ログアウト'),
  );
  document.body.append(menu);
  setTimeout(() => document.addEventListener('click', function off(e) {
    if (!menu.contains(e.target) && !e.target.closest('.user-btn')) { menu.remove(); document.removeEventListener('click', off); }
  }), 0);
}

// ============================================================
//  ルーター
// ============================================================
function route() {
  const hash = location.hash || '#/';
  const parts = hash.slice(2).split('/'); // "#/live/xxx" -> ["live","xxx"]
  const view = parts[0] || '';

  // クラウド設定なのに未ログイン → ログイン促し（新規/ライブ以外は閲覧させない）
  if (store.needsLogin()) {
    // 認証状態の確認中はローディング（再訪ユーザーのログイン画面チラ見えを防ぐ）
    if (!store.getSnapshot().ready) { renderAuthLoading(); return; }
    renderLoginGate();
    return;
  }

  if (view === '' || view === 'home') return renderHome();
  if (view === 'players') return renderPlayers();
  if (view === 'new') return renderNewMatch();
  if (view === 'live') return renderLive(parts[1]);
  if (view === 'match') return renderMatchDetail(parts[1]);
  if (view === 'player') return renderPlayerDetail(parts[1]);
  renderHome();
}
const go = hash => { location.hash = hash; };

// ============================================================
//  ログインゲート（クラウドモード・未ログイン時）
// ============================================================
function renderAuthLoading() {
  const c = $app(); c.innerHTML = '';
  c.append(h('div', { class: 'auth-loading' }, h('div', { class: 'spinner big' }), h('p', { class: 'muted' }, '読み込み中…')));
}

function renderLoginGate() {
  const c = $app(); c.innerHTML = '';
  c.append(
    h('section', { class: 'hero' },
      h('div', { class: 'hero-badge' }, '🎾 TENNIS RECORD'),
      h('h1', { class: 'hero-title' }, 'ラケットを握ったら、\n記録を残そう。'),
      h('p', { class: 'hero-sub' }, '公式戦のスコアを1ポイントずつ刻んで、成長をデータで見える化。'),
      h('button', { class: 'btn btn-google btn-lg', onclick: () => store.signIn().catch(err => alert('ログイン失敗: ' + err.message)) },
        googleIcon(), 'Googleではじめる'),
      h('p', { class: 'hint' }, 'アカウントは無料。データはあなたのGoogleアカウントに安全に保存されます。'),
    )
  );
}

// ============================================================
//  ホーム / ダッシュボード
// ============================================================
async function renderHome() {
  const c = $app(); c.innerHTML = '';
  c.append(loadingCard());

  const [players, matches] = await Promise.all([store.getPlayers(), store.getMatches()]);
  c.innerHTML = '';

  // ヒーロー
  c.append(h('div', { class: 'page-head' },
    h('div', {}, h('h1', { class: 'page-title' }, 'ダッシュボード'),
      h('p', { class: 'page-sub' }, '選手を選んで試合を記録')),
    h('button', { class: 'btn btn-primary', onclick: () => go('#/new') }, '＋ 新しい試合'),
  ));

  // ログイン前にローカル保存された記録があれば、クラウドへ取り込みを案内
  if (store.isCloud()) {
    const lb = store.localBackup();
    const nm = (lb.matches || []).length, np = (lb.players || []).length;
    if (nm > 0 || np > 0) {
      c.append(h('div', { class: 'import-banner' },
        h('div', { class: 'ib-text' }, `📥 この端末にログイン前の記録が見つかりました（試合${nm}件・選手${np}人）。クラウドに取り込めます。`),
        h('div', { class: 'ib-actions' },
          h('button', { class: 'btn btn-primary sm', onclick: () => importLocal(lb) }, '取り込む'),
          h('button', { class: 'btn btn-ghost sm', onclick: () => { store.clearLocalBackup(); renderHome(); } }, 'あとで'),
        ),
      ));
    }
  }

  // 選手カード
  if (players.length === 0) {
    c.append(emptyState('👦', '選手を登録しましょう',
      'まずはお子さんの選手プロフィールを作成します。',
      h('button', { class: 'btn btn-primary', onclick: () => go('#/players') }, '選手を登録')));
  } else {
    const grid = h('div', { class: 'player-grid' });
    for (const p of players) {
      // 勝敗が決した試合のみで戦績を集計（記録中断=勝敗なしは除外）
      const pm = matches.filter(m => m.playerId === p.id && m.status === 'done' && m.result?.winner != null);
      const w = pm.filter(m => m.result?.winner === 0).length;
      const l = pm.length - w;
      const rate = pm.length ? Math.round(w / pm.length * 100) : 0;
      grid.append(h('button', { class: 'player-card', style: `--accent:${p.color || '#16a34a'}`, onclick: () => go('#/player/' + p.id) },
        avatarNode(p.photo, p.color, p.name),
        h('div', { class: 'player-info' },
          h('div', { class: 'player-name' }, p.name),
          h('div', { class: 'player-record' }, `${w}勝 ${l}敗`, pm.length ? h('span', { class: 'winrate' }, ` ・ 勝率${rate}%`) : ''),
        ),
        h('div', { class: 'player-arrow' }, '›'),
      ));
    }
    c.append(h('h2', { class: 'section-title' }, '選手'), grid);
    c.append(h('div', { class: 'link-row' }, h('a', { class: 'text-link', onclick: () => go('#/players') }, '選手を管理 →')));
  }

  // 最近の試合
  c.append(h('h2', { class: 'section-title' }, '最近の試合'));
  const recent = matches.slice(0, 8);
  if (recent.length === 0) {
    c.append(h('p', { class: 'muted' }, 'まだ試合の記録がありません。'));
  } else {
    const list = h('div', { class: 'match-list' });
    for (const m of recent) list.append(matchRow(m, players));
    c.append(list);
  }
}

function matchRow(m, players) {
  const p = players.find(x => x.id === m.playerId);
  const isDone = m.status === 'done';
  const won = m.result?.winner === 0;
  const score = m.result ? m.result.score : '';
  let badge;
  if (!isDone) badge = h('span', { class: 'badge badge-live' }, '● 進行中');
  else if (m.result?.outcome === 'abandoned') badge = h('span', { class: 'badge badge-abandon' }, '中断');
  else badge = h('span', { class: 'badge ' + (won ? 'badge-win' : 'badge-loss') }, won ? 'WIN' : 'LOSE');
  return h('button', { class: 'match-row', onclick: () => go(isDone ? '#/match/' + m.id : '#/live/' + m.id) },
    h('div', { class: 'mr-date' }, fmtDate(m.date)),
    h('div', { class: 'mr-main' },
      h('div', { class: 'mr-vs' }, (p ? p.name : '選手'), ' ', h('span', { class: 'vs' }, 'vs'), ' ', esc(m.opponentName) || '相手'),
      h('div', { class: 'mr-meta' }, [m.tournament, m.round].filter(Boolean).join(' ・ ') || (PRESETS[m.config?.id]?.label ?? '')),
    ),
    h('div', { class: 'mr-score' }, score),
    badge,
  );
}

async function importLocal(lb) {
  for (const p of (lb.players || [])) await store.savePlayer(p);
  for (const m of (lb.matches || [])) await store.saveMatch(m);
  store.clearLocalBackup();
  toast('記録を取り込みました');
  renderHome();
}

// ============================================================
//  選手の記録ページ（タップした選手の試合一覧）
// ============================================================
async function renderPlayerDetail(id) {
  const c = $app(); c.innerHTML = '';
  c.append(loadingCard());
  const [players, matches] = await Promise.all([store.getPlayers(), store.getMatches()]);
  c.innerHTML = '';

  const p = players.find(x => x.id === id);
  c.append(backBar('ダッシュボード', '#/'));
  if (!p) {
    c.append(emptyState('❓', '選手が見つかりません', '', h('button', { class: 'btn', onclick: () => go('#/') }, 'ホームへ')));
    return;
  }

  const mine = matches.filter(m => m.playerId === id);
  const done = mine.filter(m => m.status === 'done' && m.result?.winner != null);
  const w = done.filter(m => m.result.winner === 0).length;
  const l = done.length - w;
  const rate = done.length ? Math.round(w / done.length * 100) : 0;

  c.append(h('div', { class: 'player-hero', style: `--accent:${p.color || '#16a34a'}` },
    avatarNode(p.photo, p.color, p.name, 'lg'),
    h('div', { class: 'ph-info' },
      h('div', { class: 'ph-name' }, p.name),
      h('div', { class: 'ph-record' }, `${w}勝 ${l}敗`, done.length ? h('span', { class: 'winrate' }, ` ・ 勝率${rate}%`) : ''),
    ),
  ));
  c.append(h('button', { class: 'btn btn-primary full', onclick: () => go('#/new?player=' + id) }, '＋ この選手で新しい試合'));

  c.append(h('h2', { class: 'section-title' }, `試合の記録（${mine.length}）`));
  if (mine.length === 0) {
    c.append(h('p', { class: 'muted' }, 'まだ記録がありません。上のボタンから試合を始めましょう。'));
  } else {
    const list = h('div', { class: 'match-list' });
    for (const m of mine) list.append(matchRow(m, players));
    c.append(list);
  }
}

// ============================================================
//  選手管理
// ============================================================
const COLORS = ['#16a34a', '#2563eb', '#db2777', '#ea580c', '#7c3aed', '#0891b2'];
async function renderPlayers() {
  const c = $app(); c.innerHTML = '';
  c.append(backBar('ダッシュボード', '#/'));
  c.append(h('h1', { class: 'page-title' }, '選手の管理'));

  const players = await store.getPlayers();
  const list = h('div', { class: 'match-list' });
  for (const p of players) {
    const pstate = { photo: p.photo, color: p.color, name: p.name };
    const picker = avatarPicker(pstate, 'sm', async (photo) => {
      await store.savePlayer({ ...p, photo }); toast('写真を更新しました');
    });
    list.append(h('div', { class: 'player-edit-row' },
      picker,
      h('button', { class: 'per-main', onclick: () => go('#/player/' + p.id) },
        h('div', { class: 'grow' }, h('div', { class: 'player-name' }, p.name), h('div', { class: 'per-sub' }, '記録を見る ›')),
      ),
      h('button', { class: 'icon-btn', title: '削除', onclick: async () => {
        if (confirm(`「${p.name}」を削除しますか？（試合記録は残ります）`)) { await store.deletePlayer(p.id); renderPlayers(); }
      } }, '🗑'),
    ));
  }
  if (players.length) c.append(list);

  // 追加フォーム
  let selColor = COLORS[players.length % COLORS.length];
  const pstate = { photo: null, color: selColor, name: '' };
  const picker = avatarPicker(pstate, 'lg');
  const nameInput = h('input', { class: 'input', type: 'text', placeholder: '選手名（例：太郎）', maxlength: '20' });
  nameInput.addEventListener('input', () => { pstate.name = nameInput.value; picker.redraw(); });
  const swatches = h('div', { class: 'swatches' },
    ...COLORS.map(col => {
      const b = h('button', { class: 'swatch' + (col === selColor ? ' on' : ''), style: `background:${col}`, onclick: () => {
        selColor = col; pstate.color = col; picker.redraw(); swatches.querySelectorAll('.swatch').forEach(s => s.classList.remove('on')); b.classList.add('on');
      } });
      return b;
    }));
  c.append(h('div', { class: 'card form-card' },
    h('h3', {}, '選手を追加'),
    h('div', { class: 'avatar-center' }, picker, h('div', { class: 'avatar-hint' }, 'タップで写真を設定')),
    h('label', { class: 'label' }, '名前'),
    nameInput,
    h('label', { class: 'label' }, 'カラー'),
    swatches,
    h('button', { class: 'btn btn-primary full', onclick: async () => {
      const name = nameInput.value.trim();
      if (!name) { nameInput.focus(); return; }
      await store.savePlayer({ name, color: selColor, photo: pstate.photo });
      renderPlayers();
    } }, '追加する'),
  ));
}

// ============================================================
//  新規試合セットアップ
// ============================================================
async function renderNewMatch() {
  const c = $app(); c.innerHTML = '';
  c.append(backBar('ダッシュボード', '#/'));
  c.append(h('h1', { class: 'page-title' }, '新しい試合'));

  const players = await store.getPlayers();
  if (players.length === 0) {
    c.append(emptyState('👦', '先に選手を登録', '試合を記録するには選手プロフィールが必要です。',
      h('button', { class: 'btn btn-primary', onclick: () => go('#/players') }, '選手を登録')));
    return;
  }

  // URLパラメータからの選手プリセット
  const qp = new URLSearchParams((location.hash.split('?')[1]) || '');
  let playerId = qp.get('player') || players[0].id;

  const form = {
    playerId,
    opponentName: '',
    date: todayStr(),
    tournament: '',
    round: '',
    surface: 'ハード',
    presetId: '6game',
    noAd: false,
    finalMTB: false,
    firstServer: 0,
  };

  // 選手選択
  const playerSel = h('div', { class: 'chip-row' },
    ...players.map(p => {
      const b = h('button', { class: 'chip' + (p.id === form.playerId ? ' on' : ''), style: `--accent:${p.color}`, onclick: () => {
        form.playerId = p.id; playerSel.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); b.classList.add('on');
      } }, p.name);
      return b;
    }));

  // 形式選択
  const presetSel = h('div', { class: 'chip-row wrap' },
    ...Object.values(PRESETS).map(pr => {
      const b = h('button', { class: 'chip' + (pr.id === form.presetId ? ' on' : ''), onclick: () => {
        form.presetId = pr.id; presetSel.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); b.classList.add('on');
      } }, pr.label);
      return b;
    }));

  const opp = h('input', { class: 'input', type: 'text', placeholder: '相手の名前', value: form.opponentName });
  const oppState = { photo: null, color: '#64748b', name: '' };
  const oppPicker = avatarPicker(oppState, 'sm', null);
  opp.addEventListener('input', () => { oppState.name = opp.value; oppPicker.redraw(); });
  const dateI = h('input', { class: 'input', type: 'date', value: form.date });
  const tour = h('input', { class: 'input', type: 'text', placeholder: '大会名（例：◯◯ジュニア選手権）' });
  const round = h('input', { class: 'input', type: 'text', placeholder: 'ラウンド（例：2回戦）' });
  const surfaceSel = seg(['ハード', 'クレー', 'オムニ', '室内'], form.surface, v => form.surface = v);

  const noAdChk = toggle('ノーアド（デュースなし）', form.noAd, v => form.noAd = v);
  const mtbChk = toggle('ファイナルは10ポイントマッチTB', form.finalMTB, v => form.finalMTB = v);
  const serverSel = seg(['自分から', '相手から'], '自分から', v => form.firstServer = v === '自分から' ? 0 : 1);

  c.append(h('div', { class: 'card form-card' },
    field('選手', playerSel),
    field('試合形式', presetSel),
    field('相手', h('div', { class: 'opp-row' }, oppPicker, h('div', { class: 'grow' }, opp))),
    field('日付', dateI),
    field('大会名', tour),
    field('ラウンド', round),
    field('サーフェス', surfaceSel),
    h('div', { class: 'divider' }),
    field('オプション', h('div', {}, noAdChk, mtbChk)),
    field('最初のサーブ', serverSel),
    h('button', { class: 'btn btn-primary btn-lg full', onclick: async () => {
      const cfg = clonePreset(form.presetId);
      cfg.noAd = form.noAd;
      cfg.matchTiebreakFinalSet = { enabled: form.finalMTB, to: 10 };
      const player = players.find(p => p.id === form.playerId);
      const match = {
        playerId: form.playerId,
        playerName: player.name,
        playerColor: player.color,
        playerPhoto: player.photo || null,
        opponentName: opp.value.trim() || '相手',
        opponentPhoto: oppState.photo || null,
        date: dateI.value || todayStr(),
        tournament: tour.value.trim(),
        round: round.value.trim(),
        surface: form.surface,
        config: cfg,
        firstServer: form.firstServer,
        points: [],
        status: 'in_progress',
        createdAt: Date.now(),
      };
      const saved = await store.saveMatch(match);
      go('#/live/' + saved.id);
    } }, '🎾 試合をはじめる'),
  ));
}

// ============================================================
//  ライブ・スコアリング（主役画面）
// ============================================================
let live = null;       // {match, detailMode, serveNo, saveTimer}
async function renderLive(id) {
  const c = $app(); c.innerHTML = '';
  const match = await store.getMatch(id);
  if (!match) { c.append(emptyState('❓', '試合が見つかりません', '', h('button', { class: 'btn', onclick: () => go('#/') }, 'ホームへ'))); return; }
  if (match.status === 'done') { go('#/match/' + id); return; }

  live = { match, detailMode: false, serveNo: null, netBy: null };
  drawLive();
}

function drawLive() {
  const c = $app(); c.innerHTML = '';
  const { match } = live;
  const st = computeState(match.config, match.firstServer, match.points);

  if (st.finished) return drawFinishPrompt(st);

  const names = [match.playerName, match.opponentName];
  c.append(h('div', { class: 'live-top' },
    h('button', { class: 'icon-btn', onclick: () => go('#/'), title: '中断して戻る（保存済み）' }, '‹'),
    h('div', { class: 'live-title' }, esc(match.tournament) || PRESETS[match.config.id]?.label || '試合'),
    h('button', { class: 'icon-btn', onclick: undoPoint, title: '1つ戻す', disabled: match.points.length === 0 }, '↶'),
    h('button', { class: 'icon-btn', onclick: openLiveMenu, title: '棄権 / 記録中止' }, '⋯'),
  ));

  // スコアボード
  c.append(scoreboard(st, names, match));

  // 詳細モードトグル
  c.append(h('div', { class: 'detail-toggle-row' },
    toggle('⚡ 詳細を記録（サーブ・決まり方）', live.detailMode, v => { live.detailMode = v; live.serveNo = null; drawLive(); }),
  ));

  // 得点入力
  if (!live.detailMode) {
    c.append(h('div', { class: 'point-btns' },
      h('button', { class: 'point-btn me', onclick: () => addPoint(0) },
        h('span', { class: 'pb-label' }, names[0]), h('span', { class: 'pb-plus' }, '+1 POINT')),
      h('button', { class: 'point-btn opp', onclick: () => addPoint(1) },
        h('span', { class: 'pb-label' }, names[1]), h('span', { class: 'pb-plus' }, '+1 POINT')),
    ));
  } else {
    c.append(detailPad(st, names));
  }

  c.append(h('p', { class: 'live-hint' }, '得点した側をタップ。自動でゲーム・セット・タイブレークを計算します。'));
}

function scoreboard(st, names, match) {
  const server = st.current.server;
  const sets = st.displaySets;

  function row(idx) {
    const cells = [];
    cells.push(h('div', { class: 'sb-name' + (server === idx ? ' serving' : '') },
      server === idx ? h('span', { class: 'serve-dot' }, '●') : '',
      h('span', {}, esc(names[idx]))));
    // 完了/進行セットのゲーム数
    sets.forEach(s => {
      const val = idx === 0 ? s.a : s.b;
      const isTB = s.tb || s.mtb;
      cells.push(h('div', { class: 'sb-set' + (s.live ? ' live' : '') + (isTB ? ' has-tb' : '') },
        String(val),
        (s.tb) ? h('sup', { class: 'tb-sup' }, String(idx === 0 ? s.tb[0] : s.tb[1])) : '',
      ));
    });
    // 現在のポイント
    const pd = st.current.pointsDisplay[idx];
    cells.push(h('div', { class: 'sb-point' + (server === idx ? ' serving' : '') }, pd));
    return h('div', { class: 'sb-row' }, ...cells);
  }

  const header = h('div', { class: 'sb-row sb-head' },
    h('div', { class: 'sb-name' }, ''),
    ...sets.map((s, i) => h('div', { class: 'sb-set' }, s.mtb ? 'MTB' : ('S' + (i + 1)))),
    h('div', { class: 'sb-point' }, st.current.inTB ? 'TB' : 'PT'),
  );

  const banner = st.current.inTB
    ? h('div', { class: 'sb-banner' }, st.current.isMatchTB ? '🏁 マッチタイブレーク' : 'タイブレーク')
    : '';

  return h('div', { class: 'scoreboard' }, banner, header, row(0), row(1));
}

function detailPad(st, names) {
  const server = st.current.server;
  const serverName = server != null ? names[server] : '';
  // サーブ選択
  const serveSeg = h('div', { class: 'serve-seg' },
    h('span', { class: 'seg-label' }, `サーブ（${serverName}）:`),
    ...[['1st', 1], ['2nd', 2]].map(([lbl, n]) => {
      const b = h('button', { class: 'chip sm' + (live.serveNo === n ? ' on' : ''), onclick: () => {
        live.serveNo = live.serveNo === n ? null : n;
        serveSeg.querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
        if (live.serveNo === n) b.classList.add('on');
      } }, lbl);
      return b;
    }),
  );

  // ネットプレー選択（このポイントでネットに出た側）
  const netSeg = h('div', { class: 'serve-seg' },
    h('span', { class: 'seg-label' }, 'ネットプレー:'),
    ...[[names[0], 0], [names[1], 1]].map(([lbl, n]) => {
      const b = h('button', { class: 'chip sm' + (live.netBy === n ? ' on' : ''), onclick: () => {
        live.netBy = live.netBy === n ? null : n;
        netSeg.querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
        if (live.netBy === n) b.classList.add('on');
      } }, lbl);
      return b;
    }),
  );

  // アウトカム・ボタン群（得点者視点）
  function outBtns(winner) {
    const isServer = server === winner;
    const opts = [];
    if (isServer) opts.push(['エース', 'ace']);
    opts.push(['ウィナー', 'winner']);
    opts.push(['相手のミス', 'unforced']);
    if (server === (1 - winner)) opts.push(['相手のダブルフォルト', 'double_fault']);
    opts.push(['ラリー', 'in_play']);
    return h('div', { class: 'out-col ' + (winner === 0 ? 'me' : 'opp') },
      h('div', { class: 'out-head' }, esc(names[winner]), ' の得点'),
      h('div', { class: 'out-btns' }, ...opts.map(([lbl, o]) =>
        h('button', { class: 'out-btn', onclick: () => addPoint(winner, o) }, lbl))),
    );
  }

  return h('div', { class: 'detail-pad' }, serveSeg, netSeg, h('div', { class: 'out-grid' }, outBtns(0), outBtns(1)));
}

function addPoint(winner, outcome) {
  const p = { w: winner };
  if (outcome) p.o = outcome;
  if (live.serveNo) p.s = live.serveNo;
  else if (outcome === 'double_fault') p.s = 2;
  else if (outcome === 'ace') p.s = 1;
  if (live.netBy === 0 || live.netBy === 1) p.net = live.netBy;
  live.match.points.push(p);
  live.serveNo = null;
  live.netBy = null;
  scheduleSave();
  drawLive();
}
function undoPoint() {
  if (!live.match.points.length) return;
  live.match.points.pop();
  scheduleSave();
  drawLive();
}
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  const m = live.match;
  saveTimer = setTimeout(() => { store.saveMatch(m); }, 600);
}

function drawFinishPrompt(st) {
  const c = $app(); c.innerHTML = '';
  const { match } = live;
  const won = st.winner === 0;
  c.append(h('div', { class: 'finish-screen' },
    h('div', { class: 'finish-emoji' }, won ? '🏆' : '🎾'),
    h('h1', { class: 'finish-title' }, won ? 'ゲーム・セット・マッチ！' : '試合終了'),
    h('div', { class: 'finish-score' }, scoreString(st)),
    h('p', { class: 'finish-sub' }, won ? `${match.playerName} の勝利！` : `${match.opponentName} の勝ち`),
    h('div', { class: 'finish-btns' },
      h('button', { class: 'btn btn-ghost', onclick: undoPoint }, '↶ 訂正する'),
      h('button', { class: 'btn btn-primary btn-lg', onclick: () => finalizeMatch(st) }, '記録を保存 →'),
    ),
  ));
}

async function finalizeMatch(st) {
  const { match } = live;
  const summary = computeSummary(match.config, match.firstServer, match.points);
  match.status = 'done';
  match.result = {
    outcome: 'completed',
    winner: st.winner,
    score: scoreString(st),
    sets: st.completedSets,
    pointsWon: summary.total.points,
    setsWon: summary.total.setsWon,
  };
  match.finishedAt = Date.now();
  await store.saveMatch(match);
  go('#/match/' + match.id);
}

// ---- 棄権 / 記録中止 メニュー ----
function openLiveMenu() {
  openSheet('試合を終了 / 中止', [
    { label: '⛑ 棄権で試合終了', sub: 'どちらかが途中で棄権したとき', onClick: openRetireMenu },
    { label: '⏹ 記録を中止する', sub: 'スコアが分からなくなった等', onClick: openAbandonMenu },
  ]);
}
function openRetireMenu() {
  const names = [live.match.playerName, live.match.opponentName];
  openSheet('どちらが棄権しましたか？', [
    { label: `${names[0]} が棄権`, sub: `${names[1]} の勝ち`, cls: 'danger', onClick: () => finalizeRetired(0) },
    { label: `${names[1]} が棄権`, sub: `${names[0]} の勝ち`, cls: 'primary', onClick: () => finalizeRetired(1) },
  ]);
}
function openAbandonMenu() {
  openSheet('記録を中止します', [
    { label: '途中経過を保存して終了', sub: '勝敗なしの記録として残す', cls: 'primary', onClick: finalizeAbandoned },
    { label: '破棄する（保存しない）', sub: 'この試合の記録を削除', cls: 'danger', onClick: confirmDiscard },
  ]);
}
function confirmDiscard() {
  if (confirm('この試合の記録を削除します。よろしいですか？')) discardMatch();
}

async function finalizeRetired(retiredBy) {
  const { match } = live;
  const st = computeState(match.config, match.firstServer, match.points);
  const summary = computeSummary(match.config, match.firstServer, match.points);
  match.status = 'done';
  match.result = {
    outcome: 'retired',
    retiredBy,
    winner: 1 - retiredBy,
    score: (partialScoreString(st) || '0-0') + ' RET',
    sets: st.completedSets,
    pointsWon: summary.total.points,
    setsWon: summary.total.setsWon,
  };
  match.finishedAt = Date.now();
  await store.saveMatch(match);
  go('#/match/' + match.id);
}
async function finalizeAbandoned() {
  const { match } = live;
  const st = computeState(match.config, match.firstServer, match.points);
  const summary = computeSummary(match.config, match.firstServer, match.points);
  match.status = 'done';
  match.result = {
    outcome: 'abandoned',
    winner: null,
    score: partialScoreString(st) || '0-0',
    sets: st.completedSets,
    pointsWon: summary.total.points,
    setsWon: summary.total.setsWon,
  };
  match.finishedAt = Date.now();
  await store.saveMatch(match);
  go('#/match/' + match.id);
}
async function discardMatch() {
  await store.deleteMatch(live.match.id);
  go('#/');
}

// 汎用アクションシート（モーダル）
function openSheet(title, options) {
  document.querySelector('.sheet-backdrop')?.remove();
  const backdrop = h('div', { class: 'sheet-backdrop' });
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  const sheet = h('div', { class: 'sheet' },
    h('div', { class: 'sheet-title' }, title),
    ...options.map(o => h('button', { class: 'sheet-btn ' + (o.cls || ''), onclick: () => { close(); o.onClick && o.onClick(); } },
      h('span', { class: 'sheet-btn-label' }, o.label),
      o.sub ? h('span', { class: 'sheet-btn-sub' }, o.sub) : '')),
    h('button', { class: 'sheet-btn cancel', onclick: close }, 'キャンセル'),
  );
  backdrop.append(sheet);
  document.body.append(backdrop);
}

// ============================================================
//  試合詳細 / サマリー（参考アプリ準拠のページ送り）
// ============================================================
let detail = null;   // { match, summary, pages, page }
async function renderMatchDetail(id) {
  const c = $app(); c.innerHTML = '';
  c.append(loadingCard());
  const match = await store.getMatch(id);
  c.innerHTML = '';
  if (!match) { c.append(emptyState('❓', '試合が見つかりません', '', h('button', { class: 'btn', onclick: () => go('#/') }, 'ホームへ'))); return; }
  if (match.status !== 'done') { go('#/live/' + id); return; }

  const summary = computeSummary(match.config, match.firstServer, match.points);

  // ページ構成: セットが複数ならセット別→トータル、単セットならトータルのみ。末尾にメモ/写真。
  const pages = [];
  if (summary.perSet.length > 1) {
    summary.perSet.forEach(ps => pages.push({ type: 'set', ps }));
    pages.push({ type: 'total' });
  } else {
    pages.push({ type: 'total' });
  }
  pages.push({ type: 'notes' });

  detail = { match, summary, pages, page: 0 };
  drawDetail();
}

function drawDetail() {
  const c = $app(); c.innerHTML = '';
  const { match, summary, pages, page } = detail;
  const names = [match.playerName, match.opponentName];
  const p = pages[page];

  c.append(backBar('ダッシュボード', '#/'));

  if (p.type === 'notes') {
    c.append(notesPage(match));
  } else {
    let title, scoreA, scoreB, rows, sub;
    if (p.type === 'set') {
      const i = p.ps.index;
      title = p.ps.isMTB ? 'マッチTB SUMMARY' : `SET ${i + 1} SUMMARY`;
      scoreA = p.ps.score[0]; scoreB = p.ps.score[1];
      rows = p.ps.rows;
      sub = p.ps.tb ? `タイブレーク ${p.ps.tb[0]}-${p.ps.tb[1]}` : '';
    } else {
      title = 'MATCH SUMMARY';
      scoreA = summary.total.setsWon[0]; scoreB = summary.total.setsWon[1];
      rows = summary.total.rows;
      sub = `${match.result?.score || scoreString(summary.state)}  ・  ${[fmtDate(match.date), match.tournament, match.round].filter(Boolean).join(' / ')}`;
    }
    c.append(summaryCard(match, names, title, scoreA, scoreB, rows, sub));
  }

  // 下部ナビ
  c.append(summaryNav());
}

function summaryCard(match, names, title, scoreA, scoreB, rows, sub) {
  const outcome = match.result?.outcome;
  const rw = match.result?.winner;
  const neutral = rw == null;              // 記録中断（勝敗なし）
  const won = rw === 0;
  let banner = '';
  if (outcome === 'retired') {
    const who = match.result.retiredBy;
    banner = h('div', { class: 'sum-banner retired' }, `⛑ ${names[who]} が棄権 — ${names[1 - who]} の勝ち`);
  } else if (outcome === 'abandoned') {
    banner = h('div', { class: 'sum-banner abandoned' }, '⏹ 記録中断（勝敗なし）');
  }
  const oppAvatar = match.opponentPhoto
    ? avatarNode(match.opponentPhoto, '#64748b', names[1], 'sm')
    : h('div', { class: 'player-avatar sm opp' }, '🎾');
  const head = h('div', { class: 'sum-head' },
    h('div', { class: 'sum-player' },
      avatarNode(match.playerPhoto, match.playerColor, names[0], 'sm'),
      h('span', { class: 'sum-name' }, esc(names[0]))),
    h('div', { class: 'sum-score' }, h('b', { class: (!neutral && won) ? 'lead' : '' }, String(scoreA)), h('span', { class: 'sum-dash' }, '–'), h('b', { class: (!neutral && !won) ? 'lead' : '' }, String(scoreB))),
    h('div', { class: 'sum-player right' },
      h('span', { class: 'sum-name' }, esc(names[1])),
      oppAvatar),
  );

  const list = h('div', { class: 'sum-rows' }, ...rows.map(r => {
    let leadA = '', leadB = '';
    if (typeof r.a === 'number' && typeof r.b === 'number' && r.label !== 'Double Faults' && r.label !== 'Unforced Errors') {
      if (r.a > r.b) leadA = ' lead'; else if (r.b > r.a) leadB = ' lead';
    }
    return h('div', { class: 'sum-row' + (r.big ? ' big' : '') },
      h('span', { class: 'sum-a' + leadA }, String(r.a)),
      h('span', { class: 'sum-label' }, r.label),
      h('span', { class: 'sum-b' + leadB }, String(r.b)),
    );
  }));

  return h('div', { class: 'summary-card' },
    banner,
    h('div', { class: 'sum-title' }, title),
    head,
    sub ? h('div', { class: 'sum-sub' }, sub) : '',
    list,
  );
}

function summaryNav() {
  const { pages, page } = detail;
  const prev = page > 0
    ? h('button', { class: 'nav-round', onclick: () => { detail.page--; drawDetail(); window.scrollTo(0, 0); } }, '‹')
    : h('span', { class: 'nav-round ghost' });
  const next = page < pages.length - 1
    ? h('button', { class: 'nav-round primary', onclick: () => { detail.page++; drawDetail(); window.scrollTo(0, 0); } }, '›')
    : h('span', { class: 'nav-round ghost' });
  const dots = h('div', { class: 'nav-dots' }, ...pages.map((_, i) =>
    h('span', { class: 'dot' + (i === page ? ' on' : ''), onclick: () => { detail.page = i; drawDetail(); window.scrollTo(0, 0); } })));
  return h('div', { class: 'sum-nav' }, prev, dots, next);
}

// ---- メモ / 写真 ページ ----
function notesPage(match) {
  const memo = h('textarea', { class: 'memo', rows: '5', placeholder: 'この試合のメモ（例：ネットプレーでのミスが目立った。サービスエースはかなり決まった…）' });
  memo.value = match.memo || '';
  memo.addEventListener('input', () => { match.memo = memo.value; });

  const thumbs = h('div', { class: 'photo-thumbs' });
  const renderThumbs = () => {
    thumbs.innerHTML = '';
    (match.photos || []).forEach((src, i) => {
      thumbs.append(h('div', { class: 'thumb' },
        h('img', { src }),
        h('button', { class: 'thumb-x', onclick: () => { match.photos.splice(i, 1); renderThumbs(); } }, '×'),
      ));
    });
    if (!(match.photos || []).length) thumbs.append(h('div', { class: 'photo-empty' }, 'まだ写真がありません'));
  };
  renderThumbs();

  const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none' });
  fileInput.addEventListener('change', async () => {
    match.photos = match.photos || [];
    for (const f of fileInput.files) {
      if (match.photos.length >= 12) { alert('写真は12枚までです'); break; }
      try { match.photos.push(await compressImage(f)); } catch { /* skip */ }
    }
    fileInput.value = '';
    renderThumbs();
  });

  return h('div', { class: 'notes-page' },
    h('div', { class: 'sum-title' }, 'メモ / 写真'),
    h('label', { class: 'label' }, 'メモ'),
    memo,
    h('div', { class: 'photo-head' },
      h('span', { class: 'label' }, '写真'),
      h('button', { class: 'btn btn-ghost sm', onclick: () => fileInput.click() }, '📷 写真を追加')),
    fileInput,
    thumbs,
    h('div', { class: 'detail-actions' },
      h('button', { class: 'btn btn-ghost', onclick: () => shareMatch(match) }, '📤 共有'),
      h('button', { class: 'btn btn-primary', onclick: () => saveNotes(match) }, '保存'),
    ),
    h('div', { class: 'detail-actions' },
      h('button', { class: 'btn btn-ghost danger', onclick: async () => {
        if (confirm('この試合の記録を削除しますか？')) { await store.deleteMatch(match.id); go('#/'); }
      } }, '削除'),
      h('button', { class: 'btn', onclick: () => saveNotes(match, true) }, '終了'),
    ),
  );
}

async function saveNotes(match, thenHome) {
  // Firestore の1MB制限に配慮したサイズガード
  const size = new Blob([JSON.stringify(match)]).size;
  if (size > 950000) { alert('写真の容量が大きすぎます。枚数を減らしてください。'); return; }
  await store.saveMatch(match);
  if (thenHome) go('#/'); else toast('保存しました');
}

// 画像を縮小してJPEG dataURLに変換（保存容量を抑える）
function compressImage(file, max = 1000, quality = 0.6) {
  return new Promise((res, rej) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let { width, height } = img;
      if (width > height && width > max) { height = Math.round(height * max / width); width = max; }
      else if (height > max) { width = Math.round(width * max / height); height = max; }
      const cv = document.createElement('canvas');
      cv.width = width; cv.height = height;
      cv.getContext('2d').drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      res(cv.toDataURL('image/jpeg', quality));
    };
    img.onerror = rej;
    img.src = url;
  });
}

function shareMatch(match) {
  const s = computeSummary(match.config, match.firstServer, match.points);
  const won = s.winner === 0;
  const text = `🎾 ${match.playerName} ${won ? '○' : '●'} ${scoreString(s.state)} vs ${match.opponentName}\n`
    + `${[fmtDate(match.date), match.tournament, match.round].filter(Boolean).join(' / ')}\n`
    + `Total Points ${s.total.points[0]}-${s.total.points[1]}`;
  if (navigator.share) navigator.share({ text }).catch(() => {});
  else { navigator.clipboard?.writeText(text); alert('結果をコピーしました:\n\n' + text); }
}

let toastTimer = null;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 1800);
}

// ============================================================
//  共通UI部品
// ============================================================
function field(label, control) { return h('div', { class: 'field' }, h('label', { class: 'label' }, label), control); }
function backBar(label, hash) { return h('button', { class: 'back-bar', onclick: () => go(hash) }, '‹ ', label); }
function loadingCard() { return h('div', { class: 'card loading' }, h('div', { class: 'spinner' }), '読み込み中…'); }
function emptyState(emoji, title, sub, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-emoji' }, emoji), h('h3', {}, title), sub ? h('p', { class: 'muted' }, sub) : '', action || '');
}
function seg(options, value, onchange) {
  const wrap = h('div', { class: 'seg' });
  options.forEach(o => {
    const b = h('button', { class: 'seg-btn' + (o === value ? ' on' : ''), onclick: () => {
      onchange(o); wrap.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('on')); b.classList.add('on');
    } }, o);
    wrap.append(b);
  });
  return wrap;
}
function toggle(label, value, onchange) {
  let v = value;
  const knob = h('span', { class: 'tg-knob' });
  const sw = h('button', { class: 'tg' + (v ? ' on' : ''), onclick: () => { v = !v; sw.classList.toggle('on', v); onchange(v); } }, knob);
  return h('label', { class: 'toggle-row' }, h('span', {}, label), sw);
}
function googleIcon() {
  return h('span', { class: 'g-icon', html: `<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>` });
}

// エクスポート不要（module scope）
