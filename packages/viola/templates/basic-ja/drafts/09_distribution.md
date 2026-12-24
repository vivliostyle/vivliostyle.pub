# 出力形式と配布

## 出力形式の選び方

Vivliostyle CLIは、配布の方法に合わせて複数の出力形式に対応しています。この章では、出版物をさまざまな形式で生成し、配布の準備をする方法を紹介します。

## 出力形式の概要

Vivliostyle CLIは、主に3つの出力形式に対応しています。

| 形式       | 拡張子       | 用途                         |
| ---------- | ------------ | ---------------------------- |
| **PDF**    | `.pdf`       | 印刷、電子配布、長期保存     |
| **EPUB**   | `.epub`      | 電子書籍リーダー、携帯端末   |
| **WebPub** | ディレクトリ | ブラウザー、オンラインの閲覧 |

## PDF形式の出力

### 基本的なPDF出力

標準的なPDFを生成します。

```bash
vivliostyle build manuscript.md -o output.pdf
```

設定ファイルがあれば、引数なしで実行できます。

```bash
vivliostyle build
```

### ページサイズの指定

PDFのページサイズを指定します。

```bash
vivliostyle build manuscript.md -s A5 -o book.pdf
vivliostyle build manuscript.md -s letter -o document.pdf
```

### トンボ付きの印刷用PDF

商業印刷のために、トンボと塗り足しを付けます。

```bash
vivliostyle build manuscript.md \
  -s A5 \
  -m \
  --bleed 3mm \
  --crop-offset 10mm \
  -o print-ready.pdf
```

**オプションの説明：**

- `-m`または`--crop-marks`：トンボを付ける
- `--bleed 3mm`：仕上がりサイズの外側に3mmの塗り足しを付ける
- `--crop-offset 10mm`：トンボの周囲に余白を取る

### 商業印刷向けのPDF/X-1a形式

PDF/X-1a形式での入稿が必要な場合は、プリフライトのオプションを使います。

```bash
vivliostyle build manuscript.md --preflight press-ready -o print.pdf
```

**前提条件**：Dockerがインストールされている必要があります。

設定ファイルの例：

```js
export default defineConfig({
  title: '私の本',
  entry: ['manuscript.md'],
  output: 'book.pdf',
  pdfPostprocess: {
    preflight: 'press-ready',
  },
});
```

#### プリフライトのオプション

press-readyの処理にオプションを追加します。

```bash
# グレースケールに変換する
vivliostyle build manuscript.md \
  --preflight press-ready \
  --preflight-option gray-scale

# フォントを強制的にアウトライン化する
vivliostyle build manuscript.md \
  --preflight press-ready \
  --preflight-option enforce-outline

# 複数のオプションを組み合わせる
vivliostyle build manuscript.md \
  --preflight press-ready \
  --preflight-option gray-scale \
  --preflight-option enforce-outline
```

**補足**：Dockerを使わずに手元で処理するには`--preflight press-ready-local`を使います。ただし、安定した結果を得るにはDockerをおすすめします。

### PDFのしおり

Vivliostyleは、目次からPDFのしおりを自動で生成します。Adobe AcrobatなどのPDFリーダーで、しおりを使って移動できます。

しおりを付ける手順：

1. `vivliostyle.config.js`で目次を設定します。

```js
export default {
  title: '私の本',
  entry: ['chapter1.md', 'chapter2.md', 'chapter3.md'],
  toc: {
    title: '目次',
  },
  output: 'book.pdf',
};
```

2. PDFを生成します。

```bash
vivliostyle build
```

生成されたPDFに、目次の構造に基づいたしおりが付きます。

### Dockerで安定した結果を得る

異なる環境で同じ結果を得るには、Dockerのレンダーモードを使います。

```bash
vivliostyle build manuscript.md --render-mode docker -o output.pdf
```

設定ファイルの例：

```js
export default {
  title: '私の本',
  entry: ['manuscript.md'],
  output: 'book.pdf',
  image: 'ghcr.io/vivliostyle/cli:latest',
};
```

**Dockerを使うときの注意点：**

1. **フォント**：手元のコンピューターのフォントは、Dockerの中では使えません。次のいずれかの方法を使います。

- フォントファイルをプロジェクトに置き、CSSから参照する
- Webフォント（Google Fontsなど）を使う
- Dockerコンテナーに入っているフォントを使う

2. **ファイルへのアクセス**：使えるのは、ワークスペースのディレクトリ（`vivliostyle.config.js`のある場所）の中にあるファイルだけです。画像などのファイルは、すべてこのディレクトリに置いてください。

独自のフォントを使うCSSの例：

```css
@font-face {
  font-family: 'CustomFont';
  src: url('./fonts/CustomFont.woff2') format('woff2');
}

:root {
  --vs-font-family: 'CustomFont', sans-serif;
}
```

## EPUB形式の出力

### 基本的なEPUB出力

拡張子`.epub`を指定すると、EPUBファイルを生成します。

```bash
vivliostyle build manuscript.md -o output.epub
```

形式を指定するオプションも使えます。

```bash
vivliostyle build manuscript.md -f epub -o book.epub
```

### 目次付きのEPUB

EPUBの互換性を高めるために、目次を設定します。

```js
export default {
  title: '私の本',
  author: '著者名',
  language: 'ja',
  entry: ['chapter1.md', 'chapter2.md', 'chapter3.md'],
  toc: {
    title: '目次',
  },
  output: 'book.epub',
};
```

設定したら生成します。

```bash
vivliostyle build
```

### 日本語のEPUB

日本語のEPUBには、電書協（EBPAJ）のEPUB 3制作ガイドに準拠した専用のテーマを使います。

```bash
npm install @vivliostyle/theme-epub3j
```

設定：

```js
export default {
  title: '日本語の本',
  author: '著者名',
  language: 'ja',
  theme: '@vivliostyle/theme-epub3j',
  entry: ['chapter1.md', 'chapter2.md'],
  output: 'book.epub',
};
```

### 複数の形式の同時出力

1つのコマンドで、PDFとEPUBの両方を生成します。

```bash
vivliostyle build -o book.pdf -o book.epub
```

設定ファイルに複数の出力を書くこともできます。

```js
export default {
  title: '私の本',
  entry: ['manuscript.md'],
  output: ['book.pdf', 'book.epub'],
};
```

### EPUBの互換性

**重要**：Vivliostyle CLIはEPUB 3に準拠したファイルを生成しますが、CSSのスタイルはそのまま出力されます。電子書籍リーダーによって、表示が異なることがあります。

より多くのリーダーに対応するには、次の点に注意します。

- 複数のリーダー（Apple Books、Kindle、Kobo、Adobe Digital Editionsなど）で確認する
- リーダーとの互換性を考えたテーマを使う
- CSSをシンプルに保ち、標準に従う
- 一部のリーダーで動かないような複雑なレイアウトを避ける

## WebPub形式の出力

### 基本的なWebPub出力

Web出版物を生成します。

```bash
vivliostyle build manuscript.md -f webpub -o ./webpub
```

次のファイルを含むディレクトリが作られます。

- 各原稿のHTMLファイル
- `publication.json`：出版物マニフェスト（W3Cの標準）
- 画像やCSSなどのファイル

### WebPubの構造

生成されるディレクトリの構造は、次のようになります。

```
webpub/
├── publication.json
├── index.html
├── chapter1.html
└── chapter2.html
```

### 出版物マニフェスト

`publication.json`は、出版物の構造を記述します。

```json
{
  "@context": "https://www.w3.org/ns/pub-context",
  "name": "私の本",
  "author": "著者名",
  "readingOrder": [
    { "url": "chapter1.html", "title": "第1章" },
    { "url": "chapter2.html", "title": "第2章" }
  ],
  "resources": [{ "url": "styles/style.css" }, { "url": "images/figure1.png" }]
}
```

この形式は、W3Cの[Publication Manifest](https://www.w3.org/TR/pub-manifest/)の仕様に従っています。

### WebPubの使い方

**Web出版物として公開する：**

1. Webサーバーに配置します。

   ```bash
   # Webサーバーにコピーする
   rsync -av webpub/ user@server:/var/www/book/
   ```

2. 手元で確認する場合は、ローカルサーバーを起動します。
   ```bash
   cd webpub
   python -m http.server 8000
   # http://localhost:8000 を開く
   ```

**WebPubをPDFに変換する：**

WebPubからPDFを生成します。

```bash
vivliostyle build webpub/publication.json -o book.pdf
```

次のような場合に便利です。

- Webと印刷の両方を、1つのWebPubから作りたい
- 最終的なPDFを生成する前に、オンラインで確認したい
- 1つのWebPubから、複数の版のPDFを作りたい

### WebPubの設定

設定ファイルの例：

```js
export default {
  title: '私の本',
  author: '著者名',
  entry: ['chapter1.md', 'chapter2.md', 'chapter3.md'],
  output: [
    './webpub', // WebPubのディレクトリ
    'book.pdf', // 同じ原稿から作るPDF
  ],
};
```

## 配布の方法

### PDFの配布

PDFは、次のような電子配布に向いています。

- Webサイトからのダウンロード
- メールでの配布
- 学術リポジトリ
- 文書の保管

### EPUBの配布

EPUBは、次のような環境に向いています。

- 電子書籍リーダー（Kindle、Kobo、Nookなど）
- 携帯端末
- 読書アプリ（Apple Books、Google Play ブックスなど）

**配布前の検証：**

```bash
# epubcheckをインストールする
npm install -g epubcheck

# EPUBを検証する
epubcheck book.epub
```

**配布先のプラットフォーム：**

- Amazon Kindle ダイレクト・パブリッシング（KDP）
- Apple Books
- Google Play ブックス
- 楽天Koboライティングライフ
- 自分のサイトでのダウンロード

受け付ける形式や条件は、各プラットフォームの最新の案内で確認してください。

### WebPubの配布

Web出版物は、次のような内容に向いています。

- オンラインドキュメント
- 対話的な出版物
- 頻繁に更新する文書
- Web検索で見つけてもらいたい内容

**公開の方法：**

**1. 静的ホスティング（Netlify、Vercel、GitHub Pagesなど）：**

```bash
# WebPubを生成する
vivliostyle build manuscript.md -f webpub -o ./dist

# GitHub Pagesに公開する
cd dist
git init
git add .
git commit -m "最初の公開"
git branch -M gh-pages
git remote add origin https://github.com/username/repo.git
git push -u origin gh-pages
```

**2. 従来のWebサーバー：**

```bash
# SSHでWebサーバーにコピーする
rsync -av webpub/ user@server:/var/www/html/book/

# FTPやSFTPのクライアントも使える
```

**3. CDNへの配置：**

Cloudflare Pages、AWS S3とCloudFront、Azure Static Web Appsなどのサービスを使います。

公開したら、URLを共有すれば読者がWebPubを読めます。Vivliostyle Viewerを使って、手元やオンラインのWebPubを読むこともできます。

```bash
vivliostyle preview webpub/publication.json
vivliostyle preview https://example.com/book/publication.json
```

## まとめ

Vivliostyle CLIの柔軟な出力機能を使えば、さまざまな環境の読者に出版物を届けられます。

- **PDF**：印刷と電子配布
- **EPUB**：電子書籍リーダーと携帯端末
- **WebPub**：オンラインでの閲覧

内容と読者に合った形式を選んでください。3つの形式をすべて提供すれば、より多くの読者に届きます。

**この章の要点：**

- 商業印刷には`--preflight press-ready`を使う
- EPUBはepubcheckと複数のリーダーで確認する
- WebPubを静的ホスティングに置けば、手軽にWebで公開できる
- 1つの原稿から複数の形式を生成できる
- 配布する前に十分に検証する

詳しくは、次の資料を参照してください。

- [Vivliostyle CLIのドキュメント](https://github.com/vivliostyle/vivliostyle-cli#readme)
- [EPUBの仕様](https://www.w3.org/publishing/epub3/)
- [W3C Publication Manifest](https://www.w3.org/TR/pub-manifest/)
