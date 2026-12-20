// リスニング L1〜L7
'use strict';

const LISTEN_SUBS = [
  { id: 'L1', name: 'L1 単語→意味', desc: '単語を聞いて日本語の意味を選ぶ', testList: true },
  { id: 'L2', name: 'L2 単語→簡体字', desc: '単語を聞いて簡体字を選ぶ', testList: true },
  { id: 'L3', name: 'L3 声調', desc: '単語を聞いて正しいピンイン（声調）を選ぶ', testList: true },
  { id: 'L4', name: 'L4 文→意味', desc: '例文を聞いて日本語訳を選ぶ', testList: false },
  { id: 'L5', name: 'L5 聞き比べ', desc: '似た音の2語のうち、どちらが読まれたか', testList: true },
  { id: 'L6', name: 'L6 会話', desc: 'スキットの1行の訳／会話全体を聞いて内容質問', testList: false },
  { id: 'L7', name: 'L7 穴埋め（チャレンジ①形式）', desc: '文を聞いて（　）に入る語を選ぶ', testList: false },
];
const SUB_NAME = Object.fromEntries(LISTEN_SUBS.map((s) => [s.id, s.name]));

// L5 の固定ペア（単語帳にない語は表示用にここだけで持つ）
const FIXED_PAIRS = [
  [
    { hanzi: '迟到', py: 'chídào', ja: '遅刻する', lesson: 14 },
    { hanzi: '知道', py: 'zhīdao', ja: '知っている', lesson: 3 },
  ],
  [
    { hanzi: '主意', py: 'zhǔyi', ja: '考え・アイデア', lesson: 16 },
    { hanzi: '注意', py: 'zhùyì', ja: '注意する', lesson: 16 },
  ],
  [
    { hanzi: '报纸', py: 'bàozhǐ', ja: '新聞', lesson: 8 },
    { hanzi: '报告', py: 'bàogào', ja: 'レポート', lesson: 12 },
  ],
  [
    { hanzi: '毕业', py: 'bìyè', ja: '卒業する', lesson: 15 },
    { hanzi: '作业', py: 'zuòyè', ja: '宿題', lesson: 11 },
  ],
  [
    { hanzi: '刚才', py: 'gāngcái', ja: 'さっき', lesson: 14 },
    { hanzi: '刚走', py: 'gāng zǒu', ja: '行ったばかり', lesson: 11 },
  ],
  [
    { hanzi: '米饭', py: 'mǐfàn', ja: 'ご飯（白いご飯）', lesson: 8 },
    { hanzi: '两米', py: 'liǎng mǐ', ja: '2メートル', lesson: 8 },
  ],
];

let L5_PAIRS = null;
function l5Pairs() {
  if (L5_PAIRS) return L5_PAIRS;
  const pairs = FIXED_PAIRS.map(([a, b]) => ({ a, b, fixed: true }));
  const seen = new Set(pairs.map((p) => [p.a.hanzi, p.b.hanzi].sort().join('|')));
  const groups = new Map();
  for (const w of DATA.words) {
    if (DATA.polyphone.has(w.hanzi) || /[~()]/.test(w.hanzi)) continue;
    const tones = Pinyin.tonesOf(w.seg);
    if (!tones.some((t) => t > 0)) continue;
    const k = Pinyin.toneless(w.py);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
  }
  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.hanzi === b.hanzi) continue;
        if (Pinyin.surface(Pinyin.tonesOf(a.seg)) === Pinyin.surface(Pinyin.tonesOf(b.seg))) continue;
        const key = [a.hanzi, b.hanzi].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({ a: { hanzi: a.hanzi, py: a.py, ja: a.ja, lesson: a.lesson, tts: wordTts(a) }, b: { hanzi: b.hanzi, py: b.py, ja: b.ja, lesson: b.lesson, tts: wordTts(b) }, fixed: false });
      }
    }
  }
  L5_PAIRS = pairs;
  return pairs;
}

function listenWordPool(cfg) {
  const lessons = new Set(cfg.lessons || ALL_LESSONS);
  const base = cfg.weakOnly ? DATA.allWordLike : cfg.testListOnly ? DATA.testList : DATA.words;
  return base.filter((w) => lessons.has(w.lesson) && !DATA.polyphone.has(w.hanzi));
}

function filterWeak(questions, cfg) {
  if (!cfg.weakOnly) return questions;
  const weak = Records.idsOf('listening');
  return questions.filter((q) => weak.has(q.mid));
}

/* L1〜L3：単語 */
function genListenWord(cfg, sub) {
  let pool = listenWordPool(cfg);
  if (sub === 'L3') {
    // 1音節の軽声（了・吗 など）は単独で読むと声調が変わるので除く
    pool = pool.filter((w) => {
      const tones = Pinyin.tonesOf(w.seg);
      if (['嗯', '欸', '哦', '啊', '喂', '呀'].includes(w.hanzi)) return false; // 感動詞は読み方が安定しない
      return !(tones.length === 1 && tones[0] === 0) && Pinyin.allToneVariants(w.seg, { audible: true }).one.length + Pinyin.allToneVariants(w.seg, { audible: true }).two.length >= 3;
    });
  }
  if (cfg.weakOnly) {
    const weak = Records.idsOf('listening');
    pool = pool.filter((w) => weak.has(`${sub}:${w.id}`));
  }
  const dir = sub === 'L1' ? 'audio>ja' : sub === 'L2' ? 'audio>hanzi' : 'audio>py';
  const out = [];
  for (const w of takeCount(shuffle(pool), cfg.count)) {
    const q = makeWordQuestion(w, dir, 'choice', {
      kind: 'listening',
      mid: `${sub}:${w.id}`,
      label: SUB_NAME[sub],
      distractorOpts: { toneOnly: sub === 'L3' },
    });
    if (q) out.push(q);
  }
  return out;
}

/* L4：文 → 意味 */
function genL4(cfg) {
  const lessons = new Set(cfg.lessons || ALL_LESSONS);
  const pool = DATA.sentences.filter((s) => lessons.has(s.lesson));
  let qs = pool.map((s) => ({ s }));
  if (cfg.weakOnly) {
    const weak = Records.idsOf('listening');
    qs = qs.filter((x) => weak.has(`L4:${x.s.id}`));
  }
  const out = [];
  for (const { s } of takeCount(shuffle(qs), cfg.count)) {
    const others = rankByLesson(
      s.lesson,
      DATA.sentences.filter((o) => o.id !== s.id),
      (o) => (o.src === s.src ? 0 : 1),
    ).map((o) => o.ja);
    const ds = collectDistinct(s.ja, others, 3, jaOverlap);
    if (ds.length < 3) continue;
    const { choices, answer } = makeChoices(s.ja, ds, 'ja');
    out.push({
      kind: 'listening',
      mid: `L4:${s.id}`,
      type: 'choice',
      label: SUB_NAME.L4,
      prompt: { listen: true, audio: ttsText(s.zh), revealAfter: [{ text: s.zh, lang: 'zh' }, { text: s.py, lang: 'py' }] },
      choices,
      answer,
      detail: { answerText: s.ja, answerLang: 'ja', zh: s.zh, py: s.py, ja: s.ja, audio: ttsText(s.zh), meta: `第${s.lesson}課` },
      summary: `🔊 ${s.zh}`,
    });
  }
  return out;
}

/* L5：聞き比べ */
function genL5(cfg) {
  const lessons = new Set(cfg.lessons || ALL_LESSONS);
  const testHanzi = new Set(DATA.testList.map((w) => w.hanzi));
  let pairs = l5Pairs().filter((p) => lessons.has(p.a.lesson) || lessons.has(p.b.lesson));
  if (cfg.testListOnly && !cfg.weakOnly) pairs = pairs.filter((p) => p.fixed || testHanzi.has(p.a.hanzi) || testHanzi.has(p.b.hanzi));
  const pairKey = (p) => `L5:${p.a.hanzi}|${p.b.hanzi}`;
  if (cfg.weakOnly) {
    const weak = Records.idsOf('listening');
    pairs = pairs.filter((p) => weak.has(pairKey(p)));
  }
  return takeCount(shuffle(pairs), cfg.count).map((p) => {
    const [target, other] = Math.random() < 0.5 ? [p.a, p.b] : [p.b, p.a];
    const ca = { text: p.a.hanzi, lang: 'zh', sub: p.a.py };
    const cb = { text: p.b.hanzi, lang: 'zh', sub: p.b.py };
    const choices = shuffle([ca, cb]);
    const audio = target.tts || ttsText(target.hanzi);
    return {
      kind: 'listening',
      mid: pairKey(p),
      type: 'choice',
      label: SUB_NAME.L5,
      prompt: { listen: true, audio, question: 'どちらが読まれましたか。' },
      choices,
      answer: choices.findIndex((c) => c.text === target.hanzi),
      detail: {
        answerText: `${target.hanzi}（${target.py}）`,
        answerLang: 'zh',
        zh: target.hanzi,
        py: target.py,
        ja: target.ja,
        audio,
        lines: [{ label: 'もう一方の語（聞き比べ）', zh: other.hanzi, py: other.py, ja: other.ja, audio: other.tts || ttsText(other.hanzi) }],
      },
      summary: `🔊 ${target.hanzi} ／ ${other.hanzi}`,
    };
  });
}

/* L6：会話 */
function skitLines(lesson) {
  return (DATA.skits[String(lesson)] || []).map((l, i) => ({ ...l, i, lesson, audio: l.tts || ttsText(l.zh), pitch: speakerPitch(l.speaker) }));
}
function genL6(cfg) {
  const lessons = (cfg.lessons || ALL_LESSONS).filter((l) => DATA.skits[String(l)]);
  const mode = cfg.l6Mode || 'mix';
  let qs = [];
  if (mode !== 'content') {
    for (const lesson of lessons) {
      const lines = skitLines(lesson);
      for (const l of lines) {
        const others = shuffle(lines.filter((o) => o.i !== l.i).map((o) => o.ja));
        const far = rankByLesson(
          lesson,
          lessons.filter((x) => x !== lesson).flatMap((x) => skitLines(x)),
          null,
        ).map((o) => o.ja);
        const ds = collectDistinct(l.ja, [...others, ...far], 3, jaOverlap);
        if (ds.length < 3) continue;
        const { choices, answer } = makeChoices(l.ja, ds, 'ja');
        qs.push({
          kind: 'listening',
          mid: `L6:${lesson}:${l.i}`,
          type: 'choice',
          label: `${SUB_NAME.L6}（第${lesson}課・1行）`,
          prompt: { listen: true, audio: l.audio, pitch: l.pitch, revealAfter: [{ text: l.zh, lang: 'zh', speaker: l.speaker }, { text: l.py, lang: 'py' }] },
          choices,
          answer,
          detail: { answerText: l.ja, answerLang: 'ja', zh: l.zh, py: l.py, ja: l.ja, audio: l.audio, meta: `第${lesson}課 スキット ${l.i + 1}行目（${l.speaker}）` },
          summary: `🔊 ${l.zh}`,
        });
      }
    }
  }
  if (mode !== 'line') {
    for (const sq of DATA.sq.filter((x) => lessons.includes(x.lesson))) {
      const lines = skitLines(sq.lesson);
      const ev = lines[sq.lineIndex];
      const correctText = sq.choices[sq.answer];
      const choices = sq.choices.map((t) => ({ text: t, lang: 'ja' }));
      const order = shuffle(choices);
      qs.push({
        kind: 'listening',
        mid: `L6q:${sq.id}`,
        type: 'choice',
        label: `${SUB_NAME.L6}（第${sq.lesson}課・内容質問）`,
        prompt: { listen: true, audioSeq: lines.map((l) => ({ text: l.audio, pitch: l.pitch })), question: sq.prompt },
        choices: order,
        answer: order.findIndex((c) => c.text === correctText),
        detail: {
          answerText: correctText,
          answerLang: 'ja',
          explanation: sq.explanation,
          lines: ev ? [{ label: `根拠：${sq.lineIndex + 1}行目`, speaker: ev.speaker, zh: ev.zh, py: ev.py, ja: ev.ja, audio: ev.audio, pitch: ev.pitch }] : [],
          meta: `第${sq.lesson}課 スキット`,
        },
        summary: sq.prompt,
      });
    }
  }
  qs = filterWeak(qs, cfg);
  return takeCount(shuffle(qs), cfg.count);
}

/* L7：穴埋め（チャレンジ①形式） */
const PARTICLES_ZH = new Set(['了', '吗', '呢', '吧', '的', '啊', '呀', '着', '过', '得', '嗯', '哦', '欸', '个']);
const PARTICLES_PY = new Set(['le', 'ma', 'ne', 'ba', 'de', 'a', 'ya', 'zhe', 'guo', 'ge']);
let VOCAB_BY_HANZI = null;
function vocabByHanzi() {
  if (VOCAB_BY_HANZI) return VOCAB_BY_HANZI;
  VOCAB_BY_HANZI = new Map();
  for (const w of DATA.words) {
    if (/[~()]/.test(w.hanzi)) continue;
    if (!VOCAB_BY_HANZI.has(w.hanzi)) VOCAB_BY_HANZI.set(w.hanzi, []);
    VOCAB_BY_HANZI.get(w.hanzi).push(w);
  }
  return VOCAB_BY_HANZI;
}
// 文中の単語帳の語を最長一致で探す
function findVocabSpans(text) {
  const map = vocabByHanzi();
  const spans = [];
  let i = 0;
  while (i < text.length) {
    let found = 0;
    for (let len = Math.min(7, text.length - i); len >= 1; len--) {
      if (map.has(text.substr(i, len))) {
        found = len;
        break;
      }
    }
    if (found) {
      spans.push({ start: i, len: found, word: text.substr(i, found), entries: map.get(text.substr(i, found)) });
      i += found;
    } else i++;
  }
  return spans;
}
function l7Material(cfg) {
  const lessons = new Set(cfg.lessons || ALL_LESSONS);
  const out = DATA.sentences.filter((s) => lessons.has(s.lesson)).map((s) => ({ ...s }));
  for (const lesson of Object.keys(DATA.skits)) {
    if (!lessons.has(+lesson)) continue;
    for (const l of skitLines(+lesson)) {
      if (l.tts) continue; // 日本語や数字を含む行は除く
      out.push({ id: `sk:${lesson}:${l.i}`, lesson: +lesson, zh: l.zh, py: l.py, ja: l.ja, src: 'skit', pitch: l.pitch });
    }
  }
  return out.filter((s) => s.zh.length >= 3 && !/[()（）—《]/.test(s.zh) && !/[()]/.test(s.py));
}
function capitalizeLike(model, s) {
  if (/^[A-ZĀÁǍÀĒÉĚÈŌÓǑÒ]/.test(model)) return s.charAt(0).toUpperCase() + s.slice(1);
  return s;
}
function l7Pinyin(s) {
  const tokens = s.py.split(/\s+/);
  const cands = [];
  tokens.forEach((tok, idx) => {
    const m = tok.match(/^([“"‘(]*)(.*?)([.,?!;:。，？！、”"’)…—]*)$/);
    if (!m) return;
    const core = m[2];
    if (!core || /[^A-Za-zü\u00C0-\u024F\u1E00-\u1EFF\u0300-\u036f']/.test(core)) return;
    if (!/[\u0300\u0301\u0304\u030C]/.test(core.normalize('NFD'))) return; // 軽声だけの語（助詞など）は除く
    if (PARTICLES_PY.has(Pinyin.toneless(core))) return;
    cands.push({ idx, core, pre: m[1], post: m[3] });
  });
  if (!cands.length) return null;
  const c = sample(cands);
  const tone = Pinyin.wordToneVariants(c.core, 2);
  const lessonWords = rankByLesson(
    s.lesson,
    DATA.words.filter((w) => !/[\s~()']/.test(w.py) && /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/.test(w.py)),
    (w) => (Math.abs(Pinyin.tonesOf(w.seg).length - c.core.length / 3) < 1 ? 0 : 1),
  ).map((w) => capitalizeLike(c.core, w.py));
  const conflict = (x, y) => Pinyin.key(x) === Pinyin.key(y);
  const ds = collectDistinct(c.core, [...tone, ...lessonWords], 3, conflict);
  if (ds.length < 3) return null;
  const cloze = tokens.map((t, i) => (i === c.idx ? `${c.pre}（　　）${c.post}` : t)).join(' ');
  const { choices, answer } = makeChoices(c.core, ds, 'py');
  return { cloze, clozeLang: 'py', choices, answer, answerText: c.core, answerLang: 'py' };
}
function l7Hanzi(s) {
  const spans = findVocabSpans(s.zh).filter((sp) => !PARTICLES_ZH.has(sp.word));
  if (!spans.length) return null;
  const long = spans.filter((sp) => sp.len >= 2);
  const sp = sample(long.length ? long : spans);
  const readings = new Set(sp.entries.map((e) => Pinyin.toneless(e.py)));
  const cands = rankByLesson(
    s.lesson,
    DATA.words.filter((w) => w.hanzi.length === sp.len && w.hanzi !== sp.word && !/[~()]/.test(w.hanzi) && !readings.has(Pinyin.toneless(w.py))),
    null,
  ).map((w) => w.hanzi);
  const ds = collectDistinct(sp.word, cands, 3, sameText);
  if (ds.length < 3) return null;
  const cloze = s.zh.slice(0, sp.start) + '（　）' + s.zh.slice(sp.start + sp.len);
  const { choices, answer } = makeChoices(sp.word, ds, 'zh');
  return { cloze, clozeLang: 'zh', choices, answer, answerText: sp.word, answerLang: 'zh' };
}
function genL7(cfg) {
  let pool = l7Material(cfg);
  if (cfg.weakOnly) {
    const weak = Records.idsOf('listening');
    pool = pool.filter((s) => weak.has(`L7:${s.id}`));
  }
  const out = [];
  const n = cfg.count && cfg.count > 0 ? cfg.count : pool.length;
  for (const s of shuffle(pool)) {
    if (out.length >= n) break;
    let ver = cfg.l7Mode === 'py' ? 'py' : cfg.l7Mode === 'zh' ? 'zh' : s.lesson <= 10 ? 'py' : 'zh';
    if (ver === 'py' && !s.py) ver = 'zh';
    const r = ver === 'py' ? l7Pinyin(s) || l7Hanzi(s) : l7Hanzi(s) || (s.py ? l7Pinyin(s) : null);
    if (!r) continue;
    const audio = ttsText(s.zh);
    out.push({
      kind: 'listening',
      mid: `L7:${s.id}`,
      type: 'choice',
      label: `${SUB_NAME.L7}（${r.clozeLang === 'py' ? 'ピンイン' : '簡体字'}）`,
      prompt: { listen: true, audio, pitch: s.pitch, sub: [{ text: r.cloze, lang: r.clozeLang }], question: '（　）に入る語を選んでください。' },
      choices: r.choices,
      answer: r.answer,
      detail: { answerText: r.answerText, answerLang: r.answerLang, zh: s.zh, py: s.py, ja: s.ja, audio, meta: `第${s.lesson}課` },
      summary: r.cloze,
    });
  }
  return out;
}

Generators.listening = (cfg) => {
  const sub = cfg.sub || 'L1';
  let questions = [];
  if (sub === 'L1' || sub === 'L2' || sub === 'L3') questions = genListenWord(cfg, sub);
  else if (sub === 'L4') questions = genL4(cfg);
  else if (sub === 'L5') questions = genL5(cfg);
  else if (sub === 'L6') questions = genL6(cfg);
  else if (sub === 'L7') questions = genL7(cfg);
  let empty = '出題できる問題がありません。範囲を見直してください。';
  if (cfg.weakOnly) empty = 'このモードの苦手（間違いノート）はありません。';
  else if (sub === 'L6') empty = 'スキットは第1課と第6〜16課にあります。範囲を見直してください。';
  else if (cfg.testListOnly && LISTEN_SUBS.find((s) => s.id === sub).testList) empty = '単語テスト一覧表は第8〜16課です。範囲に第8〜16課を入れてください。';
  return { title: SUB_NAME[sub], questions, empty };
};

/* ---------- リスニングタブの画面 ---------- */
function renderListeningTab(root) {
  const L = settings.listening;
  root.appendChild(h('h2', null, 'リスニング'));
  if (TTS.missingVoice()) root.appendChild(voiceHelp());
  const subBox = h('div', { class: 'sub-list' });
  const extra = h('div');
  const rangeBox = h('div');
  const draw = () => {
    subBox.innerHTML = '';
    for (const s of LISTEN_SUBS) {
      const on = L.sub === s.id;
      subBox.appendChild(
        h(
          'button',
          {
            class: 'sub-item' + (on ? ' on' : ''),
            type: 'button',
            'aria-pressed': on ? 'true' : 'false',
            onclick: () => {
              L.sub = s.id;
              saveSettings();
              draw();
            },
          },
          h('strong', null, s.name),
          h('span', { class: 'muted small' }, s.desc),
        ),
      );
    }
    rangeBox.innerHTML = '';
    const sub = LISTEN_SUBS.find((s) => s.id === L.sub);
    rangeBox.appendChild(rangePanel({ testListKey: sub.testList ? 'listening' : null }));
    extra.innerHTML = '';
    if (L.sub === 'L6') {
      extra.appendChild(
        h(
          'section',
          { class: 'card' },
          h('h3', null, '会話の問題'),
          segmented(
            [
              ['mix', 'まぜる'],
              ['line', '1行ずつ（訳）'],
              ['content', '会話全体→質問'],
            ],
            L.l6Mode,
            (v) => {
              L.l6Mode = v;
              saveSettings();
            },
          ),
        ),
      );
    }
    if (L.sub === 'L7') {
      extra.appendChild(
        h(
          'section',
          { class: 'card' },
          h('h3', null, '穴埋めの表示'),
          segmented(
            [
              ['auto', '課に合わせる'],
              ['py', 'ピンイン'],
              ['zh', '簡体字'],
            ],
            L.l7Mode,
            (v) => {
              L.l7Mode = v;
              saveSettings();
            },
          ),
          h('p', { class: 'muted small' }, '「課に合わせる」：第1〜10課はピンイン、第11〜16課は簡体字（教科書のチャレンジと同じ）。'),
        ),
      );
    }
  };
  draw();
  root.appendChild(h('section', { class: 'card' }, h('h3', null, 'モード'), subBox));
  root.appendChild(rangeBox);
  root.appendChild(extra);
  root.appendChild(h('p', { class: 'muted small' }, '答えるまで文字は表示されません。問題が出ると自動で1回読み上げます。'));
  root.appendChild(
    h(
      'button',
      {
        class: 'btn-primary btn-start',
        type: 'button',
        onclick: () => startQuiz('listening', listeningConfig()),
      },
      '開始',
    ),
  );
}
function listeningConfig() {
  const L = settings.listening;
  return { sub: L.sub, lessons: settings.lessons.slice(), count: settings.count, weakOnly: settings.weakOnly, testListOnly: L.testListOnly, l6Mode: L.l6Mode, l7Mode: L.l7Mode };
}
