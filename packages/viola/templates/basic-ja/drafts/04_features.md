# Vivliostyle CLIの主な機能

## テーマとスタイル

Vivliostyle CLIには柔軟なテーマの仕組みがあり、CSSを一から書かなくても、出版物に本格的なスタイルを適用できます。

### 公式テーマを使う

[Vivliostyle Themes](https://vivliostyle.github.io/themes/)では、さまざまな出版物に向けたスタイルを提供しています。

```sh
vivliostyle build manuscript.md --theme @vivliostyle/theme-techbook
```

代表的なテーマ：

- **@vivliostyle/theme-techbook**：技術文書やプログラミングの書籍
- **@vivliostyle/theme-academic**：学術論文や研究資料
- **@vivliostyle/theme-bunko**：縦書きの小説

### 独自のスタイルシート

CSSを追加して、出版物の見た目を調整できます。

```sh
vivliostyle build document.md --style custom.css
```

コマンドラインからCSSを直接指定することもできます。

```sh
vivliostyle build document.md --css "body { font-family: 'Yu Mincho'; }"
```

### ページサイズの設定

標準的な用紙サイズや、任意の寸法を指定できます。

```sh
vivliostyle build paper.md -s A4
vivliostyle build letter.md -s letter
vivliostyle build slide.md -s 10in,7.5in
```

### 印刷向けの機能

商業印刷のために、トンボと塗り足しを付けられます。

```sh
vivliostyle build book.md -m --bleed 5mm --crop-offset 20mm
```

## 複数の出力形式

Vivliostyle CLIでは、同じ原稿から異なる形式の出版物を生成できます。

### PDF出力

既定の出力形式です。商業印刷にも使える高品質なPDFを生成します。

```sh
vivliostyle build manuscript.md -o output.pdf
```

### EPUB出力

電子書籍リーダー向けに、リフロー型のEPUBファイルを生成します。

```js
// vivliostyle.config.js
export default {
  entry: ['chapter1.md', 'chapter2.md'],
  output: {
    path: './book.epub',
    format: 'epub',
  },
};
```

### WebPub出力

ブラウザーで閲覧できるWeb出版物を生成します。

```js
// vivliostyle.config.js
export default defineConfig({
  entry: ['index.md'],
  output: {
    path: './webpub',
    format: 'webpub',
  },
});
```

## 設定ファイルを使う

複数の章や節からなる複雑な出版物では、設定ファイルを使います。

### 設定ファイルの作成

次のコマンドで、新しい設定ファイルを作成します。

```sh
vivliostyle init
```

次のような`vivliostyle.config.js`が生成されます。

```js
export default defineConfig({
  title: '本のタイトル',
  author: '山田太郎',
  language: 'ja',
  entry: ['manuscript.md'],
});
```

### 複数の原稿

複数の原稿ファイルをまとめます。

```js
export default defineConfig({
  title: '完全ガイド',
  entry: [
    {
      path: 'preface.md',
      title: 'まえがき',
      theme: 'preface.css',
    },
    'chapter1.md',
    'chapter2.md',
    'chapter3.md',
    'appendix.html',
  ],
});
```

### 目次

目次を自動で生成します。

```js
export default defineConfig({
  title: '本のタイトル',
  entry: ['chapter1.md', 'chapter2.md'],
  toc: {
    title: '目次',
    htmlPath: 'toc.html',
  },
});
```

### 表紙

メタデータから表紙を生成します。

```js
export default defineConfig({
  title: '出版物のタイトル',
  author: '著者名',
  cover: {
    htmlPath: 'cover.html',
  },
});
```

## プレビューと執筆

### ライブプレビュー

変更を自動で反映するプレビューを、ブラウザーで開きます。

```sh
vivliostyle preview manuscript.md
```

ブラウザーでVivliostyle Viewerが開き、組版の結果をその場で確認できます。

### クイックプレビュー

大きな出版物では、クイックプレビューを使うと速く表示できます。

```sh
vivliostyle preview --quick
```

ページ数を概算することで表示を速くするため、ページ番号は正確でないことがあります。

## さまざまな入力形式

### EPUBファイル

既存のEPUBファイルをPDFに変換します。

```sh
vivliostyle build book.epub -o book.pdf
```

### WebのURL

Web上のHTML文書を処理します。

```sh
vivliostyle build https://example.com/article.html -s A4 -o article.pdf
```

### 出版物マニフェスト

W3CのWeb出版物のマニフェストファイルを使います。

```sh
vivliostyle build publication.json -o output.pdf
```

### Webブック

目次やマニフェストにリンクしたHTMLファイルを処理します。

```sh
vivliostyle build index.html -o book.pdf
```

## Dockerへの対応

Vivliostyle CLIをコンテナー環境で実行できます。

```sh
vivliostyle build -o output.pdf --render-mode docker
```

次のような場合に便利です。

- 異なる環境で同じ結果を得たい
- CI/CDパイプラインで使いたい
- 依存するソフトウェアを手元にインストールしたくない

## コマンドの短縮形

`vs`コマンドは、`vivliostyle`の短い別名です。

```sh
vs build manuscript.md
vs preview document.md
vs create
```

頻繁に使うときの入力の手間を減らせます。

## ヘルプ

各コマンドのヘルプを表示できます。

```sh
vivliostyle help
vivliostyle help build
vivliostyle help preview
vivliostyle help create
```

それぞれのコマンドで、使えるオプションと使い方の詳しい説明が表示されます。
