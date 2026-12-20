// dist/index.html を1ファイルで出力する（CSS・JS・JSON・アイコンをすべてインライン化）
// 使い方: node scripts/build.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const JS_ORDER = ['pinyin.js', 'core.js', 'quiz.js', 'vocab.js', 'listening.js', 'grammar.js', 'notes.js', 'app.js'];
const DATA_FILES = [
  ['data-vocab', 'data/vocab.json'],
  ['data-grammar', 'data/grammar.json'],
  ['data-skits', 'data/skits.json'],
  ['data-grammar-questions', 'data/grammar_questions.json'],
  ['data-skit-questions', 'data/skit_questions.json'],
];

let html = read('src/index.html');
const css = read('src/style.css');
let js = JS_ORDER.map((f) => `// ---- ${f} ----\n` + read('src/js/' + f)).join('\n');
if (/<\/script/i.test(js)) throw new Error('JS に </script が含まれています');
js = `(function () {\n'use strict';\n${js}\n})();`;

const dataTags = DATA_FILES.map(([id, file]) => {
  if (!existsSync(join(root, file))) {
    console.warn(`注意: ${file} がありません（空のデータで出力します）`);
    return `<script type="application/json" id="${id}">{}</script>`;
  }
  // JSON として読み直して整形を詰め、< をエスケープ（</script> 対策）
  const json = JSON.stringify(JSON.parse(read(file))).replace(/</g, '\\u003c');
  return `<script type="application/json" id="${id}">${json}</script>`;
}).join('\n');

// アイコン（src/icon-180.png・src/icon-512.png があれば）
let icons = '';
const b64 = (p) => readFileSync(join(root, p)).toString('base64');
if (existsSync(join(root, 'src/icon-180.png'))) {
  icons += `<link rel="apple-touch-icon" href="data:image/png;base64,${b64('src/icon-180.png')}">\n`;
  icons += `<link rel="icon" type="image/png" href="data:image/png;base64,${b64('src/icon-180.png')}">\n`;
}
const manifest = {
  name: '中国語 期末対策',
  short_name: '中文期末',
  display: 'standalone',
  background_color: '#f5f4ef',
  theme_color: '#0f766e',
  lang: 'ja',
  icons: existsSync(join(root, 'src/icon-512.png')) ? [{ src: `data:image/png;base64,${b64('src/icon-512.png')}`, sizes: '512x512', type: 'image/png' }] : [],
};
icons += `<link rel="manifest" href="data:application/manifest+json;charset=utf-8,${encodeURIComponent(JSON.stringify(manifest))}">`;

html = html.replace('<!--ICONS-->', () => icons).replace('/*CSS*/', () => css).replace('<!--DATA-->', () => dataTags).replace('/*JS*/', () => js);

// dist/ が本来の出力先。リポジトリ直下の docs/index.html は GitHub Pages（main の /docs から公開）用の同じファイル。
// このアプリだけは最初に公開したURLを変えないため docs/ 直下に置く（他のアプリは docs/<アプリ名>/）。
const outputs = [join(root, 'dist'), join(root, '..', 'docs')];
for (const dir of outputs) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}
console.log(`chinese-quiz/dist/index.html と docs/index.html を出力しました（${(Buffer.byteLength(html) / 1024).toFixed(0)} KB）`);
