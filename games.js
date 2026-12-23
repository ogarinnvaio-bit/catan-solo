'use strict';
/* ==== 版ごとの採点ルール。点数や項目を変えたいときは、このファイルだけ直す ====
   ITEMS : ＋−で数える項目  pt=1つの点数 / div=いくつで1点か / max=1人の上限 / cl=色
   AWARDS: 押して付け外しする項目  ex=持てるのは1人だけ / goal=必要な勝利点に足す数 / short=狭いときの印
   版    : A=左側 B=右側に並べる枠。文字列=ITEMS、配列=AWARDS、'conv'=都市化ボタン */
const ITEMS = {
  settle: { n: '開拓地', ic: 'house', pt: 1, max: 5, cl: 'a1' },
  city: { n: '都市', ic: 'city', pt: 2, max: 4, cl: 'a3' },
  port: { n: '開拓港', ic: 'city', pt: 2, max: 4, cl: 'a3' },
  knight: { n: '使った騎士', ic: 'knight', pt: 0, cl: 'b1', s: '最多の人を自動判定' },
  vp: { n: '勝利点カード', ic: 'card', pt: 1, cl: 'b2', s: '1点・公開したら入力' },
  chip: { n: '得点チップ', ic: 'chip', pt: 1, cl: 'x1', s: 'シナリオの特別点 各1点' },
  cloth: { n: '布地', ic: 'crate', pt: 1, div: 2, cl: 'x1', s: '2枚ごとに1点' },
  level: { n: '名跡の段階', ic: 'flag', pt: 0, max: 4, cl: 'x2', s: '得点なし・4段階で勝利' },
  def: { n: '防衛カード', ic: 'knight', pt: 1, cl: 'b1', s: 'カタンの守護者 各1点' },
  prog: { n: '進歩カード', ic: 'card', pt: 1, cl: 'b2', s: '印刷機・憲法 各1点' },
  camel: { n: 'ラクダの間', ic: 'flag', pt: 1, cl: 'x1', s: '2頭に挟まれた建物 各1点' },
  pris: { n: '捕虜の蛮族', ic: 'knight', pt: 1, div: 2, cl: 'x1', s: '2体ごとに1点' },
  deliv: { n: '届けた商品', ic: 'crate', pt: 1, cl: 'x1', s: '1個につき1点' },
  mPir: { n: '海賊の任務', ic: 'knight', pt: 1, cl: 'b1', s: '任務ボードの点数' },
  mFish: { n: '魚の任務', ic: 'fish', pt: 1, cl: 'x1', s: '任務ボードの点数' },
  mSpice: { n: '香辛料の任務', ic: 'crate', pt: 1, cl: 'x2', s: '任務ボードの点数' }
};
const AWARDS = {
  road: { n: '最長交易路', b: '交易路', short: '路', pt: 2, ex: 1, s: '2点・5本以上で最長' },
  army: { n: '最大騎士力', b: '騎士力', short: '騎', pt: 2, ex: 1, s: '2点・3枚以上で最多' },
  boot: { n: 'ボロ靴', b: 'ボロ靴', short: '靴', pt: 0, ex: 1, goal: 1, s: '勝利に＋1点必要' },
  rich: { n: '最も裕福', b: '裕福', short: '富', pt: 1, ex: 1, s: '1点・コイン最多' },
  poor: { n: '貧しい', b: '貧しい', short: '貧', pt: -2, s: '−2点・コイン最少' },
  hm: { n: '港の主', b: '港の主', short: '港', pt: 2, ex: 1, s: '2点・港の点が最多' },
  train: { n: '荷車の強化', b: '荷車', short: '車', pt: 1, s: '1点・最終段階' },
  fort: { n: '要塞を奪還', b: '要塞', short: '塞', pt: 1, s: '1点・勝利に必須' },
  mT: { n: '交易', b: '交易', short: '交', pt: 2, ex: 1, col: 'メトロ', metro: 1, s: 'メトロポリス' },
  mP: { n: '政治', b: '政治', short: '政', pt: 2, ex: 1, col: 'メトロ', metro: 1, s: 'メトロポリス' },
  mS: { n: '科学', b: '科学', short: '科', pt: 2, ex: 1, col: 'メトロ', metro: 1, s: 'メトロポリス' },
  merchant: { n: '商人', b: '商人', short: '商', pt: 1, ex: 1, s: '1点・コマの持ち主' },
  lPir: { n: '海賊 首位', b: '海賊', short: '海', pt: 1, ex: 1, s: '1点・先頭の人' },
  lFish: { n: '魚 首位', b: '魚', short: '魚', pt: 1, ex: 1, s: '1点・先頭の人' },
  lSpice: { n: '香辛料 首位', b: '香辛料', short: '香', pt: 1, ex: 1, s: '1点・先頭の人' }
};
const BA = ['settle', 'conv', 'city'], RA = ['road', 'army'];
const DECKS = { small: { knight: 14, vp: 5 }, big: { knight: 20, vp: 5 } };   // 山札の枚数(全員の合計)
const TRADE = { small: { knight: 16, vp: 3 }, big: {} };                       // 商人と蛮族シナリオの山札
const EDITIONS = {
  base: { n: '通常版', min: 3, sc: {
    std: { goal: 10, A: BA, B: ['knight', 'vp', RA] } } },
  sea: { n: '航海者版', min: 3, sc: {
    s1: { n: '新しい岸辺へ', goal: 14, A: BA, B: ['knight', 'vp', 'chip', RA], note: '小島それぞれに最初の開拓地を建てると、得点チップ2枚（2点）です。' },
    s2: { n: '四つの島', goal: 13, A: BA, B: ['knight', 'vp', 'chip', RA], note: '初期配置にない島へ最初の開拓地を建てると、島ごとに得点チップ2枚（2点）です。' },
    s3: { n: 'オセアニア（霧の島）', goal: 12, A: BA, B: ['knight', 'vp', RA], note: '得点チップは使いません。' },
    s4: { n: '砂漠を越えて', goal: 14, A: BA, B: ['knight', 'vp', 'chip', RA], note: '砂漠の向こうや小島へ最初の開拓地を建てると、場所ごとに得点チップ2枚（2点）です。' },
    s5: { n: '忘れられた一族', goal: 13, A: BA, B: ['knight', 'vp', 'chip', RA], note: '小島のチップは、船でたどり着いて受け取ると1枚1点です。' },
    s6: { n: 'カタンの布地', goal: 14, st: [3, 0], A: BA, B: ['knight', 'vp', 'cloth', ['army']], note: '布地は2枚ごとに1点で、余りは0点です。最長交易路の得点はありません。布地の残る村が3つ以下になったときも終了し、得点の多い人の勝ちです（同点なら布地の多い人）。' },
    s7: { n: '海賊島', goal: 10, st: [3, 0], A: ['settle', 'city'], B: ['conv', ['fort']], win: (g, i, ok) => ok && !!g.players[i].fort, note: '自分の色の要塞を奪還し、さらに10点以上で勝利です。最長交易路・最大騎士力・勝利点カードの得点はありません。' },
    s8: { n: 'カタンの名跡', goal: 10, A: [...BA, 'level'], B: ['knight', 'vp', 'chip', RA],
      win: (g, i, ok) => g.players[i].level >= 4 || (ok && g.players.every((p, n) => n === i || p.level < g.players[i].level)),
      note: '名跡を4段階まで完成させるか、10点以上で建設の段階が誰よりも進んでいれば勝利です。小島に開拓地を建てると得点チップ1枚（1点）です。' },
    s9: { n: '新たな世界', goal: 12, A: BA, B: ['knight', 'vp', 'chip', RA], note: '初期配置にない島へ開拓地を建てると、1人1枚まで得点チップ（1点）です。' } } },
  ck: { n: '都市と騎士版', min: 3, sc: {
    std: { goal: 13, st: [1, 1], A: [...BA, ['mT', 'mP', 'mS']], B: ['def', 'prog', ['merchant', 'road']],
      note: '開拓地1つと都市1つ（3点）から始まります。メトロポリスは都市の2点に加えて2点です。蛮族に負けて都市が壊されたら「開拓地に戻す」を押してください。最大騎士力と発展カードは使いません。' } } },
  tb: { n: '商人と蛮族版', min: 2, harbor: 1, sc: {
    t1: { n: 'カタンの漁師', goal: 10, A: BA, B: ['knight', 'vp', ['road', 'army', 'boot']], note: 'ボロ靴を持っている人は、勝利に必要な点数が1点増えます。' },
    t2: { n: 'カタンの川', goal: 10, A: BA, B: ['knight', 'vp', RA, ['rich', 'poor']], note: 'コインが単独で最多の人は1点、最少の人は−2点です。最少は複数人に付くことがあります。' },
    t3: { n: '隊商（キャラバン）', goal: 12, A: BA, B: ['knight', 'vp', 'camel', RA], note: '2頭のラクダに挟まれた開拓地・都市は、1つにつき1点追加です。' },
    t4: { n: '蛮族の襲来', goal: 12, st: [1, 1], A: BA, B: ['pris', ['road']], note: '開拓地1つと都市1つ（3点）から始まります。蛮族に占領された建物は0点なので、占領中は−で減らし、解放されたら＋で戻してください。最大騎士力と勝利点カードは使いません。' },
    t5: { n: '商人と蛮族', goal: 13, st: [1, 1], deck: TRADE, A: BA, B: ['knight', 'vp', 'deliv', ['army', 'train']], note: '開拓地1つと都市1つ（3点）から始まります。荷車を最後の段階まで強化すると1点です。最長交易路は使いません。' } } },
  ep: { n: '探検者と海賊版', min: 2, up: 'port', conv: ['開拓港にする', '開拓地に戻す'], sc: {
    e1: { n: '1 新天地の発見（任務なし）', goal: 8, st: [1, 1], A: ['settle', 'port'], B: ['conv'], note: '' },
    e2: { n: '2 海賊のねぐら', goal: 12, st: [1, 1], A: ['settle', 'conv', 'port'], B: ['mPir', ['lPir']] },
    e3: { n: '3 海賊＋魚', goal: 15, st: [1, 1], A: ['settle', 'conv', 'port'], B: ['mPir', 'mFish', ['lPir', 'lFish']] },
    e4: { n: '4 魚＋香辛料', goal: 15, st: [1, 1], A: ['settle', 'conv', 'port'], B: ['mFish', 'mSpice', ['lFish', 'lSpice']] },
    e5: { n: '5 探検者と海賊（全任務）', goal: 17, st: [1, 1], A: ['settle', 'conv', 'port'], B: ['mPir', 'mFish', 'mSpice', ['lPir', 'lFish', 'lSpice']] } } }
};
const EP_NOTE = '開拓地1つと開拓港1つ（3点）から始まります。都市・最長交易路・最大騎士力・発展カードは使いません。';
for (const s of Object.values(EDITIONS.ep.sc)) s.note = EP_NOTE + (s.B[0] === 'conv' ? '' : '任務の点は、任務ボードで自分のコマの横に書かれた点数をそのまま入れます。各任務で最も先に進んだ人は、さらに1点です（同じマスなら先に着いた人）。');
