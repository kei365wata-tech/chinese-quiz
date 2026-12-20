# スマホ用アプリ

スマホで使う自作Webアプリの置き場。どれもネット接続なしで動く1ファイルのアプリで、GitHub Pages で公開している。
スマホで開いて「ホーム画面に追加」するとアプリのように使える。

| アプリ | 公開URL | フォルダ |
| --- | --- | --- |
| 中文 期末対策（中国語 第1〜16課の期末テスト対策） | https://kei365wata-tech.github.io/chinese-quiz/ | [`chinese-quiz/`](chinese-quiz/) |

## しくみ
- 各アプリのソースは `<アプリ名>/` フォルダ、公開ファイルは `docs/<アプリ名>/index.html`（中国語クイズだけは `docs/index.html`）。
- GitHub Pages は `main` ブランチの `/docs` から配信。push すると数分で公開ページに反映される。
- 作業のルールは [`CLAUDE.md`](CLAUDE.md)（全アプリ共通）と各フォルダの `CLAUDE.md`。
