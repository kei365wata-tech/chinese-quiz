# CLAUDE.md — スマホ用アプリ置き場（全アプリ共通のルール）

このリポジトリ（kei365wata-tech/chinese-quiz）は、持ち主がスマホで使うアプリをまとめて置く場所。
**スマホ用のアプリ（Webアプリ）を新しく作るときは、新しいリポジトリを作らず、このリポジトリにフォルダを追加して作る。**
（ユーザーが別のリポジトリを使うよう明示したときだけ例外。）ユーザーとのやりとりは日本語で。

各アプリ固有のことは、そのフォルダの `CLAUDE.md` に書く（例：`chinese-quiz/CLAUDE.md`）。作業前に必ず読む。

## フォルダと公開URL
| 置き場所 | 内容 |
| --- | --- |
| `<アプリ名>/` | アプリのソース一式（`src/`、`scripts/`、データ、`CLAUDE.md`、`README.md`） |
| `docs/<アプリ名>/index.html` | 公開ファイル。`https://kei365wata-tech.github.io/chinese-quiz/<アプリ名>/` で開ける |
| `docs/index.html` | 例外：中国語クイズ（最初に公開したURL `https://kei365wata-tech.github.io/chinese-quiz/` を変えないため） |
| `README.md` | アプリ一覧（名前・URL・フォルダ）。アプリを足したら必ず更新する |

- アプリ名は半角英小文字とハイフン（例：`kakeibo`、`word-cards`）。
- GitHub Pages は `main` ブランチの `/docs` から配信している（設定済み）。`docs/` に置いて push すれば数分で公開される。

## 公開と push
- このリポジトリでの作業は、変更を終えたら `main` に直接 push してよい（ユーザー了承済み。PR は不要）。
- コミットの作者は `kei365wata-tech <kei365wata-tech@users.noreply.github.com>`（`git -c user.name=... -c user.email=... commit`）。
- 公開ページは **URL を知っている人なら誰でも見られる**。個人情報・他人の情報・秘密にしたい内容を含むアプリやデータは、push する前にユーザーに確認する。
- 終わったら、何を作った／変えたか・テスト結果・公開URLを短く報告する。

## 新しいアプリの作り方（既定）
ユーザーから特に指定がなければ、中国語クイズと同じ作り方にする。
- 最初に要件で迷う点を質問するか、短い計画を見せてから作る。
- 素の HTML / CSS / JavaScript（ES2020）。フレームワーク・CDN・外部フォント・npm 依存なし。オフラインで動く。
- `node <アプリ名>/scripts/build.mjs` で CSS・JS・データをすべて埋め込んだ1ファイルを `docs/<アプリ名>/index.html` に出力する（作りは `chinese-quiz/scripts/build.mjs` を参考に）。
- ホーム画面に追加して使えるよう、manifest（data URI）、`apple-touch-icon`、`theme-color`、`apple-mobile-web-app-capable` を入れる。
- 画面の文字は日本語。

## スマホ向けのチェック（全アプリ必須）
- `viewport-fit=cover` とセーフエリア（`env(safe-area-inset-*)`）対応。`100vh` は使わず `100dvh`。
- 360px 幅でも横スクロールしない。
- タップできるものは 44×44px 以上。本文 16px 以上、入力欄も 16px 以上（iPhone の自動ズーム防止）。
- 片手で使える配置（主な操作は画面下）。ダークモード対応。
- Playwright（環境に入っているものを `require('playwright')` で使う。インストールし直さない）で iPhone 13 と Pixel 7 を開き、主な操作を実際に動かして、横スクロールなし・タップ領域 44px 以上・コンソールエラーなしを確認する。スクリーンショットを自分で見て確認し、主な画面をユーザーにも見せる。`screenshots/` はコミットしない。

## アプリどうしでぶつからないために
- 全アプリが同じドメイン（kei365wata-tech.github.io）なので **localStorage は全アプリで共有**される。キーには必ずアプリごとの接頭辞をつけ（中国語クイズは `zhq.`）、他のアプリのキーには触らない。`localStorage.clear()` は使わない。
- Service Worker を使う場合は、そのアプリのフォルダにスコープを限定する。
- 他のアプリのフォルダや `docs/` の他のアプリのファイルは、頼まれない限り変更しない。
