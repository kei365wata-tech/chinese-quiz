// 文法確認問題
'use strict';

const GQ_TYPES = [
  ['choice', '穴埋め4択'],
  ['order', '並べ替え'],
  ['transform', '変換'],
  ['judge', '正誤'],
  ['translate', '訳（チャレンジ）'],
];
const GQ_TYPE_NAME = Object.fromEntries(GQ_TYPES);

function grammarLabel(gr) {
  return gr ? `${gr.no ? gr.no + '. ' : ''}${gr.title}` : '';
}

// grammar_questions.json の1問 → 問題画面の形
function gqToQuiz(g) {
  const gr = DATA.grammarById.get(g.grammarId);
  const audio = ttsText(g.zh);
  const base = {
    kind: 'grammarQ',
    mid: g.id,
    label: `文法・${GQ_TYPE_NAME[g.type] || ''}｜${grammarLabel(gr)}`,
    detail: {
      zh: g.zh,
      py: g.py,
      ja: g.ja,
      audio,
      explanation: g.explanation,
      teacherPoint: !!g.teacherPoint,
      meta: `第${g.lesson}課`,
    },
  };
  if (g.type === 'order') {
    return {
      ...base,
      type: 'order',
      prompt: { instruction: '語を並べ替えて、日本語の意味の文にしなさい。', big: { text: g.promptJa, lang: 'ja' } },
      tokens: g.tokens.slice(),
      answers: g.answers.map((a) => a.slice()),
      shuffled: shuffleNotSame(g.tokens, g.answers),
      detail: { ...base.detail, answerText: g.answers[0].join(' '), answerLang: 'zh' },
      summary: g.promptJa,
    };
  }
  if (g.type === 'judge') {
    return {
      ...base,
      type: 'judge',
      judgeAnswer: !!g.answer,
      prompt: { instruction: 'この文は文法的に正しいですか。', big: { text: g.prompt, lang: 'zh' }, sub: g.promptJa ? [{ text: g.promptJa, lang: 'ja' }] : [] },
      detail: { ...base.detail, answerText: g.answer ? '○ 正しい' : '× 誤り', answerLang: 'ja' },
      summary: g.prompt,
    };
  }
  const correct = g.choices[g.answer];
  const { choices, answer } = makeChoices(correct, g.choices.filter((_, i) => i !== g.answer), 'zh');
  let prompt;
  if (g.type === 'translate') prompt = { instruction: '中国語に訳したものとして正しいのはどれ？', big: { text: g.prompt, lang: 'ja' } };
  else if (g.type === 'transform') prompt = { instruction: g.instruction, big: { text: g.prompt, lang: 'zh' }, sub: g.promptJa ? [{ text: g.promptJa, lang: 'ja' }] : [] };
  else prompt = { big: { text: g.prompt, lang: 'zh' }, sub: g.promptJa ? [{ text: g.promptJa, lang: 'ja' }] : [] };
  return {
    ...base,
    type: 'choice',
    prompt,
    choices,
    answer,
    detail: { ...base.detail, answerText: correct, answerLang: 'zh', explanation: [g.explanation, g.note ? '注意：' + g.note : ''].filter(Boolean).join('\n') },
    summary: g.type === 'transform' ? `${g.prompt}（${g.instruction}）` : g.prompt,
  };
}
// 並べ替えの語を、最初から正解の順にならないように混ぜる
function shuffleNotSame(tokens, answers) {
  const idx = tokens.map((_, i) => i);
  for (let k = 0; k < 10; k++) {
    const s = shuffle(idx);
    const words = s.map((i) => tokens[i]);
    if (!answers.some((a) => a.join('|') === words.join('|'))) return s;
  }
  return shuffle(idx);
}

// 項目を順番に回しながら（ひとつの項目に偏らないように）選ぶ
function roundRobin(questions, count) {
  const groups = new Map();
  for (const q of shuffle(questions)) {
    if (!groups.has(q.grammarId)) groups.set(q.grammarId, []);
    groups.get(q.grammarId).push(q);
  }
  const order = shuffle([...groups.keys()]);
  const n = count && count > 0 ? count : questions.length;
  const out = [];
  while (out.length < n) {
    let added = false;
    for (const gid of order) {
      const list = groups.get(gid);
      if (list.length && out.length < n) {
        out.push(list.shift());
        added = true;
      }
    }
    if (!added) break;
  }
  return shuffle(out);
}

Generators.grammar = (cfg) => {
  const lessons = new Set(cfg.lessons || ALL_LESSONS);
  const types = new Set(cfg.types && cfg.types.length ? cfg.types : GQ_TYPES.map((t) => t[0]));
  let pool = DATA.gq.filter((q) => types.has(q.type));
  if (cfg.grammarIds) pool = DATA.gq.filter((q) => cfg.grammarIds.includes(q.grammarId));
  else pool = pool.filter((q) => lessons.has(q.lesson));
  if (cfg.weakOnly) {
    const weak = Records.idsOf('grammarQ');
    pool = pool.filter((q) => weak.has(q.id));
  }
  const picked = cfg.grammarIds ? shuffle(pool) : roundRobin(pool, cfg.count);
  let title = '文法';
  if (cfg.grammarIds && cfg.grammarIds.length === 1) title = grammarLabel(DATA.grammarById.get(cfg.grammarIds[0]));
  return { title, questions: picked.map(gqToQuiz), empty: cfg.weakOnly ? '苦手（間違いノート）の文法問題はありません。' : '出題できる文法問題がありません。範囲や問題タイプを見直してください。' };
};

/* ---------- 文法タブの画面 ---------- */
function renderGrammarTab(root) {
  const G = settings.grammar;
  root.appendChild(h('h2', null, '文法確認問題'));
  root.appendChild(rangePanel({ testListKey: null }));
  const typeBox = h('div', { class: 'chips' });
  const draw = () => {
    typeBox.innerHTML = '';
    for (const [id, name] of GQ_TYPES) {
      const on = G.types.includes(id);
      const n = DATA.gq.filter((q) => q.type === id && settings.lessons.includes(q.lesson)).length;
      typeBox.appendChild(
        h(
          'button',
          {
            class: 'chip' + (on ? ' on' : ''),
            type: 'button',
            'aria-pressed': on ? 'true' : 'false',
            onclick: () => {
              G.types = on ? G.types.filter((t) => t !== id) : [...G.types, id];
              saveSettings();
              draw();
            },
          },
          `${name}（${n}）`,
        ),
      );
    }
  };
  draw();
  root.appendChild(h('section', { class: 'card' }, h('h3', null, '問題タイプ'), typeBox, h('p', { class: 'muted small' }, '選んだ範囲の文法項目を順番に回しながら出題します。1つの文法だけ解くときは「要点」タブの各カードから。')));
  root.appendChild(
    h(
      'button',
      {
        class: 'btn-primary btn-start',
        type: 'button',
        onclick: () => {
          if (!G.types.length) return toast('問題タイプを1つ以上選んでください。');
          startQuiz('grammar', grammarConfig());
        },
      },
      '開始',
    ),
  );
}
function grammarConfig() {
  return { lessons: settings.lessons.slice(), count: settings.count, weakOnly: settings.weakOnly, types: settings.grammar.types.slice() };
}

/* ---------- 苦手の復習（全モードまとめて） ---------- */
Generators.review = (cfg) => {
  const m = Object.values(Records.mistakes());
  const qs = [];
  const dirs = settings.vocab.dirs.length ? settings.vocab.dirs : ['hanzi>ja'];
  for (const x of m.filter((x) => x.kind === 'word')) {
    const w = DATA.wordById.get(x.id);
    if (!w) continue;
    let q;
    if (settings.vocab.style === 'both') {
      let froms = settings.vocab.bothFrom.length ? settings.vocab.bothFrom : ['hanzi'];
      if (DATA.polyphone.has(w.hanzi)) froms = froms.filter((f) => f !== 'audio');
      q = makeWordBothQuestion(w, sample(froms.length ? froms : ['hanzi']), 'choice');
    } else {
      let opts = DATA.polyphone.has(w.hanzi) ? dirs.filter((d) => !d.startsWith('audio')) : dirs;
      if (!opts.length) opts = ['hanzi>ja'];
      q = makeWordQuestion(w, sample(opts), 'choice');
    }
    if (q) qs.push(q);
  }
  for (const x of m.filter((x) => x.kind === 'grammarQ')) {
    const g = DATA.gqById.get(x.id);
    if (g) qs.push(gqToQuiz(g));
  }
  const subs = new Set(m.filter((x) => x.kind === 'listening').map((x) => x.id.split(':')[0].replace('L6q', 'L6')));
  for (const sub of subs) {
    const r = Generators.listening({ sub, lessons: ALL_LESSONS, count: 0, weakOnly: true, l6Mode: 'mix', l7Mode: settings.listening.l7Mode });
    qs.push(...r.questions);
  }
  return { title: '苦手の復習', questions: takeCount(shuffle(qs), cfg.count), empty: '間違いノートは空です。' };
};
