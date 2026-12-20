// 単語ランダム出題（と、リスニングの単語問題で使う共通の問題づくり）
'use strict';

const FIELD_LABEL = { hanzi: '簡体字', py: 'ピンイン', ja: '日本語', audio: '音声' };
const FIELD_LANG = { hanzi: 'zh', py: 'py', ja: 'ja' };
const ALL_DIRS = [];
for (const f of ['hanzi', 'py', 'ja', 'audio']) for (const t of ['hanzi', 'py', 'ja']) if (f !== t) ALL_DIRS.push(`${f}>${t}`);

function wordField(w, f) {
  return f === 'hanzi' ? w.hanzi : f === 'py' ? w.py : w.ja;
}
// 問題側から見て区別がつかない（＝ダミーにすると正解が2つになる）
function samePrompt(a, b, from) {
  if (from === 'hanzi') return a.hanzi === b.hanzi;
  if (from === 'py') return Pinyin.key(a.py) === Pinyin.key(b.py);
  if (from === 'audio') return Pinyin.key(a.py) === Pinyin.key(b.py) || a.hanzi === b.hanzi || wordTts(a) === wordTts(b);
  if (from === 'ja') return jaOverlap(a.ja, b.ja);
  return false;
}
function answerConflict(to) {
  if (to === 'ja') return jaOverlap;
  if (to === 'py') return (x, y) => Pinyin.key(x) === Pinyin.key(y);
  return sameText;
}
function similarSound(a, b) {
  const ta = Pinyin.toneless(a.py);
  const tb = Pinyin.toneless(b.py);
  if (ta === tb) return true;
  const fa = Pinyin.tokenize(a.seg).find((t) => t.syl);
  const fb = Pinyin.tokenize(b.seg).find((t) => t.syl);
  return !!(fa && fb && Pinyin.toneless(fa.text) === Pinyin.toneless(fb.text));
}

// 単語1語から4択の選択肢を作る
// opts.toneOnly：ピンインの選択肢を全部「声調違い」にする（リスニング L3）
function wordDistractors(w, from, to, opts = {}) {
  const ans = wordField(w, to);
  const conflict = answerConflict(to);
  const cands = DATA.allWordLike.filter((d) => d.id !== w.id && !samePrompt(w, d, from) && !conflict(ans, wordField(d, to)));
  if (to === 'py') {
    // 声調違いが、問題から見て別の正解（同じ字の別の読みなど）にならないようにする
    const validVariant = (v) => !DATA.allWordLike.some((x) => Pinyin.key(x.py) === Pinyin.key(v) && samePrompt(w, x, from));
    const variants = Pinyin.toneVariants(w.seg, 6, Math.random, { audible: from === 'audio' }).filter(validVariant);
    const nTone = opts.toneOnly ? 3 : 1 + Math.floor(Math.random() * 2);
    const tone = variants.slice(0, nTone);
    const others = rankByLesson(w.lesson, cands, (d) => (Pinyin.tokenize(d.seg).filter((t) => t.syl).length === Pinyin.tokenize(w.seg).filter((t) => t.syl).length ? 0 : 1)).map((d) => d.py);
    return collectDistinct(ans, [...tone, ...(opts.toneOnly ? variants.slice(nTone) : []), ...others], 3, conflict);
  }
  let pref = null;
  if (to === 'hanzi') pref = (d) => (d.hanzi.length === w.hanzi.length ? 0 : 3) + (similarSound(w, d) ? 0 : 1);
  if (to === 'ja') pref = (d) => (d.src === w.src ? 0 : 1);
  const ranked = rankByLesson(w.lesson, cands, pref).map((d) => wordField(d, to));
  return collectDistinct(ans, ranked, 3, conflict);
}

function wordDetail(w, to) {
  return {
    answerText: to ? wordField(w, to) : null,
    answerLang: to ? FIELD_LANG[to] : null,
    zh: w.hanzi,
    py: w.py,
    ja: w.ja,
    audio: wordTts(w),
    meta: `第${w.lesson}課` + (w.src === 'test' ? '・単語テスト一覧表' : ''),
  };
}

function wordPrompt(w, from) {
  if (from === 'audio') return { listen: true, audio: wordTts(w), revealAfter: [{ text: w.hanzi, lang: 'zh' }, { text: w.py, lang: 'py' }] };
  return { big: { text: wordField(w, from), lang: FIELD_LANG[from] } };
}

// 単語の問題（kind, mid, label は呼び出し側で上書きできる）
function makeWordQuestion(w, dir, mode, extra = {}) {
  const [from, to] = dir.split('>');
  const base = {
    kind: 'word',
    mid: w.id,
    label: `単語 ${FIELD_LABEL[from]}→${FIELD_LABEL[to]}`,
    prompt: wordPrompt(w, from),
    detail: wordDetail(w, to),
    summary: from === 'audio' ? `🔊 ${w.hanzi}（${w.py}）` : `${wordField(w, from)} → ${wordField(w, to)}`,
    ...extra,
  };
  if (mode === 'self') return { ...base, type: 'self' };
  const ds = wordDistractors(w, from, to, extra.distractorOpts || {});
  if (ds.length < 3) return null;
  const { choices, answer } = makeChoices(wordField(w, to), ds, FIELD_LANG[to]);
  const q = { ...base, type: 'choice', choices, answer };
  delete q.distractorOpts;
  return q;
}

// 「残り2つを両方答える」：問題に出すもの → 答える2つ（この順に聞く）
const BOTH_FROM = ['hanzi', 'py', 'ja', 'audio'];
const BOTH_TARGETS = { hanzi: ['py', 'ja'], py: ['hanzi', 'ja'], ja: ['hanzi', 'py'], audio: ['hanzi', 'ja'] };
function makeWordBothQuestion(w, from, mode) {
  const targets = BOTH_TARGETS[from];
  const base = {
    kind: 'word',
    mid: w.id,
    label: `単語 ${FIELD_LABEL[from]}→${targets.map((t) => FIELD_LABEL[t]).join('＋')}`,
    prompt: wordPrompt(w, from),
    detail: wordDetail(w, null),
    summary: (from === 'audio' ? `🔊 ${w.hanzi}` : wordField(w, from)) + ' → ' + targets.map((t) => wordField(w, t)).join(' ／ '),
  };
  if (mode === 'self') return { ...base, type: 'self' };
  const steps = [];
  for (const to of targets) {
    const ds = wordDistractors(w, from, to);
    if (ds.length < 3) return null;
    const { choices, answer } = makeChoices(wordField(w, to), ds, FIELD_LANG[to]);
    steps.push({ to, title: `${FIELD_LABEL[to]}は？`, choices, answer });
  }
  return { ...base, type: 'multi', steps };
}

function vocabPool(cfg) {
  const lessons = new Set(cfg.lessons || ALL_LESSONS);
  let pool = (cfg.testListOnly ? DATA.testList : DATA.words).filter((w) => lessons.has(w.lesson));
  if (cfg.weakOnly) {
    const weak = Records.idsOf('word');
    pool = DATA.allWordLike.filter((w) => weak.has(w.id) && lessons.has(w.lesson));
  }
  return pool;
}

Generators.vocab = (cfg) => {
  const pool = vocabPool(cfg);
  const dirs = (cfg.dirs && cfg.dirs.length ? cfg.dirs : ['hanzi>ja']).filter((d) => ALL_DIRS.includes(d));
  const picked = takeCount(shuffle(pool), cfg.count);
  const questions = [];
  if (cfg.style === 'both') {
    const froms = (cfg.bothFrom && cfg.bothFrom.length ? cfg.bothFrom : ['hanzi', 'py', 'ja']).filter((f) => BOTH_FROM.includes(f));
    for (const w of picked) {
      let options = DATA.polyphone.has(w.hanzi) ? froms.filter((f) => f !== 'audio') : froms; // 多音字は音声で出さない
      if (!options.length) options = ['hanzi'];
      const q = makeWordBothQuestion(w, sample(options), cfg.answerMode === 'self' ? 'self' : 'choice');
      if (q) questions.push(q);
    }
  }
  for (const w of cfg.style === 'both' ? [] : picked) {
    let options = dirs;
    if (DATA.polyphone.has(w.hanzi)) options = dirs.filter((d) => !d.startsWith('audio')); // 多音字は音声で出さない
    if (!options.length) options = ['hanzi>ja'];
    const q = makeWordQuestion(w, sample(options), cfg.answerMode === 'self' ? 'self' : 'choice');
    if (q) questions.push(q);
  }
  let empty = '出題できる単語がありません。範囲を見直してください。';
  if (cfg.weakOnly) empty = '苦手（間違いノート）の単語はありません。';
  else if (cfg.testListOnly && !pool.length) empty = '単語テスト一覧表は第8〜16課です。範囲に第8〜16課を入れてください。';
  return { title: '単語', questions, empty };
};

/* ---------- 単語タブの画面 ---------- */
function renderVocabTab(root) {
  const v = settings.vocab;
  root.appendChild(h('h2', null, '単語ランダム'));
  root.appendChild(rangePanel({ testListKey: 'vocab' }));

  const styleCard = h(
    'section',
    { class: 'card' },
    h('h3', null, '出題の形式'),
    segmented(
      [
        ['single', '1つ答える'],
        ['both', '残り2つを両方答える'],
      ],
      v.style,
      (val) => {
        v.style = val;
        saveSettings();
        syncStyle();
      },
    ),
    h('p', { class: 'muted small' }, '「残り2つを両方答える」：たとえば簡体字が出たら、ピンインと意味を続けて答えます（音声のときは簡体字と意味）。両方正解で○。'),
  );
  root.appendChild(styleCard);

  const fromBox = h('div', { class: 'chips' });
  const drawFrom = () => {
    fromBox.innerHTML = '';
    for (const f of BOTH_FROM) {
      const on = v.bothFrom.includes(f);
      fromBox.appendChild(
        h(
          'button',
          {
            class: 'chip' + (on ? ' on' : ''),
            type: 'button',
            'aria-pressed': on ? 'true' : 'false',
            onclick: () => {
              v.bothFrom = on ? v.bothFrom.filter((x) => x !== f) : [...v.bothFrom, f];
              saveSettings();
              drawFrom();
            },
          },
          `${FIELD_LABEL[f]} → ${BOTH_TARGETS[f].map((t) => FIELD_LABEL[t]).join('＋')}`,
        ),
      );
    }
  };
  drawFrom();
  const fromCard = h('section', { class: 'card' }, h('h3', null, '問題に出すもの'), h('p', { class: 'muted small' }, '複数選ぶと毎問ランダムに変わります。'), fromBox);
  root.appendChild(fromCard);

  const dirBox = h('div', { class: 'dir-grid' });
  const draw = () => {
    dirBox.innerHTML = '';
    for (const f of ['hanzi', 'py', 'ja', 'audio']) {
      dirBox.appendChild(h('div', { class: 'dir-from' }, FIELD_LABEL[f] + ' →'));
      for (const t of ['hanzi', 'py', 'ja']) {
        const key = `${f}>${t}`;
        if (f === t) {
          dirBox.appendChild(h('div', { class: 'dir-empty' }));
          continue;
        }
        const on = v.dirs.includes(key);
        dirBox.appendChild(
          h(
            'button',
            {
              class: 'chip dir' + (on ? ' on' : ''),
              type: 'button',
              'aria-pressed': on ? 'true' : 'false',
              onclick: () => {
                v.dirs = on ? v.dirs.filter((d) => d !== key) : [...v.dirs, key];
                saveSettings();
                draw();
              },
            },
            FIELD_LABEL[t],
          ),
        );
      }
    }
  };
  draw();
  const dirCard = h(
      'section',
      { class: 'card' },
      h('h3', null, '出題方向（問題 → 答え）'),
      h('p', { class: 'muted small' }, '複数選ぶと毎問ランダムに方向が変わります。'),
      dirBox,
      h(
        'div',
        { class: 'row-btns' },
        h(
          'button',
          {
            class: 'btn-secondary',
            type: 'button',
            onclick: () => {
              v.dirs = ALL_DIRS.slice();
              saveSettings();
              draw();
            },
          },
          '全部ランダム',
        ),
        h(
          'button',
          {
            class: 'btn-ghost',
            type: 'button',
            onclick: () => {
              v.dirs = [];
              saveSettings();
              draw();
            },
          },
          'クリア',
        ),
      ),
  );
  root.appendChild(dirCard);
  const syncStyle = () => {
    fromCard.hidden = v.style !== 'both';
    dirCard.hidden = v.style === 'both';
  };
  syncStyle();
  root.appendChild(
    h(
      'section',
      { class: 'card' },
      h('h3', null, '回答方式'),
      segmented(
        [
          ['choice', '4択'],
          ['self', '自己採点カード'],
        ],
        v.answerMode,
        (val) => {
          v.answerMode = val;
          saveSettings();
        },
      ),
    ),
  );
  root.appendChild(
    h(
      'button',
      {
        class: 'btn-primary btn-start',
        type: 'button',
        onclick: () => {
          if (v.style === 'both' && !v.bothFrom.length) return toast('問題に出すものを1つ以上選んでください。');
          if (v.style !== 'both' && !v.dirs.length) return toast('出題方向を1つ以上選んでください。');
          startQuiz('vocab', vocabConfig());
        },
      },
      '開始',
    ),
  );
}
function vocabConfig() {
  return { lessons: settings.lessons.slice(), count: settings.count, weakOnly: settings.weakOnly, testListOnly: settings.vocab.testListOnly, dirs: settings.vocab.dirs.slice(), answerMode: settings.vocab.answerMode, style: settings.vocab.style, bothFrom: settings.vocab.bothFrom.slice() };
}
