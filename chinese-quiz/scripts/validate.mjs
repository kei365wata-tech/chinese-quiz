// データの品質チェック（依存なし）
// 使い方: node scripts/validate.mjs
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const Pinyin = require(join(root, 'src/js/pinyin.js'));
const load = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const errors = [];
const warns = [];
const ok = (msg) => console.log('  ✔ ' + msg);
const fail = (msg) => errors.push(msg);

const vocab = load('data/vocab.json');
const grammar = load('data/grammar.json');
const skits = load('data/skits.json');
const gq = existsSync(join(root, 'data/grammar_questions.json')) ? load('data/grammar_questions.json') : { questions: [] };
const sq = existsSync(join(root, 'data/skit_questions.json')) ? load('data/skit_questions.json') : { questions: [] };

/* ---------- vocab ---------- */
console.log('■ vocab.json');
{
  const words = vocab.words;
  if (words.length !== 571) fail(`単語数が 571 ではありません: ${words.length}`);
  else ok('571語');
  const counts = {};
  for (const w of words) counts[w.lesson] = (counts[w.lesson] || 0) + 1;
  const bad = Object.entries(vocab.meta.countsByLesson).filter(([l, n]) => counts[l] !== n);
  if (bad.length) fail('課ごとの数が meta.countsByLesson と違う: ' + bad.map(([l, n]) => `第${l}課 ${counts[l]}≠${n}`).join(', '));
  else ok('課ごとの数が meta.countsByLesson と一致');
  const ids = new Set();
  const dup = [];
  for (const w of [...words, ...vocab.testList]) {
    if (ids.has(w.id)) dup.push(w.id);
    ids.add(w.id);
  }
  if (dup.length) fail('id の重複: ' + dup.join(', '));
  else ok('id の重複なし（単語帳＋単語テスト一覧表）');
  const noVariant = [];
  for (const w of [...words, ...vocab.testList]) {
    const { one, two } = Pinyin.allToneVariants(w.seg);
    const all = new Set([...one, ...two].filter((v) => Pinyin.key(v) !== Pinyin.key(Pinyin.display(w.seg))));
    if (all.size < 3) noVariant.push(`${w.id} ${w.seg}`);
  }
  if (noVariant.length) fail('声調違いが3つ作れない語: ' + noVariant.join(', '));
  else ok(`全${words.length}語（＋一覧表${vocab.testList.length}語）で、正解と重ならない声調違いのピンインが3つ以上作れる`);
  const mism = words.filter((w) => Pinyin.display(w.seg) !== w.pinyin);
  if (mism.length) warns.push('seg と pinyin の表示が違う語: ' + mism.map((w) => w.id).join(', '));
  if (vocab.testList.length !== 105) warns.push(`単語テスト一覧表が105語ではありません: ${vocab.testList.length}`);
  const badRef = vocab.testList.filter((t) => t.vocabIds.some((id) => !words.find((w) => w.id === id)));
  if (badRef.length) fail('testList の vocabIds が単語帳にない: ' + badRef.map((t) => t.id).join(', '));
}

/* ---------- 使ってよい文字 ---------- */
const NAMES = ['小张', '小李', '小王', '小刘', '刘老师', '李老师', '王老师', '张文', '王玲', '刘力', '伊藤', '伊藤明', '王', '刘', '李', '张'];
const NUMERALS = '一二三四五六七八九十百千万零两';
const allowed = new Set();
for (const w of vocab.words) for (const ch of w.hanzi) allowed.add(ch);
for (const n of NAMES) for (const ch of n) allowed.add(ch);
for (const ch of NUMERALS) allowed.add(ch);
const isHan = (ch) => /\p{Script=Han}/u.test(ch);
function strangeChars(text) {
  return [...String(text || '')].filter((ch) => isHan(ch) && !allowed.has(ch));
}

/* ---------- grammar_questions ---------- */
console.log('■ grammar_questions.json');
{
  const qs = gq.questions || [];
  const gById = new Map(grammar.grammar.map((g) => [g.id, g]));
  const ids = new Set();
  const TYPES = ['choice', 'order', 'transform', 'judge', 'translate'];
  const strange = new Map();
  const noteStrange = (q, text) => {
    for (const ch of strangeChars(text)) {
      if (!strange.has(ch)) strange.set(ch, []);
      strange.get(ch).push(q.id);
    }
  };
  const punct = /[\s。，、？！?!,.：:；;“”"‘’'《》（）()—…]/g;
  let fieldErr = 0;
  for (const q of qs) {
    const where = `${q.id}`;
    if (ids.has(q.id)) fail(`${where}: id の重複`);
    ids.add(q.id);
    for (const f of ['id', 'grammarId', 'lesson', 'type', 'explanation', 'zh', 'py', 'ja']) {
      if (q[f] === undefined || q[f] === null || q[f] === '') {
        fail(`${where}: ${f} がありません`);
        fieldErr++;
      }
    }
    if (!TYPES.includes(q.type)) fail(`${where}: 不明な type ${q.type}`);
    if (!gById.has(q.grammarId)) fail(`${where}: grammarId ${q.grammarId} が grammar.json にない`);
    if (!/[\u0300-\u036f]/.test(String(q.py).normalize('NFD'))) fail(`${where}: py に声調符号がない`);
    if (['choice', 'transform', 'translate'].includes(q.type)) {
      if (!Array.isArray(q.choices) || q.choices.length !== 4) fail(`${where}: choices が4つではない`);
      else {
        if (new Set(q.choices).size !== q.choices.length) fail(`${where}: choices に重複`);
        if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.choices.length)) fail(`${where}: answer が範囲外`);
      }
      if (!q.prompt) fail(`${where}: prompt がない`);
      if (q.type === 'choice' && !q.promptJa) fail(`${where}: promptJa がない`);
      if (q.type === 'transform' && !q.instruction) fail(`${where}: instruction がない`);
      if (q.type === 'choice' && q.prompt.includes('（　）') && q.prompt.replace('（　）', q.choices[q.answer]) !== q.zh && !q.prompt.includes('（　）', q.prompt.indexOf('（　）') + 1)) {
        fail(`${where}: 穴埋めの正解を入れた文が zh と一致しない`);
      }
      if (q.type === 'transform' && q.choices[q.answer] !== q.zh) fail(`${where}: transform の正解が zh と一致しない`);
      if (q.type !== 'translate') noteStrange(q, q.prompt);
      q.choices && q.choices.forEach((c) => noteStrange(q, c));
    }
    if (q.type === 'judge') {
      if (typeof q.answer !== 'boolean') fail(`${where}: judge の answer が true/false ではない`);
      if (q.answer === true && q.prompt !== q.zh) fail(`${where}: 正しい文なのに prompt と zh が違う`);
      if (q.answer === false && q.prompt === q.zh) fail(`${where}: 誤りの文なのに prompt と zh が同じ`);
      noteStrange(q, q.prompt);
    }
    if (q.type === 'order') {
      if (!Array.isArray(q.tokens) || !Array.isArray(q.answers) || !q.answers.length) fail(`${where}: tokens / answers がない`);
      else {
        const joined = q.answers[0].join('');
        const target = q.zh.replace(punct, '');
        if (joined !== target) fail(`${where}: answers[0] をつなげた「${joined}」が zh「${target}」と一致しない`);
        const sorted = (a) => a.slice().sort().join('|');
        for (const a of q.answers) if (sorted(a) !== sorted(q.tokens)) fail(`${where}: answers と tokens の語の集合が違う`);
        if (q.tokens.length < 3) warns.push(`${where}: 並べ替えの語が少ない（${q.tokens.length}）`);
        q.tokens.forEach((t) => noteStrange(q, t));
      }
      if (!q.promptJa) fail(`${where}: promptJa がない`);
    }
    noteStrange(q, q.zh);
  }
  ok(`${qs.length}問（${TYPES.map((t) => `${t} ${qs.filter((q) => q.type === t).length}`).join('・')}）`);
  // 量
  const numbered = grammar.grammar.filter((g) => g.no);
  const extra = grammar.grammar.filter((g) => !g.no);
  const countFor = (gid) => qs.filter((q) => q.grammarId === gid && q.type !== 'translate').length;
  const fewN = numbered.filter((g) => countFor(g.id) < 4);
  const fewE = extra.filter((g) => countFor(g.id) < 2);
  if (fewN.length) fail('4問未満の文法項目（訳問題を除く）: ' + fewN.map((g) => `${g.id}(${countFor(g.id)})`).join(', '));
  else ok(`番号つき${numbered.length}項目すべてに4問以上（訳問題を除く）`);
  if (fewE.length) fail('2問未満の補足項目: ' + fewE.map((g) => `${g.id}(${countFor(g.id)})`).join(', '));
  else ok(`補足${extra.length}項目（${extra.map((g) => g.id).join('・')}）に2問以上`);
  const noT = grammar.grammar.filter((g) => g.teacher && g.teacher.length && !qs.some((q) => q.grammarId === g.id && q.teacherPoint));
  if (noT.length) fail('teacher があるのに teacherPoint の問題がない項目: ' + noT.map((g) => g.id).join(', '));
  else ok(`teacher がある${grammar.grammar.filter((g) => g.teacher && g.teacher.length).length}項目すべてに teacherPoint: true の問題がある`);
  const nonTr = qs.filter((q) => q.type !== 'translate').length;
  if (nonTr < 228) fail(`訳以外の問題が228問未満: ${nonTr}`);
  else ok(`訳以外 ${nonTr}問（228問以上）`);
  // 訳
  const tr = qs.filter((q) => q.type === 'translate');
  const keys = [];
  for (const [lesson, list] of Object.entries(skits.challengeTranslations)) list.forEach((_, i) => keys.push(`challenge-${lesson}-${i + 1}`));
  const missing = keys.filter((k) => !tr.some((q) => q.source === k));
  const dupTr = tr.filter((q, i) => tr.findIndex((x) => x.source === q.source) !== i);
  if (missing.length) fail('訳問題に使われていないチャレンジ: ' + missing.join(', '));
  if (dupTr.length) fail('訳問題の重複: ' + dupTr.map((q) => q.source).join(', '));
  const badTr = tr.filter((q) => q.choices.filter((c) => c !== q.zh).length !== 3 || q.choices[q.answer] !== q.zh);
  if (badTr.length) fail('訳問題の選択肢がおかしい: ' + badTr.map((q) => q.id).join(', '));
  if (!missing.length && !dupTr.length && !badTr.length) ok(`チャレンジ訳 ${keys.length}問すべてに、正解と重ならない誤りの選択肢が3つ`);
  // 文字
  if (strange.size) {
    fail('vocab.json の語・人名リストにない漢字: ' + [...strange].map(([ch, ids]) => `${ch}（${[...new Set(ids)].join(',')}）`).join(' '));
  } else ok('問題文・選択肢の漢字はすべて vocab.json の語の文字か人名・数字');
}

/* ---------- skit_questions ---------- */
console.log('■ skit_questions.json');
{
  const qs = sq.questions || [];
  const lessons = Object.keys(skits.skits);
  const few = lessons.filter((l) => qs.filter((q) => String(q.lesson) === l).length < 3);
  if (few.length) fail('内容質問が3問未満の課: ' + few.join(', '));
  else ok(`${lessons.length}課分すべてに3問以上（計${qs.length}問）`);
  const ids = new Set();
  for (const q of qs) {
    const lines = skits.skits[String(q.lesson)];
    if (ids.has(q.id)) fail(`${q.id}: id の重複`);
    ids.add(q.id);
    if (!lines) fail(`${q.id}: 第${q.lesson}課のスキットがない`);
    else if (!(Number.isInteger(q.lineIndex) && q.lineIndex >= 0 && q.lineIndex < lines.length)) fail(`${q.id}: lineIndex が範囲外`);
    if (!Array.isArray(q.choices) || q.choices.length !== 4 || new Set(q.choices).size !== 4) fail(`${q.id}: choices が4つでない・重複`);
    if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4)) fail(`${q.id}: answer が範囲外`);
    if (!q.prompt || !q.explanation) fail(`${q.id}: prompt / explanation がない`);
  }
  if (qs.length && !errors.some((e) => /^S\d/.test(e))) ok('lineIndex・answer・choices が正しい');
}

/* ---------- 結果 ---------- */
for (const w of warns) console.log('  △ ' + w);
if (errors.length) {
  console.log(`\n✖ ${errors.length}件の問題があります:`);
  for (const e of errors) console.log('  - ' + e);
  process.exit(1);
}
console.log('\nすべてのチェックに通りました。');
