// ============================================================
//  scoring.js  ―  テニス・スコア計算エンジン（純粋ロジック）
//  すべての試合状態は「サーブ先攻(firstServer) + 得点者の並び(points)」
//  から決定的に再計算される。→ Undo/統計/再描画が全部これで完結する。
//
//  プレイヤーの割り当ては固定:
//    index 0 = 自分（記録対象の選手 / 息子さん）
//    index 1 = 相手
//  point.w  … その1ポイントを取ったプレイヤー(0 or 1)
//  point.s  … 何本目のサーブで決着したか(1 or 2, 任意)
//  point.o  … アウトカム 'ace'|'double_fault'|'winner'|'forced'|'unforced'|'in_play'(任意)
// ============================================================

// ---- 試合形式プリセット ------------------------------------
//  winByTwo:false … 先に規定ゲーム数に到達した方が勝ち（2ゲーム差不要・6-5等で終了）
//  winByTwo:true  … 2ゲーム差が必要。tiebreak.at で同数タイブレークに入る
export const PRESETS = {
  '6game': {
    id: '6game', label: '6ゲーム先取',
    setsToWin: 1, gamesPerSet: 6, winByTwo: false,
    tiebreak: { enabled: false, at: 6, to: 7 },
    noAd: false,
    matchTiebreakFinalSet: { enabled: false, to: 10 },
  },
  '4game': {
    id: '4game', label: '4ゲーム先取',
    setsToWin: 1, gamesPerSet: 4, winByTwo: false,
    tiebreak: { enabled: false, at: 4, to: 7 },
    noAd: false,
    matchTiebreakFinalSet: { enabled: false, to: 10 },
  },
  '8proset': {
    id: '8proset', label: '8ゲームプロセット',
    setsToWin: 1, gamesPerSet: 8, winByTwo: true,
    tiebreak: { enabled: true, at: 8, to: 7 },
    noAd: false,
    matchTiebreakFinalSet: { enabled: false, to: 10 },
  },
  '1set': {
    id: '1set', label: '1セットマッチ',
    setsToWin: 1, gamesPerSet: 6, winByTwo: true,
    tiebreak: { enabled: true, at: 6, to: 7 },
    noAd: false,
    matchTiebreakFinalSet: { enabled: false, to: 10 },
  },
  '3set': {
    id: '3set', label: '3セットマッチ',
    setsToWin: 2, gamesPerSet: 6, winByTwo: true,
    tiebreak: { enabled: true, at: 6, to: 7 },
    noAd: false,
    matchTiebreakFinalSet: { enabled: false, to: 10 },
  },
  'shortset': {
    id: 'shortset', label: 'ショートセット（4ゲーム3セット）',
    setsToWin: 2, gamesPerSet: 4, winByTwo: true,
    tiebreak: { enabled: true, at: 3, to: 7 },
    noAd: false,
    matchTiebreakFinalSet: { enabled: false, to: 10 },
  },
};

// 深いコピー（設定はネストしているので）
export function clonePreset(id) {
  return JSON.parse(JSON.stringify(PRESETS[id] || PRESETS['6game']));
}

// ---- ゲーム内ポイント表示 ----------------------------------
const P_NAMES = ['0', '15', '30', '40'];
function pointLabel(a, b, noAd) {
  if (a >= 3 && b >= 3) {
    if (a === b) return ['40', '40'];      // デュース
    if (!noAd) return a > b ? ['Ad', '-'] : ['-', 'Ad'];
    // ノーアドは 40-40 から決定ポイント
    return a > b ? ['Ad', '-'] : ['-', 'Ad'];
  }
  return [P_NAMES[Math.min(a, 3)], P_NAMES[Math.min(b, 3)]];
}

// ---- 勝敗判定ヘルパー --------------------------------------
function gameWinner(a, b, noAd) {
  if (noAd) {
    if (a >= 4) return 0;
    if (b >= 4) return 1;
    return null;
  }
  if (a >= 4 && a - b >= 2) return 0;
  if (b >= 4 && b - a >= 2) return 1;
  return null;
}
function tbWinner(a, b, to) {
  if (a >= to && a - b >= 2) return 0;
  if (b >= to && b - a >= 2) return 1;
  return null;
}

// ============================================================
//  computeState … 得点列を再生して現在の試合状態を返す
// ============================================================
export function computeState(config, firstServer, points) {
  const noAd = config.noAd;
  const gpp = config.gamesPerSet;
  const tb = config.tiebreak;
  const mtb = config.matchTiebreakFinalSet;
  const setsToWin = config.setsToWin;

  let setsWon = [0, 0];
  const completedSets = [];   // {a,b, tb?:[x,y], mtb?:[x,y]}
  const allGames = [];        // {server,winner,setIdx}  ← 統計(ブレーク)用
  const detailed = [];        // 各ポイントに server / kind / setIdx を付与

  let gA = 0, gB = 0;         // 現在セットのゲーム
  let pA = 0, pB = 0;         // 現在ゲームのポイント
  let inTB = false, tbA = 0, tbB = 0;
  let isMatchTB = false;      // 現在が「勝敗決定マッチTB」か
  let gameOrdinal = 0;        // 完了したゲーム＋TBの総数（サーブ交代の基準）
  let setIdx = 0;
  let finished = false, winner = null;

  const normalServer = () => (firstServer + gameOrdinal) % 2;

  for (let i = 0; i < points.length; i++) {
    if (finished) break;
    const P = points[i];
    const w = P.w;

    // 決定セットをマッチTBに置き換える設定なら、その入口で切替
    if (!inTB && mtb && mtb.enabled && setsToWin >= 2 &&
        setsWon[0] === setsToWin - 1 && setsWon[1] === setsToWin - 1 &&
        gA === 0 && gB === 0) {
      isMatchTB = true; inTB = true; tbA = 0; tbB = 0;
    }

    if (inTB) {
      const start = normalServer();
      const idxInTB = tbA + tbB;                 // これから打つポイントの番号
      const server = (start + Math.floor((idxInTB + 1) / 2)) % 2;
      detailed.push({ w, s: P.s, o: P.o, net: P.net, server, kind: 'tb', setIdx, bp: null });
      if (w === 0) tbA++; else tbB++;

      const to = isMatchTB ? mtb.to : tb.to;
      const tw = tbWinner(tbA, tbB, to);
      if (tw !== null) {
        gameOrdinal++;
        if (isMatchTB) {
          completedSets.push({ a: tw === 0 ? 1 : 0, b: tw === 0 ? 0 : 1, mtb: [tbA, tbB] });
        } else {
          if (tw === 0) gA++; else gB++;         // TB勝者は+1ゲーム(例 7-6)
          completedSets.push({ a: gA, b: gB, tb: [tbA, tbB] });
        }
        setsWon[tw]++;
        inTB = false; isMatchTB = false; tbA = tbB = 0;
        gA = gB = 0; pA = pB = 0; setIdx++;
        if (setsWon[tw] >= setsToWin) { finished = true; winner = tw; }
      }
      continue;
    }

    // ―― 通常ゲームのポイント ――
    const server = normalServer();
    const returner = 1 - server;
    // ブレークポイント判定：レシーバーがこの1点を取るとゲームを取れる状況か
    let bp = null;
    const tA = pA + (returner === 0 ? 1 : 0);
    const tB = pB + (returner === 1 ? 1 : 0);
    if (gameWinner(tA, tB, noAd) === returner) bp = returner;
    detailed.push({ w, s: P.s, o: P.o, net: P.net, server, kind: 'game', setIdx, bp });
    if (w === 0) pA++; else pB++;

    const gw = gameWinner(pA, pB, noAd);
    if (gw !== null) {
      allGames.push({ server, winner: gw, setIdx });
      if (gw === 0) gA++; else gB++;
      pA = pB = 0;
      gameOrdinal++;

      const needLead = config.winByTwo === false ? 1 : 2;
      let sw = null;
      if (gA >= gpp && gA - gB >= needLead) sw = 0;
      else if (gB >= gpp && gB - gA >= needLead) sw = 1;

      if (sw !== null) {
        completedSets.push({ a: gA, b: gB });
        setsWon[sw]++;
        gA = gB = 0; setIdx++;
        if (setsWon[sw] >= setsToWin) { finished = true; winner = sw; }
      } else if (tb.enabled && gA === tb.at && gB === tb.at) {
        inTB = true; tbA = tbB = 0;
      }
    }
  }

  // ―― 現在の表示情報 ――
  let curServer = null;
  if (!finished) {
    if (inTB) {
      const start = normalServer();
      curServer = (start + Math.floor(((tbA + tbB) + 1) / 2)) % 2;
    } else {
      curServer = normalServer();
    }
  }
  const current = {
    gamesA: gA, gamesB: gB,
    inTB, tbA, tbB, isMatchTB,
    pointsDisplay: inTB ? [String(tbA), String(tbB)] : pointLabel(pA, pB, noAd),
    server: curServer,
  };

  // 表示用スコア（完了セット＋進行中セット）
  const displaySets = completedSets.map(s => ({ ...s }));
  if (!finished) {
    displaySets.push({ a: gA, b: gB, live: true, tb: inTB ? [tbA, tbB] : undefined });
  }

  return {
    config, firstServer,
    completedSets, displaySets, current,
    setsWon, finished, winner,
    allGames, detailed,
    pointsPlayed: detailed.length,
  };
}

// 便利: 最終スコアの文字列（例 "6-4 3-6 [10-7]"）
export function scoreString(state) {
  return state.completedSets.map(s => {
    if (s.mtb) return `[${s.mtb[0]}-${s.mtb[1]}]`;
    let str = `${s.a}-${s.b}`;
    if (s.tb) str += `(${Math.min(s.tb[0], s.tb[1])})`;
    return str;
  }).join(' ');
}

// 途中経過を含むスコア（棄権・記録中止の表示用。例 "6-4 3-2"）
export function partialScoreString(state) {
  const parts = state.completedSets.map(s => {
    if (s.mtb) return `[${s.mtb[0]}-${s.mtb[1]}]`;
    return `${s.a}-${s.b}` + (s.tb ? `(${Math.min(s.tb[0], s.tb[1])})` : '');
  });
  if (!state.finished) {
    const c = state.current;
    if (c.gamesA || c.gamesB || parts.length === 0) parts.push(`${c.gamesA}-${c.gamesB}`);
  }
  return parts.join(' ');
}
