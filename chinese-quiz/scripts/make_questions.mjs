// scripts/qsrc/*.mjs（文法問題の元データ）から data/grammar_questions.json を作る
// 使い方: node scripts/make_questions.mjs
//
// 書式（qsrc の中で使う関数）
//   C(grammarId, prompt, promptJa, '正解*|ダミー|ダミー|ダミー', explanation, py, {t, zh})   穴埋め4択（prompt の（　）に正解を入れた文が zh）
//   O(grammarId, promptJa, '語 語 語', explanation, py, {p:'？', zh, alt:['語 語 語'], t})   並べ替え
//   T(grammarId, instruction, prompt, '正解*|…', explanation, py, ja, {t, promptJa})      変換4択
//   J(grammarId, prompt, 正しいか, explanation, py, ja, 正しい文(誤りのとき), {t})      正誤
//   R(grammarId, '課-番号', ['誤り1','誤り2','誤り3'], explanation, {t})               訳4択（チャレンジ）
// {t:1} は teacherPoint: true
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const grammar = JSON.parse(readFileSync(join(root, 'data/grammar.json'), 'utf8'));
const skits = JSON.parse(readFileSync(join(root, 'data/skits.json'), 'utf8'));
const gById = new Map(grammar.grammar.map((g) => [g.id, g]));
const BLANK = '（　）';

// 再現できる乱数（正解の位置を散らすため）
let seed = 20261220;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const shuffleSeeded = (a) => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

const out = [];
const counters = new Map();
function nextId(gid) {
  const n = (counters.get(gid) || 0) + 1;
  counters.set(gid, n);
  const num = gid.slice(1); // G28 → 28, G08s → 08s
  return `Q${num}-${String(n).padStart(2, '0')}`;
}
function lessonOf(gid) {
  const g = gById.get(gid);
  if (!g) throw new Error('grammarId がありません: ' + gid);
  return g.lesson;
}
function parseChoices(spec) {
  const parts = spec.split('|');
  const correct = parts.find((p) => p.endsWith('*'));
  if (!correct || parts.filter((p) => p.endsWith('*')).length !== 1) throw new Error('正解(*)が1つではありません: ' + spec);
  const list = shuffleSeeded(parts.map((p) => p.replace(/\*$/, '')));
  return { choices: list, answer: list.indexOf(correct.replace(/\*$/, '')) };
}
function base(gid, type, extra = {}) {
  return { id: nextId(gid), grammarId: gid, lesson: lessonOf(gid), type, ...(extra.t ? { teacherPoint: true } : { teacherPoint: false }) };
}

const api = {
  C(gid, prompt, promptJa, spec, explanation, py, extra = {}) {
    const { choices, answer } = parseChoices(spec);
    if (!extra.zh && !prompt.includes(BLANK)) throw new Error('（　）がありません: ' + prompt);
    const zh = extra.zh || prompt.replace(BLANK, choices[answer]);
    out.push({ ...base(gid, 'choice', extra), prompt, promptJa, choices, answer, explanation, zh, py, ja: promptJa });
  },
  O(gid, promptJa, tokens, explanation, py, extra = {}) {
    const toks = tokens.split(/\s+/);
    const answers = [toks, ...(extra.alt || []).map((a) => a.split(/\s+/))];
    const zh = extra.zh || toks.join('') + (extra.p || '。');
    out.push({ ...base(gid, 'order', extra), promptJa, tokens: toks, answers, explanation, zh, py, ja: promptJa });
  },
  T(gid, instruction, prompt, spec, explanation, py, ja, extra = {}) {
    const { choices, answer } = parseChoices(spec);
    out.push({ ...base(gid, 'transform', extra), instruction, prompt, ...(extra.promptJa ? { promptJa: extra.promptJa } : {}), choices, answer, explanation, zh: choices[answer], py, ja });
  },
  J(gid, prompt, ok, explanation, py, ja, correct, extra = {}) {
    if (!ok && !correct) throw new Error('誤りの文には正しい文が必要: ' + prompt);
    out.push({ ...base(gid, 'judge', extra), prompt, answer: !!ok, explanation, zh: ok ? prompt : correct, py, ja });
  },
  R(gid, key, wrongs, explanation, extra = {}) {
    const [lesson, n] = key.split('-').map(Number);
    const c = (skits.challengeTranslations[String(lesson)] || [])[n - 1];
    if (!c) throw new Error('チャレンジの訳問題がありません: ' + key);
    if (wrongs.length !== 3) throw new Error('誤りの選択肢は3つ: ' + key);
    const list = shuffleSeeded([c.zh, ...wrongs]);
    out.push({
      ...base(gid, 'translate', extra),
      lesson,
      prompt: c.ja,
      choices: list,
      answer: list.indexOf(c.zh),
      explanation,
      zh: c.zh,
      py: c.py,
      ja: c.ja,
      source: `challenge-${lesson}-${n}`,
      ...(c.note ? { note: c.note } : {}),
    });
  },
};

const dir = join(root, 'scripts/qsrc');
for (const f of readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort()) {
  const mod = await import(pathToFileURL(join(dir, f)).href);
  mod.default(api);
}

writeFileSync(join(root, 'data/grammar_questions.json'), JSON.stringify({ meta: { title: '文法確認問題（scripts/qsrc から scripts/make_questions.mjs で生成）', count: out.length }, questions: out }, null, 1) + '\n');
const byType = out.reduce((a, q) => ((a[q.type] = (a[q.type] || 0) + 1), a), {});
console.log(`data/grammar_questions.json: ${out.length}問`, byType);
