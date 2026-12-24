# はじめに

## Vivliostyle CLIについて

Vivliostyle CLIは、HTMLやMarkdownの文書を高品質な出版物に組版するコマンドラインツールです。Markdownの手軽さと、書籍・技術文書・学術論文などに求められる本格的な仕上がりを両立します。

### 主な特長

Vivliostyle CLIには、デジタル出版に役立つ次のような特長があります。

- **Markdownでの執筆**：シンプルで読みやすいMarkdown形式で原稿を書ける
- **本格的な組版**：高度なレイアウト機能で、出版品質のPDFを生成できる
- **複数の出力形式**：PDF、EPUB、Web出版物に対応
- **テーマの仕組み**：既成のテーマを適用することも、CSSで独自のスタイルを作ることもできる
- **複数の入力形式**：Markdown、HTML、EPUB、Web出版物を処理できる

### 始め方

新しい出版プロジェクトは簡単に作成できます。次のコマンドを実行します。

```sh
npm create book
```

対話形式のセットアップが、次の手順を案内します。

1. テンプレートの選択（Minimal、Basic、またはコミュニティのテンプレート）
2. 出版物に使うテーマの選択
3. 基本的なメタデータ（タイトル、著者、言語）の設定

### 基本的なコマンド

プロジェクトを用意できたら、次の基本的なコマンドを使えます。

**文書をプレビューする：**

```sh
vivliostyle preview manuscript.md
```

**PDFを生成する：**

```sh
vivliostyle build manuscript.md -o output.pdf
```

**ページサイズを指定する：**

```sh
vivliostyle build manuscript.md -s A4 -o output.pdf
```

### 設定ファイル

複数の章や節からなる出版物では、設定ファイル（`vivliostyle.config.js`）を使います。

```js
// @ts-check
import { defineConfig } from '@vivliostyle/cli';

export default defineConfig({
  title: '本のタイトル',
  author: '著者名',
  language: 'ja',
  size: 'A4',
  theme: '@vivliostyle/theme-techbook',
  entry: ['chapter1.md', 'chapter2.md', 'chapter3.md'],
  output: 'book.pdf',
});
```

設定ファイルでは、次のことができます。

- 複数の原稿ファイルを1つの出版物にまとめる
- すべての章に同じスタイルを適用する
- 出版物のメタデータを設定する
- 出力のオプションを設定する

詳しくは、[Vivliostyle CLIのドキュメント](https://github.com/vivliostyle/vivliostyle-cli#readme)を参照してください。
