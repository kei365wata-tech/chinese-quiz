# 中文 期末対策

初級中国語（第1〜16課）の期末テスト対策用のWebアプリ。スマホ（iPhone Safari / Android Chrome）で片手で使うことを想定している。
ネット接続なしで動く。フレームワークや外部ファイルは使っていない。

## 使い方

`chinese-quiz/dist/index.html`（公開用は リポジトリ直下の `docs/index.html`）だけで動く（CSS・JS・データをすべて1ファイルに埋め込み済み）。

- パソコン：`dist/index.html` をブラウザで開く。
- スマホ：このファイルをどこかに置いて開く（README の最後を参照）。

## 開発

Node.js 18 以上が必要（npm パッケージは不要）。コマンドは `chinese-quiz/` フォルダの中で実行する。

```sh
node scripts/make_questions.mjs   # scripts/qsrc/*.mjs → data/grammar_questions.json（文法問題）
node scripts/validate.mjs         # データのチェック（SPEC §10）
node scripts/build.mjs            # src/ + data/ → dist/index.html（GitHub Pages 用にリポジトリ直下の docs/index.html にも同じものを出力）
node scripts/ui-test.mjs          # Playwright で iPhone 13 / Pixel 7 の画面テスト（screenshots/ に保存）
```

| 場所 | 内容 |
| --- | --- |
| `data/vocab.json` `grammar.json` `skits.json` | 提供されたデータ（変更しない） |
| `data/grammar_questions.json` | 文法確認問題 329問（`scripts/qsrc/` から生成） |
| `data/skit_questions.json` | スキットの内容質問 38問（リスニング L6） |
| `src/index.html` `src/style.css` `src/js/*.js` | アプリ本体 |
| `src/icon-180.png` `icon-512.png` | ホーム画面用アイコン |

`src/js/` の読み込み順は `scripts/build.mjs` の `JS_ORDER`（pinyin → core → quiz → vocab → listening → grammar → notes → app）。

保存データは localStorage の `zhq.settings` / `zhq.mistakes` / `zhq.stats` / `zhq.session`。

## スマホで開く方法

- **GitHub Pages**（このリポジトリで使用中）：Settings → Pages で「Deploy from a branch」→ `main` / `/docs`（設定済み）。`https://kei365wata-tech.github.io/chinese-quiz/` で公開される。更新するときは `node scripts/build.mjs` してから ../docs/index.html をコミットする。URL を知っている人は誰でも見られる。
- **Netlify Drop**（app.netlify.com/drop）：`dist` フォルダをドラッグするだけ。これも公開URLになる。
- **ファイルとして送る**：AirDrop やメールで `index.html` を送り、ファイルアプリから開く（端末によっては音声や保存が動かないことがある）。

開いたら「ホーム画面に追加」するとアプリのように使える。
