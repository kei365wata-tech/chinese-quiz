// UI テスト（Playwright）: node scripts/ui-test.mjs
// 事前に node scripts/build.mjs で dist/index.html を作っておくこと。
// iPhone 13 と Pixel 7 で各モードを1問ずつ解き、横スクロールなし・タップ領域44px以上を確認し、
// スクリーンショットを screenshots/ に保存する。音声は偽の speechSynthesis で読み上げ文字列を記録する。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = pathToFileURL(path.join(ROOT, 'dist/index.html')).href;
const SHOTS = path.join(ROOT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.log('  ✘ ' + msg);
};
const ok = (msg) => console.log('  ✔ ' + msg);

// 偽の音声合成（zh-CN の声が1つある状態）
const fakeTTS = () => {
  window.__spoken = [];
  const voice = { name: 'Fake Chinese', lang: 'zh-CN', localService: true, default: false, voiceURI: 'fake-zh' };
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.voice = null;
    }
  }
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [voice],
    speak(u) {
      window.__spoken.push({ text: u.text, rate: u.rate, lang: u.lang });
      this.speaking = true;
      setTimeout(() => {
        u.onstart && u.onstart();
        setTimeout(() => {
          this.speaking = false;
          u.onend && u.onend();
        }, 30);
      }, 10);
    },
    cancel() {
      this.speaking = false;
    },
    pause() {},
    resume() {},
    addEventListener() {},
    removeEventListener() {},
    onvoiceschanged: null,
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = FakeUtterance;
};

async function layoutCheck(p, label) {
  const r = await p.evaluate(() => {
    const vw = window.innerWidth;
    const sw = document.documentElement.scrollWidth;
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=radio]';
    const small = [];
    for (const el of document.querySelectorAll(sel)) {
      const b = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (b.width === 0 || b.height === 0 || st.visibility === 'hidden' || el.closest('[hidden]')) continue;
      if (b.width < 44 || b.height < 44) small.push(`${el.tagName.toLowerCase()}.${el.className || ''} "${(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 16)}" ${Math.round(b.width)}×${Math.round(b.height)}`);
    }
    return { vw, sw, small };
  });
  if (r.sw > r.vw) fail(`${label}: 横スクロールあり（scrollWidth ${r.sw} > innerWidth ${r.vw}）`);
  if (r.small.length) fail(`${label}: 44px未満のタップ領域 ${r.small.length}件: ${r.small.slice(0, 5).join(' | ')}`);
  if (r.sw <= r.vw && !r.small.length) ok(`${label}: 横スクロールなし・タップ領域OK`);
}

const shot = (p, dev, name, full = false) => p.screenshot({ path: path.join(SHOTS, `${dev}-${name}.png`), fullPage: full });
const spokenCount = (p) => p.evaluate(() => window.__spoken.length);
const lastSpoken = (p) => p.evaluate(() => (window.__spoken.at(-1) || {}).text || '');
const hasHan = (s) => /\p{Script=Han}/u.test(s);

async function answerFirstChoice(p, label) {
  await p.locator('.choice').first().click();
  const fb = p.locator('.feedback');
  if (!(await fb.count())) return fail(`${label}: 回答後にフィードバックが出ない`);
  const disabled = await p.locator('.choice').evaluateAll((els) => els.every((e) => e.disabled));
  if (!disabled) fail(`${label}: 回答後に選択肢が無効化されていない`);
  const hasCorrect = await p.locator('.choice.correct').count();
  if (!hasCorrect) fail(`${label}: 正解の選択肢が緑表示されていない`);
  if (!(await p.locator('.btn-next').count())) fail(`${label}: 「次へ」ボタンがない`);
  ok(`${label}: 1問解答 → ${(await p.locator('.fb-head').innerText()).trim()}`);
  await p.waitForTimeout(700); // 解説へのスムーズスクロールが終わるのを待つ
}

async function quitQuiz(p) {
  p.once('dialog', (d) => d.accept());
  await p.locator('.quiz-top .btn-ghost').click();
  await p.waitForTimeout(100);
}

async function runDevice(browser, devName, scheme = 'light') {
  console.log(`\n■ ${devName}（${scheme}）`);
  const ctx = await browser.newContext({ ...devices[devName], colorScheme: scheme });
  await ctx.addInitScript(fakeTTS);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const dev = devName.replace(/\s+/g, '').toLowerCase() + (scheme === 'dark' ? '-dark' : '');
  await p.goto(URL);
  await p.waitForSelector('.tabbar');

  // 各タブ
  for (const [tab, name] of [['home', 'ホーム'], ['notes', '要点'], ['grammar', '文法'], ['listening', 'リスニング'], ['vocab', '単語']]) {
    await p.click(`.tabbar button[data-tab=${tab}]`);
    await p.waitForTimeout(150);
    await layoutCheck(p, `タブ ${name}`);
    await shot(p, dev, `tab-${tab}`);
    if (scheme === 'dark' && tab === 'notes') break;
  }

  if (scheme === 'dark') {
    // ダークモードは単語クイズの1画面だけ確認
    await p.click('.tabbar button[data-tab=vocab]');
    await p.click('.btn-start');
    await answerFirstChoice(p, 'ダーク 単語');
    await shot(p, dev, 'quiz-vocab');
    await ctx.close();
    if (errors.length) fail(`${devName} dark: コンソールエラー ${errors.join(' / ')}`);
    return;
  }

  // 単語
  await p.click('.tabbar button[data-tab=vocab]');
  await p.click('.btn-start');
  await p.waitForSelector('.quiz-body');
  await layoutCheck(p, '単語 問題');
  await shot(p, dev, 'quiz-vocab-q');
  await answerFirstChoice(p, '単語');
  await layoutCheck(p, '単語 解答後');
  await shot(p, dev, 'quiz-vocab-a');
  // 次へ → リロードでセッション復元
  await p.click('.btn-next');
  await p.waitForTimeout(100);
  await p.reload();
  await p.waitForSelector('.quiz-body');
  const prog = await p.locator('.quiz-progress strong').innerText();
  if (prog.startsWith('2 /')) ok(`リロード後にセッション復元（${prog}）`);
  else fail(`リロード後のセッション復元が期待と違う（${prog}）`);
  // 最後まで解いて結果画面
  for (let i = 0; i < 60; i++) {
    if (await p.locator('.result-score').count()) break;
    if (await p.locator('.choice:not([disabled])').count()) await p.locator('.choice').nth(i % 4).click();
    else if (await p.locator('.btn-ok').count()) await p.locator('.btn-ok').click();
    await p.locator('.btn-next').click();
    await p.waitForTimeout(30);
  }
  if (await p.locator('.result-score').count()) {
    ok(`結果画面: ${(await p.locator('.result-score').innerText()).replace(/\s+/g, ' ')}`);
    await layoutCheck(p, '結果画面');
    await shot(p, dev, 'result', true);
    if (await p.locator('.wrong-list button, .wrong-list [role=button]').count()) {
      await p.locator('.wrong-list button, .wrong-list [role=button]').first().click();
      ok('間違えた問題の詳細を開ける');
    }
    await p.locator('.quiz-top .btn-ghost').click();
  } else fail('結果画面まで到達しない');

  // 単語：残り2つを両方答える
  await p.click('.tabbar button[data-tab=vocab]');
  await p.click('.seg-btn:has-text("残り2つを両方答える")');
  await layoutCheck(p, '単語タブ（両方答える）');
  await p.click('.btn-start');
  await p.waitForSelector('.step-head');
  await p.locator('.choice').first().click();
  await p.waitForTimeout(300);
  if (await p.locator('.choice.correct, .choice.wrong').count()) fail('両方答える: 1つ目で正誤が出てしまう');
  if (!(await p.locator('.step-done').count())) fail('両方答える: 1つ目の答えが表示されない');
  await shot(p, dev, 'quiz-vocab-both-step2');
  await p.locator('.choice').first().click();
  await p.waitForTimeout(700);
  if (await p.locator('.feedback').count() && (await p.locator('.step-res').count()) === 2) ok(`両方答える: 2段階で解答 → ${(await p.locator('.fb-head').innerText()).trim()}`);
  else fail('両方答える: 2段階目のあとに答え合わせが出ない');
  await layoutCheck(p, '両方答える 解答後');
  await shot(p, dev, 'quiz-vocab-both-a');
  await quitQuiz(p);
  await p.click('.tabbar button[data-tab=vocab]');
  await p.click('.seg-btn:has-text("1つ答える")');

  // リスニング L1〜L7
  await p.click('.tabbar button[data-tab=listening]');
  for (let i = 0; i < 7; i++) {
    const label = `リスニング L${i + 1}`;
    await p.locator('.sub-item').nth(i).click();
    const before = await spokenCount(p);
    await p.click('.btn-start');
    await p.waitForSelector('.quiz-body');
    await p.waitForTimeout(250);
    const zhInPrompt = await p.locator('.q-prompt .lang-zh, .q-prompt [lang^=zh]').count();
    if (i < 6 && zhInPrompt) fail(`${label}: 回答前に中国語の文字が表示されている`);
    if (i === 0 || i === 3) {
      const zhInChoices = await p.locator('.choices .lang-zh, .choices [lang^=zh]').count();
      if (zhInChoices) fail(`${label}: 選択肢に中国語が表示されている`);
    }
    const spoke = (await spokenCount(p)) - before;
    if (spoke > 0) ok(`${label}: 自動再生 「${await lastSpoken(p)}」`);
    else fail(`${label}: 自動再生されていない`);
    await layoutCheck(p, `${label} 問題`);
    await shot(p, dev, `quiz-listen-L${i + 1}-q`);
    // もう一度・ゆっくり
    const b2 = await spokenCount(p);
    await p.locator('.listen-side .btn-secondary').first().click();
    await p.waitForTimeout(150);
    if ((await spokenCount(p)) <= b2) fail(`${label}: 「もう一度」で再生されない`);
    await answerFirstChoice(p, label);
    await layoutCheck(p, `${label} 解答後`);
    if (i === 0 || i === 2 || i === 5 || i === 6) await shot(p, dev, `quiz-listen-L${i + 1}-a`);
    // 次へで自動再生
    const b3 = await spokenCount(p);
    await p.click('.btn-next');
    await p.waitForTimeout(250);
    if ((await spokenCount(p)) > b3) ok(`${label}: 「次へ」で次の問題を自動再生`);
    else if (await p.locator('.quiz-body .choice').count()) fail(`${label}: 「次へ」で自動再生されない`);
    await quitQuiz(p);
  }

  // 文法：並べ替え
  await p.click('.tabbar button[data-tab=grammar]');
  const chips = p.locator('.chips .chip');
  const n = await chips.count();
  for (let i = 0; i < n; i++) {
    const t = await chips.nth(i).innerText();
    const on = (await chips.nth(i).getAttribute('aria-pressed')) === 'true';
    if (t.startsWith('並べ替え') !== on) await chips.nth(i).click();
  }
  await p.click('.btn-start');
  await p.waitForSelector('.order-pool');
  await layoutCheck(p, '文法 並べ替え 問題');
  await shot(p, dev, 'quiz-grammar-order-q');
  const tokens = await p.locator('.order-pool .token').count();
  for (let i = 0; i < tokens; i++) await p.locator('.order-pool .token:not(.used)').first().click();
  await p.locator('.quiz-actions .btn-primary').last().click();
  if (await p.locator('.feedback').count()) ok(`文法 並べ替え: 解答 → ${(await p.locator('.fb-head').innerText()).trim()}`);
  else fail('文法 並べ替え: 解答できない');
  await p.waitForTimeout(700);
  await layoutCheck(p, '文法 並べ替え 解答後');
  await shot(p, dev, 'quiz-grammar-order-a');
  await quitQuiz(p);
  // 文法：全タイプに戻して選択式
  for (let i = 0; i < n; i++) if ((await chips.nth(i).getAttribute('aria-pressed')) !== 'true') await chips.nth(i).click();
  await p.click('.btn-start');
  await p.waitForSelector('.quiz-body');
  if (await p.locator('.order-pool').count()) {
    const k = await p.locator('.order-pool .token').count();
    for (let i = 0; i < k; i++) await p.locator('.order-pool .token:not(.used)').first().click();
    await p.locator('.quiz-actions .btn-primary').last().click();
    ok('文法（全タイプ）: 並べ替えを解答');
  } else await answerFirstChoice(p, '文法（全タイプ）');
  await shot(p, dev, 'quiz-grammar-a');
  await quitQuiz(p);

  // 要点：検索・表示切替・この文法の問題を解く
  await p.click('.tabbar button[data-tab=notes]');
  await p.fill('input.search', 'ba');
  await p.waitForTimeout(250);
  await layoutCheck(p, '要点 検索');
  await shot(p, dev, 'notes-search');
  const found = await p.locator('.gcard, .grammar-card, details').count();
  ok(`要点 検索「ba」: 表示要素 ${found}`);
  await p.fill('input.search', '');
  await p.waitForTimeout(150);
  const solve = p.locator('button', { hasText: 'この文法の問題を解く' }).first();
  if (!(await solve.isVisible())) {
    await p.locator('summary').first().click();
    await p.waitForTimeout(150);
  }
  await shot(p, dev, 'notes-open', false);
  if (await solve.isVisible()) {
    await solve.click();
    await p.waitForSelector('.quiz-body');
    ok(`「この文法の問題を解く」→ ${(await p.locator('.quiz-title').innerText()).trim()}`);
    await quitQuiz(p);
  } else fail('「この文法の問題を解く」ボタンが見つからない');

  // ホーム（記録が付いた状態）
  await p.click('.tabbar button[data-tab=home]');
  await p.waitForTimeout(150);
  await shot(p, dev, 'home-after', true);

  if (errors.length) fail(`${devName}: コンソールエラー ${errors.join(' / ')}`);
  else ok('コンソールエラーなし');
  await ctx.close();
}

const browser = await chromium.launch();
for (const d of ['iPhone 13', 'Pixel 7']) await runDevice(browser, d);
await runDevice(browser, 'iPhone 13', 'dark');
await browser.close();

console.log(`\nスクリーンショット: ${SHOTS}`);
if (failures.length) {
  console.log(`\n${failures.length}件の問題:`);
  failures.forEach((f) => console.log(' - ' + f));
  process.exit(1);
}
console.log('\nUIテストはすべて通りました。');
