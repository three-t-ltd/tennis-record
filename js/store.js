// ============================================================
//  store.js ― データ層（認証 + 保存）
//  ・Firebase 設定あり → Google ログイン + Firestore クラウド保存
//  ・設定なし          → ローカルモード（localStorage）
//  UI からは同じ非同期APIで呼べるように統一する。
// ============================================================
import { firebaseConfig, firebaseEnabled } from './config.js';

const LS_KEY = 'tennisrec:v1';
const listeners = new Set();

const state = {
  mode: firebaseEnabled ? 'firebase' : 'local',
  ready: false,
  user: null,      // {uid, name, email, photo} or null
  fb: null,        // {app, auth, db, ...}
};

function emit() { listeners.forEach(fn => fn(getSnapshot())); }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getSnapshot() {
  return { mode: state.mode, ready: state.ready, user: state.user };
}

// ---- localStorage 実装 -------------------------------------
function lsRead() {
  try { return JSON.parse(localStorage.getItem(LS_KEY)) || { players: [], matches: [] }; }
  catch { return { players: [], matches: [] }; }
}
function lsWrite(data) { localStorage.setItem(LS_KEY, JSON.stringify(data)); }

function uid() {
  return 'id-' + Math.random().toString(36).slice(2, 10) + '-' + (performance.now() | 0).toString(36);
}

// ============================================================
//  初期化
// ============================================================
export async function init() {
  if (state.mode === 'firebase') {
    try {
      await initFirebase();
    } catch (e) {
      console.warn('Firebase init failed, falling back to local mode', e);
      state.mode = 'local';
    }
  }
  if (state.mode === 'local') {
    state.ready = true;
    state.user = null;
    emit();
  }
}

async function initFirebase() {
  const V = '10.12.2';
  const [{ initializeApp }, authMod, fsMod] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  const db = fsMod.getFirestore(app);
  state.fb = { app, auth, db, authMod, fsMod };

  authMod.onAuthStateChanged(auth, (u) => {
    state.user = u ? { uid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL } : null;
    state.ready = true;
    emit();
  });
}

// ---- 認証 --------------------------------------------------
export async function signIn() {
  if (state.mode !== 'firebase') return;
  const { authMod, auth } = state.fb;
  const provider = new authMod.GoogleAuthProvider();
  await authMod.signInWithPopup(auth, provider);
}
export async function signOut() {
  if (state.mode !== 'firebase') return;
  const { authMod, auth } = state.fb;
  await authMod.signOut(auth);
}

// ============================================================
//  データ操作（players / matches）
// ============================================================
function fsCol(name) {
  const { fsMod, db } = state.fb;
  return fsMod.collection(db, 'users', state.user.uid, name);
}

// ---- Players ----
export async function getPlayers() {
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    const snap = await fsMod.getDocs(fsCol('players'));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return lsRead().players;
}
export async function savePlayer(player) {
  if (!player.id) player.id = uid();
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    await fsMod.setDoc(fsMod.doc(fsCol('players'), player.id), player);
  } else {
    const data = lsRead();
    const i = data.players.findIndex(p => p.id === player.id);
    if (i >= 0) data.players[i] = player; else data.players.push(player);
    lsWrite(data);
  }
  return player;
}
export async function deletePlayer(id) {
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    await fsMod.deleteDoc(fsMod.doc(fsCol('players'), id));
  } else {
    const data = lsRead();
    data.players = data.players.filter(p => p.id !== id);
    lsWrite(data);
  }
}

// ---- Matches ----
export async function getMatches() {
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    const snap = await fsMod.getDocs(fsCol('matches'));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }
  return lsRead().matches.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
export async function getMatch(id) {
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    const d = await fsMod.getDoc(fsMod.doc(fsCol('matches'), id));
    return d.exists() ? { id: d.id, ...d.data() } : null;
  }
  return lsRead().matches.find(m => m.id === id) || null;
}
export async function saveMatch(match) {
  if (!match.id) match.id = uid();
  match.updatedAt = Date.now();
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    await fsMod.setDoc(fsMod.doc(fsCol('matches'), match.id), match);
  } else {
    const data = lsRead();
    const i = data.matches.findIndex(m => m.id === match.id);
    if (i >= 0) data.matches[i] = match; else data.matches.push(match);
    lsWrite(data);
  }
  return match;
}
export async function deleteMatch(id) {
  if (state.mode === 'firebase' && state.user) {
    const { fsMod } = state.fb;
    await fsMod.deleteDoc(fsMod.doc(fsCol('matches'), id));
  } else {
    const data = lsRead();
    data.matches = data.matches.filter(m => m.id !== id);
    lsWrite(data);
  }
}

export function isCloud() { return state.mode === 'firebase'; }
export function needsLogin() { return state.mode === 'firebase' && !state.user; }

// ---- ログイン前にローカル保存された記録（クラウドへ取り込み用） ----
export function localBackup() {
  try { return JSON.parse(localStorage.getItem(LS_KEY)) || { players: [], matches: [] }; }
  catch { return { players: [], matches: [] }; }
}
export function clearLocalBackup() {
  try { const d = localStorage.getItem(LS_KEY); if (d) localStorage.setItem(LS_KEY + ':imported', d); } catch { /* ignore */ }
  localStorage.removeItem(LS_KEY);
}
