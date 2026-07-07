// ============================================================
//  stats.js ― 得点ログから試合スタッツを算出
//  参考アプリと同じサマリー項目（セット別＋トータル）を生成する。
// ============================================================
import { computeState } from './scoring.js';

// 得点ログ（部分集合）から生カウンタを集計
function tally(dp) {
  const t = {
    points: [0, 0], aces: [0, 0], df: [0, 0],
    firstIn: [0, 0], firstWon: [0, 0], second: [0, 0], secondWon: [0, 0],
    winners: [0, 0], unforced: [0, 0],
    netTotal: [0, 0], netWon: [0, 0],
    bpTotal: [0, 0], bpWon: [0, 0],
  };
  for (const p of dp) {
    t.points[p.w]++;
    const srv = p.server;
    if (p.o === 'ace') t.aces[srv]++;
    if (p.o === 'double_fault') t.df[srv]++;
    if (p.o === 'winner') t.winners[p.w]++;
    if (p.o === 'unforced') t.unforced[1 - p.w]++;      // 失点側のミス
    if (p.s === 1) { t.firstIn[srv]++; if (p.w === srv) t.firstWon[srv]++; }
    else if (p.s === 2) { t.second[srv]++; if (p.w === srv) t.secondWon[srv]++; }
    if (p.net === 0 || p.net === 1) { t.netTotal[p.net]++; if (p.w === p.net) t.netWon[p.net]++; }
    if (p.bp === 0 || p.bp === 1) { t.bpTotal[p.bp]++; if (p.w === p.bp) t.bpWon[p.bp]++; }
  }
  return t;
}

// "83(19/23)" 形式
function pctStr(num, den) {
  const p = den ? Math.round(num / den * 100) : 0;
  return `${p}(${num}/${den})`;
}

// 参考アプリと同じ並び・ラベルの表示行を生成
function rowsFrom(t) {
  const svc = i => t.firstIn[i] + t.second[i];   // サービスポイント総数
  return [
    { label: 'Aces', a: t.aces[0], b: t.aces[1] },
    { label: 'Double Faults', a: t.df[0], b: t.df[1] },
    { label: '1st Serve IN %', a: pctStr(t.firstIn[0], svc(0)), b: pctStr(t.firstIn[1], svc(1)) },
    { label: '1st Serve PTS WON %', a: pctStr(t.firstWon[0], t.firstIn[0]), b: pctStr(t.firstWon[1], t.firstIn[1]) },
    { label: '2nd Serve PTS WON %', a: pctStr(t.secondWon[0], t.second[0]), b: pctStr(t.secondWon[1], t.second[1]) },
    { label: 'Winners', a: t.winners[0], b: t.winners[1] },
    { label: 'Unforced Errors', a: t.unforced[0], b: t.unforced[1] },
    { label: 'Net Points Won', a: `${t.netWon[0]}/${t.netTotal[0]}`, b: `${t.netWon[1]}/${t.netTotal[1]}` },
    { label: 'Break Points Won', a: `${t.bpWon[0]}/${t.bpTotal[0]}`, b: `${t.bpWon[1]}/${t.bpTotal[1]}` },
    { label: 'Total Points Won', a: t.points[0], b: t.points[1], big: true },
  ];
}

// セット別＋トータルのサマリーを返す
export function computeSummary(config, firstServer, points) {
  const st = computeState(config, firstServer, points);
  const d = st.detailed;
  const nSets = st.completedSets.length;

  const perSet = [];
  for (let i = 0; i < nSets; i++) {
    const sub = d.filter(p => p.setIdx === i);
    const t = tally(sub);
    const s = st.completedSets[i];
    const score = s.mtb ? [s.a, s.b] : [s.a, s.b];   // 表示上のゲーム数
    const tbInfo = s.tb || s.mtb || null;
    perSet.push({ index: i, isMTB: !!s.mtb, score, tb: tbInfo, rows: rowsFrom(t), points: t.points });
  }

  const total = tally(d);
  const setsWon = [0, 0];
  st.completedSets.forEach(s => { if (s.a > s.b) setsWon[0]++; else setsWon[1]++; });

  return {
    state: st,
    perSet,
    total: { rows: rowsFrom(total), points: total.points, setsWon },
    winner: st.winner,
  };
}

// 互換用（一覧のプレビュー等で使う軽い集計）
export function computeStats(config, firstServer, points) {
  const s = computeSummary(config, firstServer, points);
  return { state: s.state, pointsWon: s.total.points, setsWon: s.total.setsWon };
}
