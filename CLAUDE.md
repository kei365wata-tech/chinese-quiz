# CLAUDE.md — 中文 期末対策アプリ

初級中国語（第1〜16課）の期末テスト対策Webアプリ。持ち主はスマホ（iPhone Safari）で使う。
元の指示書は `SPEC.md`。このファイルはその後に決まった運用ルールをまとめたもの。ユーザーとのやりとりは日本語で。

## 公開
- GitHub Pages で公開中：https://kei365wata-tech.github.io/chinese-quiz/
- Pages は `main` ブランチの `/docs` から配信している。**公開ページの実体は `docs/index.html`**。
- 公開することはユーザー了承済み。変更を終えたら `main` に直接 push してよい（PR は不要）。push すると数分で公開ページに反映される。
- コミットの作者は `kei365wata-tech <kei365wata-tech@users.noreply.github.com>` を使う（`git -c user.name=... -c user.email=... commit`）。

## 変更したら毎回この順で
```sh
node scripts/make_questions.mjs   # scripts/qsrc/*.mjs を変えたときだけ（→ data/grammar_questions.json）
node scripts/validate.mjs         # データチェック。すべて通ること
node scripts/build.mjs            # dist/index.html と docs/index.html を両方出力
node scripts/ui-test.mjs          # iPhone 13 / Pixel 7 の画面テスト。すべて通ること（screenshots/ はコミットしない）
git add -A && git commit ... && git push origin main
```
- `docs/index.html` を必ず作り直してからコミットする（忘れると公開ページが古いまま）。
- `ui-test.mjs` は環境に入っている Playwright を使う（`require('playwright')`。インストールし直さない）。
- 見た目を変えたら `screenshots/` の画像を自分で見て確認し、主な画面をユーザーにも見せる。
- 終わったら、何を変えたか・テスト結果・公開ページのURLを短く報告する。

## 守ること
- **`data/vocab.json` `data/grammar.json` `data/skits.json` は書き換えない。** 誤りらしきものを見つけたら直さずにユーザーに報告して確認を取る。
- 自分で作った問題データ（`scripts/qsrc/*.mjs` → `data/grammar_questions.json`、`data/skit_questions.json`）は直してよい。作ったら validate を通し、全問を見直す（誤り・別解・不自然な中国語）。
- 素の HTML/CSS/JS（ES2020）。フレームワーク・CDN・外部フォント・npm 依存は使わない。オフラインで動くこと。
- スマホ前提：横スクロールなし（360px 幅でも）、タップ領域 44×44px 以上、本文 16px 以上、セーフエリア対応、ダークモード対応。
- localStorage のキー（`zhq.settings` / `zhq.mistakes` / `zhq.stats` / `zhq.session`）と中身の形を壊さない。ユーザーの学習記録が残っているので、形を変えるときは古いデータも読めるようにする。新しい設定項目は `DEFAULT_SETTINGS` に足せば既存の保存データと自動で合わさる。

## 構成メモ
- `src/js/` の読み込み順は `scripts/build.mjs` の `JS_ORDER`（pinyin → core → quiz → vocab → listening → grammar → notes → app）。全部を1つの IIFE にまとめて1ファイルに埋め込む。
- 問題は `Generators[mode](config)` が `{ title, questions, empty }` を返す。問題の type は `choice` / `judge` / `order` / `self` / `multi`（単語「残り2つを両方答える」の2段階）。
- 画面の描画は `Quiz`（`src/js/quiz.js`）。セッションは `zhq.session` に保存して再読み込み後も再開できる。
- リスニングの約6割は「単語テスト一覧表」（`vocab.json` の `testList`、第8〜16課・105語）から出る。リスニングは初期設定で一覧表のみ ON。

## ユーザーに確認待ちのデータの疑問（データは未修正）
1. grammar.json 35番の例文のピンインが `méi(you)`（他は `méi(yǒu)`）。
2. grammar.json 51番が `zhīdào`（単語帳は `zhīdao`）。
3. skits.json に SPEC にない `challengeAudio` がある（リスニング L4・L7 の材料として使用中）。
4. 指南・上星期・对不起・下雨 などは単語帳にない（文法問題では使っていない）。
