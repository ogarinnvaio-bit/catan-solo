'use strict';
/* 版ごとの得点ルールは games.js */
const KEY = 'bgscore.catan.v1';
const COLORS = [['red','赤'],['blue','青'],['white','白'],['orange','オレンジ'],['green','緑'],['brown','茶']];
const CNAME = Object.fromEntries(COLORS);
const newSeats = () => COLORS.map(([c]) => ({ c, on: true, name: '' }));
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ico = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const clone = o => JSON.parse(JSON.stringify(o));

/* ---- 保存 ---- */
let db = { game: null, undo: [], log: [], setup: { goal: 10, seats: newSeats() } };
let canSave = true;
const soloName = s => s.name.trim() || '自分';
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) db = Object.assign(db, s); db.undo = db.undo.filter(u => 'i' in u); } catch (e) {}
db.undo = db.undo.filter(u => u.kind === 'turn' || u.own);
if (db.game) db.game.turn ??= 0;
db.setup.ed ??= 'base'; db.setup.sc ??= {}; db.setup.harbor ??= false;
db.setup.mode = 'solo';   // 一人用専用
if (db.game && !db.game.solo) db.game = null;
 db.setup.solo ??= { c: 'red', name: '' };
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); canSave = true; }
  catch (e) { if (canSave) toast('保存できません。画面を閉じると記録が消えます'); canSave = false; }
}

let view = db.game ? 'game' : 'home', shown = null, sel = null, installEvt = null, offline = 'wait';

/* ---- 版とシナリオ ---- */
const edOf = g => EDITIONS[g.ed || 'base'];
const scOf = g => edOf(g).sc[g.sc] || Object.values(edOf(g).sc)[0];
const edName = g => [edOf(g).n, scOf(g).n].filter(Boolean).join('　');
const upKey = g => edOf(g).up || 'city';        // 開拓地を発展させた建物（都市か開拓港）
const cells = g => { const c = scOf(g), B = c.B.slice();   // 画面に並べる枠
  if (g.harbor) { const l = B.length - 1; if (B[l].length < 3) B[l] = [...B[l], 'hm']; else B.push(['hm']); }
  return { A: c.A, B }; };
const flat = g => { const { A, B } = cells(g); return [...A, ...B]; };
const itemsOf = g => flat(g).filter(x => typeof x === 'string' && x !== 'conv');
const awardsOf = g => flat(g).filter(Array.isArray).flat();
const pick = s => ({ ed: s.ed, sc: s.sc[s.ed] in EDITIONS[s.ed].sc ? s.sc[s.ed] : Object.keys(EDITIONS[s.ed].sc)[0], harbor: !!(s.harbor && EDITIONS[s.ed].harbor) });
const stdGoal = s => { const o = pick(s); return scOf(o).goal + (o.harbor ? 1 : 0); };

/* ---- 得点計算 ---- */
const has = (g, i, k) => AWARDS[k].ex ? g[k] === i : !!g.players[i][k];
const itemPts = (p, k) => Math.floor((p[k] || 0) / (ITEMS[k].div || 1)) * ITEMS[k].pt;
const score = (g, i) => itemsOf(g).reduce((n, k) => n + itemPts(g.players[i], k), 0) + awardsOf(g).reduce((n, k) => n + (has(g, i, k) ? AWARDS[k].pt : 0), 0);
const goalOf = (g, i) => g.goal + awardsOf(g).reduce((n, k) => n + (AWARDS[k].goal && has(g, i, k) ? AWARDS[k].goal : 0), 0);
const reach = (g, i) => { const ok = score(g, i) >= goalOf(g, i), w = scOf(g).win; return w ? w(g, i, ok) : ok; };
const total = (g, k) => g.players.reduce((n, p) => n + p[k], 0);
const deck = g => (scOf(g).deck || DECKS)[g.solo || g.players.length > 4 ? 'big' : 'small'];
const full = (g, i, k) => { const v = g.players[i][k], m = ITEMS[k].max, d = deck(g)[k];
  return m && v >= m ? (k === 'level' ? '4段階で完成です' : `${ITEMS[k].n}のコマは${m}個までです`) : d && total(g, k) >= d ? `このカードは全員で${d}枚までです` : ''; };
function resolveArmy(g) {
  if (g.solo || !awardsOf(g).includes('army')) return;   // ソロは手動。3枚以上で最多、同数なら先に獲得した人が維持
  const max = Math.max(...g.players.map(p => p.knight));
  if (max < 3) { g.army = null; return; }
  if (g.army !== null && g.players[g.army].knight === max) return;
  const top = g.players.map((p, i) => i).filter(i => g.players[i].knight === max);
  g.army = top.length === 1 ? top[0] : null;
}
/* 取り消しは操作ごとに「誰の操作か」と変更前の状態を持つ。{i:人, t:説明, p:変更前の本人, own:{1人だけの得点:[前,後]}, kind} */
function act(i, t, kind, fn) {
  const g = db.game, before = clone(g), why = fn(g);
  if (why) return toast(why);
  if (JSON.stringify(before) === JSON.stringify(g)) return;
  db.undo.push({ i, t, kind, p: before.players[i], own: Object.fromEntries(awardsOf(g).filter(k => AWARDS[k].ex && before[k] !== g[k]).map(k => [k, [before[k], g[k]]])) });
  if (db.undo.length > 400) db.undo.shift();
  save(); draw();
  if (!g.solo && reach(g, g.turn) && !reach(before, g.turn)) toastWin(g);
  else if (!g.solo && g.army !== before.army && g.army !== null) toast(`最大騎士力：${g.players[g.army].name}`);
}
const toastWin = g => toast(`${g.players[g.turn].name}が手番で勝利条件を達成しました`);
const nextOf = g => (g.turn + 1) % g.players.length;
function moveTurn(to) {
  const g = db.game, from = g.turn; g.turn = to;
  db.undo.push({ i: null, t: '手番の移動', kind: 'turn', from }); if (db.undo.length > 400) db.undo.shift();
  sel = { t: 'edit', i: g.turn }; save(); draw(); $('#sheet').scrollTop = 0;
  if (reach(g, g.turn)) toastWin(g);
}
// 取り消せる直近の操作。iを省略すると全員が対象。あとで他の人に移った交易路・騎士力の操作は飛ばす
function lastOp(i) {
  const g = db.game;
  for (let n = db.undo.length - 1; n >= 0; n--) { const u = db.undo[n];
    if (i !== undefined && u.i !== i) continue;
    if (u.own && u.own[u.kind] && g[u.kind] !== u.own[u.kind][1]) continue;
    return n; }
  return -1;
}
function undo(i) {
  const n = lastOp(i); if (n < 0) return;
  const g = db.game, u = db.undo[n], keep = clone(g);
  if (u.kind === 'turn') { g.turn = u.from; db.undo.splice(n, 1); save(); draw(); return toast(`取り消し：${g.players[g.turn].name}の手番に戻しました`); }
  g.players[u.i] = clone(u.p);
  for (const k in u.own) if (g[k] === u.own[k][1]) g[k] = u.own[k][0];
  resolveArmy(g);
  const over = itemsOf(g).find(k => deck(g)[k] && total(g, k) > deck(g)[k]);
  if (over) { db.game = keep; return toast(`${ITEMS[over].n}が全員の上限枚数を超えるため、取り消せません`); }
  db.undo.splice(n, 1); save(); draw();
  toast(g.solo ? `取り消し：${u.t}` : `取り消し：${g.players[u.i].name}の「${u.t}」`);
}
const metros = (g, i) => awardsOf(g).filter(k => AWARDS[k].metro && has(g, i, k)).length;
const rules = {
  inc(g, i, k) { const why = full(g, i, k); if (why) return why;
    g.players[i][k]++; if (k === 'knight') resolveArmy(g); },
  dec(g, i, k) { const p = g.players[i];
    if (k === 'city' && p.city <= metros(g, i)) return 'メトロポリスのある都市は減らせません';
    if (p[k] > 0) p[k]--; if (k === 'knight') resolveArmy(g); },
  up(g, i) { const p = g.players[i], c = upKey(g), why = full(g, i, c);
    if (!p.settle) return '開拓地がありません';
    if (why) return why;
    p.settle--; p[c]++; },
  down(g, i) { const p = g.players[i], c = upKey(g), why = full(g, i, 'settle');
    if (!p[c]) return `開拓地に戻せる${ITEMS[c].n}がありません`;
    if (p[c] <= metros(g, i)) return 'メトロポリスのある都市は戻せません';
    if (why) return why;
    p[c]--; p.settle++; },
  award(g, i, k) { const a = AWARDS[k];
    if (!a.ex) { g.players[i][k] = g.players[i][k] ? 0 : 1; return; }
    if (k === 'army' && !g.solo) {
      const max = Math.max(...g.players.map(p => p.knight)), n = g.players[i].knight;
      if (g.army === i) return '騎士の枚数で自動判定しています';
      if (n < 3) return '騎士を3枚以上使うと獲得できます';
      if (n < max) return 'もっと多く騎士を使った人がいます';
    }
    if (a.metro && g[k] !== i && metros(g, i) >= g.players[i].city) return 'メトロポリスを置ける都市がありません';
    g[k] = g[k] === i ? null : i; }
};

/* ---- 画面 ---- */
const stepper = (k, v, label, dis) => `<div class="step">
<button data-a="dec" data-k="${k}" aria-label="${label}を減らす" ${v <= 0 ? 'disabled' : ''}>−</button><output>${v}</output>
<button class="plus" data-a="inc" data-k="${k}" aria-label="${label}を増やす" ${dis ? 'disabled' : ''}>＋</button></div>`;
const date = t => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const awName = k => AWARDS[k].metro ? AWARDS[k].n + 'のメトロポリス' : AWARDS[k].n;
const actions = `<div class="push" style="display:grid;gap:10px"><button class="btn main" data-a="home">新しいゲーム</button><div class="row"><button class="btn wide" data-a="history">記録</button><button class="btn wide" data-a="askdel">この記録を削除</button></div></div>`;
const OUT = { win: '勝ち', lose: '負け', none: '勝敗なし' };
const soloResult = g => { const p = g.players[0];
  return `<div class="win c-${p.c}"><p>${esc(p.name)}${g.out === 'none' ? '' : `・${OUT[g.out]}`}</p><h1>${score(g, 0)}点</h1></div>
<p class="note">${date(g.end)}　${g.goal}点勝負<br>${edName(g)}</p>
<dl class="detail">${itemsOf(g).map(k => `<dt>${ITEMS[k].n}　${p[k]}</dt><dd>${ITEMS[k].pt ? itemPts(p, k) + '点' : '−'}</dd>`).join('')}${awardsOf(g).map(k => `<dt>${awName(k)}</dt><dd>${has(g, 0, k) ? AWARDS[k].pt : 0}点</dd>`).join('')}</dl>${actions}`; };

const views = {
  home() {
    const s = db.setup, o = pick(s), E = EDITIONS[s.ed], scs = Object.entries(E.sc), solo = s.mode === 'solo', n = solo ? 1 : s.seats.filter(x => x.on).length;
    const names = [...new Set(db.log.flatMap(g => g.players.filter(p => p.named).map(p => p.name)))];
    return `<div class="bar"><h1>カタン採点帳<small class="sub">ひとり用</small></h1><div class="links"><button class="btn text" data-a="askreset">リセット</button><button class="btn text" data-a="history">記録</button></div></div>
<div class="eds" role="group" aria-label="遊ぶ版">${Object.entries(EDITIONS).map(([k, e]) => `<button data-a="ed" data-k="${k}" aria-pressed="${k === s.ed}">${e.n}</button>`).join('')}</div>
${scs.length > 1 ? `<label class="scen"><span>シナリオ</span><select data-sc="1">${scs.map(([k, c]) => `<option value="${k}" ${k === o.sc ? 'selected' : ''}>${c.n}（${c.goal}点）</option>`).join('')}</select></label>` : ''}
${E.harbor ? `<button class="opt" data-a="harbor" aria-pressed="${o.harbor}"><span class="tick" aria-hidden="true">${o.harbor ? '✓' : ''}</span>「港の主」の追加ルールを使う（必要な点数＋1）</button>` : ''}
${false ? `<p class="note ext">${n}人で遊ぶには、${s.ed === 'base' ? '5〜6人用拡張' : `${E.n}と通常版、それぞれの5〜6人用拡張`}が必要です。</p>` : ''}
${solo ? `<p class="note">自分の色と名前を選んでください。最長交易路など1人だけが持つ得点は、自分で付け外しします。</p>
<div class="chips">${COLORS.map(([c, n]) => `<button class="c-${c}" data-a="color" data-k="${c}" aria-pressed="${s.solo.c === c}" aria-label="${n}"><span aria-hidden="true">${s.solo.c === c ? '✓' : ''}</span>${c === 'orange' ? '橙' : n}</button>`).join('')}</div>
<div class="seat on c-${s.solo.c}"><input class="me" data-solo="1" value="${esc(s.solo.name)}" maxlength="12" placeholder="名前（空欄なら「自分」）" aria-label="自分の名前" list="names" autocomplete="off"></div>` : `<p class="note">番号が手番の順です。↑↓で入れ替え、参加しない色は番号を押して外します。名前が空欄なら色の名前になります。</p>
<div class="seats">${s.seats.map((x, i) => { const no = s.seats.slice(0, i + 1).filter(y => y.on).length; return `<div class="seat c-${x.c} ${x.on ? 'on' : ''}">
<button class="pick" data-a="seat" data-i="${i}" aria-pressed="${x.on}" aria-label="${CNAME[x.c]}${x.on ? ` ${no}番目` : ' 不参加'}"><span class="tick" aria-hidden="true">${x.on ? no : ''}</span>${x.c === 'orange' ? '橙' : CNAME[x.c]}</button>
<input data-name="${i}" value="${esc(x.name)}" maxlength="12" placeholder="名前" aria-label="${CNAME[x.c]}の名前" list="names" autocomplete="off" ${x.on ? '' : 'disabled'}>${x.on ? `<button class="mv" data-a="move" data-k="${x.c}" data-d="-1" aria-label="${CNAME[x.c]}の手番を早くする" ${no === 1 ? 'disabled' : ''}>↑</button><button class="mv" data-a="move" data-k="${x.c}" data-d="1" aria-label="${CNAME[x.c]}の手番を遅くする" ${no === n ? 'disabled' : ''}>↓</button>` : ''}</div>`; }).join('')}</div>`}
<datalist id="names">${names.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
<div class="go"><div class="goal"><span>勝利に必要な点数</span><div class="step"><button data-a="goal" data-d="-1" aria-label="減らす" ${s.goal <= 5 ? 'disabled' : ''}>−</button><output>${s.goal}</output><button data-a="goal" data-d="1" aria-label="増やす" ${s.goal >= 30 ? 'disabled' : ''}>＋</button></div></div>
<button class="btn main" data-a="start" ${!solo && n < E.min ? 'disabled' : ''}>${solo ? '採点を始める' : n < E.min ? E.min + '人以上選んでください' : n + '人で始める'}</button></div>
<div class="install push">${offline === 'ok' ? '<p>オフラインで使えます</p>' : offline === 'wait' ? '<p>オフライン用に保存中…</p>' : '<p>オフライン未対応の開き方です</p><p class="note">公開したURL（https://〜）から開くと、オフラインで使えるようになります。</p>'}
${standalone() || offline === 'no' ? '' : installEvt ? '<button class="btn" data-a="install">ホーム画面に追加</button>' : '<p class="note">ホーム画面に追加するには、iPhoneはSafariの共有ボタンから「ホーム画面に追加」、AndroidはChromeのメニューから「ホーム画面に追加」を選びます。</p>'}</div>`;
  },
  game() {
    const g = db.game, ss = g.players.map((_, i) => score(g, i));
    const hit = g.players.filter((_, i) => reach(g, i) && i !== g.turn).map(p => p.name), won = reach(g, g.turn), its = itemsOf(g), aws = awardsOf(g);
    return `<div class="bar gbar"><button class="btn" data-a="undo" ${lastOp() >= 0 ? '' : 'disabled'}>元に戻す</button><span>${g.goal}点で勝利</span><button class="btn" data-a="hide">${db.hide ? '点数を表示' : '点数を隠す'}</button><button class="btn" data-a="help">得点表</button><button class="btn main land" data-a="finish">ゲームを終了する</button></div>
${won ? `<p class="reach">${esc(g.players[g.turn].name)}が手番で勝利条件を達成しました</p>` : hit.length ? `<p class="reach">${hit.map(esc).join('、')}が勝利条件を達成。手番が来たら勝利です</p>` : ''}
<div class="board">${g.players.map((p, i) => `<button class="p c-${p.c} ${i === g.turn && !g.solo ? 'now' : ''}" data-a="open" data-i="${i}" aria-label="${i === g.turn ? '手番 ' : ''}${esc(p.name)} ${db.hide ? '' : ss[i] + '点 '}${its.map(k => ITEMS[k].n + p[k]).join(' ')} ${aws.filter(k => has(g, i, k)).map(awName).join(' ')}">
<div><div class="name">${i === g.turn && !g.solo ? '<em>手番</em>' : ''}${esc(p.name)}</div><div class="cnt">${its.map(k => `<span>${ico(ITEMS[k].ic)}${p[k]}</span>`).join('')}</div>
${db.hide ? '' : `<div class="hexes">${Array.from({ length: goalOf(g, i) }, (_, n) => `<i class="${n < ss[i] ? 'f' : ''}"></i>`).join('')}</div>`}</div>
<div class="side"><div class="awards ${aws.filter(k => has(g, i, k)).length > 2 ? 'many' : ''}">${(a => a.map(k => `<b>${a.length > 2 ? AWARDS[k].short : AWARDS[k].b}</b>`).join(''))(aws.filter(k => has(g, i, k)))}</div>${db.hide ? '' : `<div class="big">${ss[i]}</div>`}</div></button>`).join('')}</div>
<button class="btn main port" data-a="finish">ゲームを終了する</button>`;
  },
  result() {
    if (shown.solo) return soloResult(shown);
    const g = shown, w = g.winner === null ? null : g.players[g.winner];
    const cols = itemsOf(g).filter(k => ITEMS[k].pt).map(k => [ITEMS[k].n, i => itemPts(g.players[i], k)]);
    awardsOf(g).filter(k => AWARDS[k].pt).forEach(k => { const n = AWARDS[k].col || AWARDS[k].n, f = i => has(g, i, k) ? AWARDS[k].pt : 0, c = cols.find(x => x[0] === n); if (c) { const q = c[1]; c[1] = i => q(i) + f(i); } else cols.push([n, f]); });
    const ord = g.players.map((p, i) => ({ p, i, s: score(g, i) })).sort((a, b) => (b.i === g.winner) - (a.i === g.winner) || b.s - a.s);
    ord.forEach((o, n) => { const q = ord[n - 1]; o.r = n && q.s === o.s && q.i !== g.winner ? q.r : n + 1; });
    return `${w ? `<div class="win c-${w.c}"><p>勝者</p><h1>${esc(w.name)}</h1></div>` : '<h1>勝者なしで終了</h1>'}
<p class="note">${date(g.end)}　${g.players.length}人　${g.goal}点勝負<br>${edName(g)}</p>
<div class="scroll"><table class="res"><thead><tr><th>順位</th><th>名前</th><th>合計</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>
${ord.map(o => `<tr><td>${o.r}</td><td><span class="who c-${o.p.c}">${esc(o.p.name)}</span></td><td>${o.s}</td>${cols.map(c => `<td>${c[1](o.i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<p class="note">数字はすべて点数です。</p>
<div class="push" style="display:grid;gap:10px"><button class="btn main" data-a="home">新しいゲーム</button><div class="row"><button class="btn wide" data-a="history">記録</button><button class="btn wide" data-a="askdel">この記録を削除</button></div></div>`;
  },
  history() {
    const st = {};
    db.log.filter(g => g.out !== 'none').forEach(g => g.players.forEach((p, i) => { if (!p.named) return;
      const x = st['$' + p.name] ??= { name: p.name, n: 0, w: 0, s: 0 }; x.n++; x.s += score(g, i); if (g.winner === i) x.w++; }));
    const list = Object.values(st).sort((a, b) => b.w - a.w || b.w / b.n - a.w / a.n || b.s / b.n - a.s / a.n);
    return `<div class="bar"><h1>記録</h1><button class="btn" data-a="home">戻る</button></div>
${!db.log.length ? '<p>まだ記録がありません。ゲームを終了すると、ここに結果が残ります。</p>' : `
${list.length ? `<h2>通算成績</h2><table><thead><tr><th>勝利</th><th>名前</th><th>回数</th><th>勝率</th><th>平均点</th></tr></thead><tbody>${list.map(x => `<tr><td>${x.w}</td><td>${esc(x.name)}</td><td>${x.n}</td><td>${Math.round(x.w / x.n * 100)}%</td><td>${(x.s / x.n).toFixed(1)}</td></tr>`).join('')}</tbody></table>` : ''}
<h2>これまでのゲーム</h2><div class="games">${db.log.map((g, i) => `<button data-a="show" data-i="${i}"><span>${g.solo ? `${esc(g.players[0].name)}　${score(g, 0)}点・${OUT[g.out]}` : g.winner === null ? '勝者なし' : esc(g.players[g.winner].name) + 'の勝ち'}<small>${date(g.end)}　${g.solo ? '' : g.players.length + '人　'}${edName(g)}</small></span><span aria-hidden="true">›</span></button>`).join('')}</div>`}`;
  }
};
function cell(g, i, x) {
  const p = g.players[i], c = upKey(g);
  if (x === 'conv') { const [a, b] = edOf(g).conv || ['都市にする', '開拓地に戻す'];
    return `<div class="two a2"><button class="btn" data-a="up" ${!p.settle || full(g, i, c) ? 'disabled' : ''}>${a}</button><button class="btn" data-a="down" ${!p[c] || full(g, i, 'settle') ? 'disabled' : ''}>${b}</button></div>`; }
  if (Array.isArray(x)) return `<div class="two b3 t${x.length}">${x.map(k => { const a = AWARDS[k], on = has(g, i, k);
    return `<button class="tog" data-a="award" data-k="${k}" aria-pressed="${on}" aria-label="${awName(k)}">${a.n}<small>${on ? (a.goal ? '所持中' : a.pt < 0 ? `該当中 −${-a.pt}点` : `獲得中 ＋${a.pt}点`) : a.s}</small></button>`; }).join('')}</div>`;
  const t = ITEMS[x], sub = x === 'knight' && g.solo ? '枚数メモ・得点なし' : t.s || `${t.pt}点・${t.max}個まで`;
  return `<div class="line ${t.cl}"><div class="lab">${ico(t.ic)}<span>${t.n}<small>${sub}</small></span></div>${stepper(x, p[x], t.n, !!full(g, i, x))}</div>`;
}
const sheets = {
  edit() {
    const g = db.game, i = sel.i, p = g.players[i], won = reach(g, i), u = db.undo[lastOp(i)];
    const pts = score(g, i);
    return `${g.solo ? `<div class="top ${won ? 'hit' : ''}"><span>${won ? '勝利条件を達成。手番なら勝利です' : `${goalOf(g, i)}点で勝利`}</span><button class="btn" data-a="help">得点表</button></div>` : `<div class="tabs" style="--n:${g.players.length}">${g.players.map((q, n) => `<button class="c-${q.c} ${n === g.turn ? 'now' : ''}" data-a="open" data-i="${n}" aria-pressed="${n === i}" aria-label="${esc(q.name)}${db.hide ? '' : ` ${score(g, n)}点`}${n === g.turn ? ' 手番' : ''}"><span class="${[...q.name].length > 8 ? 'long' : ''}" style="--len:${Math.max(4, [...q.name].length)}">${esc(q.name)}</span></button>`).join('')}</div>`}
<div class="in edit" style="--rows:auto repeat(${flat(g).length},minmax(auto,1fr)) auto"><div class="hd"><div class="head c-${p.c}" style="--len:${Math.max(4, [...p.name].length)}"><h2 id="sheet-title">${esc(p.name)}</h2>${!g.solo && i === g.turn ? '<em>手番</em>' : ''}${db.hide && !g.solo ? '' : `<strong>${pts}点</strong>`}</div>
${g.solo ? '' : `<button class="btn next c-${g.players[nextOf(g)].c}" data-a="next">次の手番 ▶<small>${esc(g.players[nextOf(g)].name)}へ</small></button>`}
<button class="btn mine" data-a="undoMine" ${u ? '' : 'disabled'}>操作を取り消す<small>${u ? u.t : '操作なし'}</small></button>${g.solo ? '<button class="btn main wide" data-a="finish">終了する</button>' : '<button class="btn main wide" data-a="close">閉じる</button>'}</div>
<div class="cols">${['A', 'B'].map(c => `<div class="col">${cells(g)[c].map(x => cell(g, i, x)).join('')}</div>`).join('')}</div></div>`;
  },
  finish() {
    if (db.game.solo) return `<div class="in"><h2 id="sheet-title">${score(db.game, 0)}点で終了します。結果は？</h2><p class="note">伏せていた得点があれば、先に入力してください。</p>
<div class="two"><button class="btn main" data-a="out" data-k="win">勝ち</button><button class="btn main" data-a="out" data-k="lose">負け</button></div>
<div class="acts"><button class="btn" data-a="out" data-k="none">勝敗なしで記録する</button><button class="btn text" data-a="askquit">記録せずに中止する</button><button class="btn" data-a="close">ゲームに戻る</button></div></div>`;
    const g = db.game, o = g.players.map((p, i) => ({ p, i, s: score(g, i) })).sort((a, b) => b.s - a.s);
    return `<div class="in"><h2 id="sheet-title">勝者を選んでください</h2><p class="note">伏せていた得点があれば、先に入力してください。</p>
<div class="choose">${o.map(x => `<button class="c-${x.p.c}" data-a="win" data-i="${x.i}"><span>${esc(x.p.name)}</span><span>${x.s}点</span></button>`).join('')}</div>
<div class="acts"><button class="btn" data-a="win" data-i="-1">勝者なしで記録する</button><button class="btn text" data-a="askquit">記録せずに中止する</button><button class="btn main" data-a="close">ゲームに戻る</button></div></div>`;
  },
  quit: () => `<div class="in"><h2 id="sheet-title">記録せずに中止しますか？</h2><p>入力した点数は消え、元に戻せません。</p><button class="btn" data-a="quit">中止する</button><button class="btn main" data-a="close">ゲームに戻る</button></div>`,
  reset: () => `<div class="in"><h2 id="sheet-title">設定をリセットしますか？</h2><p>自分の名前と色、勝利に必要な点数を最初の状態に戻します。記録は消えません。</p><button class="btn" data-a="reset">リセットする</button><button class="btn main" data-a="close">やめる</button></div>`,
  del: () => `<div class="in"><h2 id="sheet-title">この記録を削除しますか？</h2><p>通算成績からも消え、元に戻せません。</p><button class="btn" data-a="del">削除する</button><button class="btn main" data-a="close">残しておく</button></div>`,
  help() {
    const g = db.game, c = scOf(g), its = itemsOf(g), aws = awardsOf(g);
    const row = (n, s, v) => `<dt>${n}${s ? `<small>${s}</small>` : ''}</dt><dd>${v}</dd>`;
    const tip = s => (s || '').replace(/^−?\d点・/, '');
    return `<div class="in"><h2 id="sheet-title">得点表：${edName(g)}</h2><dl>
${its.filter(k => ITEMS[k].pt).map(k => row(ITEMS[k].n, '', ITEMS[k].div ? `${ITEMS[k].div}つで${ITEMS[k].pt}点` : ITEMS[k].pt + '点')).join('')}
${aws.map(k => row(awName(k), AWARDS[k].metro ? '' : tip(AWARDS[k].s), AWARDS[k].pt ? `${AWARDS[k].pt}点`.replace('-', '−') : '必要点＋1')).join('')}
<dt><b>勝利に必要な点数</b></dt><dd>${g.goal}点</dd></dl>
${c.note ? `<p>${c.note}</p>` : ''}
${g.harbor ? '<p class="note">港の主：港にある開拓地は1、都市は2と数え、先に3以上になった人が獲得します。上回った人が出ると移ります。</p>' : ''}
${aws.includes('road') ? `<p class="note">最長交易路${aws.includes('army') ? 'と最大騎士力' : ''}は、上回った人が出ると移り、同数では移りません。道が切れて持ち主がいなくなったら、「最長交易路」をもう一度押して外してください。</p>` : ''}
${g.solo ? '' : '<p class="note">点数入力画面のタブを長押しすると、その人に手番を移せます。間違えたら、点数一覧の「元に戻す」で戻せます。</p>'}
<button class="btn main" data-a="close">閉じる</button></div>`;
  }
};

const toastEl = $('#toast');
function endGame(g) { g.end = Date.now(); db.log.unshift(g); db.game = null; db.undo = []; shown = g; save(); go('result'); }
const focusKey = e => e && e.dataset && e.dataset.a ? `[data-a="${e.dataset.a}"]` + (e.dataset.k ? `[data-k="${e.dataset.k}"]` : '') + (e.dataset.i ? `[data-i="${e.dataset.i}"]` : '') + (e.dataset.d ? `[data-d="${e.dataset.d}"]` : '') : null;
function draw() {
  const solo = view === 'game' && db.game.solo;
  if (solo && !sel) sel = { t: 'edit', i: 0 };   // ソロは入力画面が常に表示される
  const dlg = $('#sheet'), top = dlg.scrollTop, fk = focusKey(document.activeElement), inDlg = dlg.contains(document.activeElement);
  $('#app').dataset.v = view; $('#app').innerHTML = views[view]();
  if (sel) { dlg.className = sel.t + (solo ? ' solo' : ''); const keep = dlg.contains(toastEl); dlg.innerHTML = sheets[sel.t](); if (keep) dlg.append(toastEl); if (!dlg.open) dlg.showModal(); else dlg.scrollTop = top; }
  else if (dlg.open) dlg.close();
  if (fk) { const el = (sel && inDlg ? dlg : $('#app')).querySelector(fk); if (el) el.focus({ preventScroll: true }); }
  wake();
}
function go(v) { view = v; sel = null; draw(); scrollTo(0, 0); }
let tt; function toast(m) { const t = toastEl;
  // モーダルの上に表示するため、開いているシートの中へ移す
  ($('#sheet').open ? $('#sheet') : document.body).append(t);
  t.textContent = m; void t.offsetWidth; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }

const on = {
  hide() { db.hide = !db.hide; save(); draw(); },
  next() { moveTurn(nextOf(db.game)); },
  move(d) { const a = db.setup.seats, i = a.findIndex(x => x.c === d.k), s = +d.d; let j = i + s; while (a[j] && !a[j].on) j += s;
    if (a[j]) { [a[i], a[j]] = [a[j], a[i]]; save(); draw(); } },
  askreset() { sel = { t: 'reset' }; draw(); },
  reset() { db.setup.goal = stdGoal(db.setup); if (db.setup.mode === 'solo') db.setup.solo = { c: 'red', name: '' }; else db.setup.seats = newSeats(); sel = null; save(); draw(); toast('設定をリセットしました'); },
  ed(d) { db.setup.ed = d.k; db.setup.goal = stdGoal(db.setup); save(); draw(); },
  harbor() { db.setup.harbor = !db.setup.harbor; db.setup.goal = stdGoal(db.setup); save(); draw(); },
  mode(d) { db.setup.mode = d.k; save(); draw(); },
  color(d) { db.setup.solo.c = d.k; save(); draw(); },
  out(d) { const g = db.game; g.out = d.k; g.winner = d.k === 'win' ? 0 : null; endGame(g); },
  seat(d) { const s = db.setup.seats[d.i]; s.on = !s.on; save(); draw(); },
  goal(d) { db.setup.goal += +d.d; save(); draw(); },
  start() {
    const solo = db.setup.mode === 'solo', me = db.setup.solo, o = pick(db.setup), st = scOf(o).st || [2, 0];
    const fresh = () => { const p = {}; itemsOf(o).forEach(k => { p[k] = 0; }); awardsOf(o).forEach(k => { if (!AWARDS[k].ex) p[k] = 0; }); p.settle = st[0]; p[upKey(o)] = st[1]; return p; };
    const ps = solo ? [{ c: me.c, name: soloName(me), named: true, ...fresh() }] : db.setup.seats.filter(s => s.on).map(s => { const n = s.name.trim(); return { c: s.c, name: n || CNAME[s.c], named: !!n, ...fresh() }; });
    if (new Set(ps.map(p => p.name)).size < ps.length) return toast('同じ名前があります。区別できる名前にしてください');
    db.game = { ...o, solo, turn: 0, goal: db.setup.goal, begin: Date.now(), ...Object.fromEntries(awardsOf(o).filter(k => AWARDS[k].ex).map(k => [k, null])), players: ps }; db.undo = []; save(); go('game');
  },
  open(d) { const fresh = !sel; sel = { t: 'edit', i: +d.i }; draw(); if (fresh) $('#sheet').scrollTop = 0; },
  inc(d) { act(sel.i, ITEMS[d.k].n + '＋1', d.k, g => rules.inc(g, sel.i, d.k)); }, dec(d) { act(sel.i, ITEMS[d.k].n + '−1', d.k, g => rules.dec(g, sel.i, d.k)); },
  up() { const g = db.game; act(sel.i, (edOf(g).conv || ['都市にする'])[0], 'up', g => rules.up(g, sel.i)); }, down() { act(sel.i, '開拓地に戻す', 'down', g => rules.down(g, sel.i)); },
  award(d) { act(sel.i, awName(d.k) + (has(db.game, sel.i, d.k) ? 'を外す' : ''), d.k, g => rules.award(g, sel.i, d.k)); },
  undo() { undo(); }, undoMine() { undo(sel.i); },
  help() { sel = { t: 'help' }; draw(); }, finish() { sel = { t: 'finish' }; draw(); },
  askquit() { sel = { t: 'quit' }; draw(); }, askdel() { sel = { t: 'del' }; draw(); },
  close() { sel = null; draw(); },
  win(d) { const g = db.game; g.winner = +d.i < 0 ? null : +d.i; endGame(g); },
  quit() { db.game = null; db.undo = []; save(); go('home'); },
  del() { db.log = db.log.filter(g => g !== shown); save(); go('history'); },
  show(d) { shown = db.log[d.i]; go('result'); },
  history() { go('history'); }, home() { go('home'); },
  async install() { const e = installEvt; installEvt = null; if (e) { e.prompt(); await e.userChoice; } draw(); }
};
/* ---- タブの長押しで手番を移す ---- */
let hold = null, swallow = false;   // swallow: 長押し成立後、指を離したときのクリックを無視する
const endHold = () => { if (hold) { clearTimeout(hold.timer); hold.el.classList.remove('hold'); hold = null; } };
document.addEventListener('pointerdown', e => {
  swallow = false; endHold();
  const el = e.target.closest('.tabs button'); if (!el || !e.isPrimary || e.button) return;
  el.classList.add('hold');
  hold = { el, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
    const i = +el.dataset.i, g = db.game; endHold(); swallow = true;
    if (i === g.turn) { sel = { t: 'edit', i }; draw(); return toast(`今は${g.players[i].name}の手番です`); }
    try { navigator.vibrate?.(30); } catch (e) {}
    toast(`${g.players[i].name}の手番に移しました`); moveTurn(i);
  }, 550) };
});
document.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 12) endHold(); });
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, endHold));
document.addEventListener('contextmenu', e => { if (e.target.closest('.tabs')) e.preventDefault(); });
document.addEventListener('click', e => { if (swallow) { swallow = false; if (e.detail) { e.stopImmediatePropagation(); e.preventDefault(); } } }, true);

document.addEventListener('click', e => {
  if (e.target === $('#sheet')) return on.close();
  const b = e.target.closest('[data-a]'); if (b && !b.disabled) on[b.dataset.a](b.dataset);
});
document.addEventListener('input', e => { const i = e.target.dataset.name; if (e.target.dataset.solo) { db.setup.solo.name = e.target.value; save(); } if (i !== undefined) { db.setup.seats[i].name = e.target.value; save(); } });
document.addEventListener('change', e => { if (e.target.dataset.sc) { db.setup.sc[db.setup.ed] = e.target.value; db.setup.goal = stdGoal(db.setup); save(); draw(); } });
$('#sheet').addEventListener('close', () => { document.body.append(toastEl); if (sel) { sel = null; draw(); } });
const redrawHome = () => { if (view === 'home' && !sel && !['INPUT', 'SELECT'].includes(document.activeElement?.tagName)) draw(); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; redrawHome(); });
addEventListener('appinstalled', () => { installEvt = null; redrawHome(); });

/* ---- 採点中は画面を消さない(対応端末のみ) ---- */
let lock = null, asking = false;
async function wake() {
  if (view !== 'game') { if (lock) { lock.release(); lock = null; } return; }
  if (lock || asking || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  asking = true;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) {}
  asking = false;
}
document.addEventListener('visibilitychange', wake);

/* ---- オフライン対応 ---- */
let swOK = false; try { swOK = !!navigator.serviceWorker; } catch (e) {}
if (swOK && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { offline = 'ok'; redrawHome(); })
    .catch(() => { offline = navigator.serviceWorker.controller ? 'ok' : 'no'; redrawHome(); });
} else offline = 'no';
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
draw();
