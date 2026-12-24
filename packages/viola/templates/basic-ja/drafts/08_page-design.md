# ページのデザインとレイアウト

## ページメディアとは

どこまでもスクロールできるWebページと違い、印刷物の内容は1ページずつに分かれています。Vivliostyleは、PDF出力や商業印刷に適した、美しいページレイアウトを作ることを得意としています。

## ページのサイズと向き

### 標準的なページサイズ

標準的な用紙サイズから選べます。

```bash
# よく使うサイズ
vivliostyle build document.md -s A4      # 210mm × 297mm
vivliostyle build document.md -s A5      # 148mm × 210mm
vivliostyle build document.md -s letter  # 8.5in × 11in
vivliostyle build document.md -s JIS-B5  # 182mm × 257mm
```

`vivliostyle.config.js`でも設定できます。

```js
export default {
  size: 'A5',
  entry: ['book.md'],
};
```

### 任意の寸法

寸法を直接指定します。

```bash
vivliostyle build slide.md -s 16cm,9cm
```

4:3のプレゼンテーションの場合：

```bash
vivliostyle build presentation.md -s 10in,7.5in
```

### 横向き

横向きの文書を作ります。

```css
@page {
  size: A4 landscape;
}
```

縦向きと横向きを混在させることもできます。

```css
/* 既定は縦向き */
@page {
  size: A4 portrait;
}

/* 特定のページだけ横向き */
@page landscape-page {
  size: A4 landscape;
}

.wide-chart {
  page: landscape-page;
}
```

## ページの余白

### 基本の余白

四辺に同じ余白を設定します。

```css
@page {
  margin: 25mm;
}
```

辺ごとに指定することもできます。

```css
@page {
  margin-top: 20mm;
  margin-bottom: 20mm;
  margin-left: 25mm;
  margin-right: 25mm;
}
```

CSS変数を使う場合：

```css
:root {
  --vs-page--margin-top: 20mm;
  --vs-page--margin-bottom: 20mm;
  --vs-page--margin-left: 25mm;
  --vs-page--margin-right: 25mm;
}
```

### 製本のための左右非対称の余白

書籍では、製本に合わせて左右のページで余白を変えることがよくあります。

```css
@page :left {
  margin-left: 30mm; /* 小口側の余白 */
  margin-right: 20mm; /* のど側（綴じる側）の余白 */
}

@page :right {
  margin-left: 20mm; /* のど側（綴じる側）の余白 */
  margin-right: 30mm; /* 小口側の余白 */
}
```

この例では、小口側の余白を広くして読みやすくしています。

## ヘッダーとフッター

### ページ番号

文書にページ番号を付けます。

```css
@page {
  @bottom-center {
    content: counter(page);
  }
}
```

装飾を加える場合：

```css
@page {
  @bottom-center {
    content: '— ' counter(page) ' —';
    font-size: 10pt;
    color: #666;
  }
}
```

### 柱

ヘッダーに書名や章のタイトルを表示します。

```css
@page {
  @top-left {
    content: env(pub-title);
    font-size: 9pt;
  }

  @top-right {
    content: env(doc-title);
    font-size: 9pt;
  }
}
```

`custom.css`でCSS変数を使う場合：

```css
:root {
  --vs-page--mbox-top-left-content: env(pub-title);
  --vs-page--mbox-top-right-content: env(doc-title);
  --vs-page--mbox-bottom-center-content: counter(page);
}
```

### 左右のページで異なるヘッダー

伝統的な書籍のレイアウトを作ります。

```css
@page :left {
  @top-left {
    content: counter(page);
  }
  @top-right {
    content: env(pub-title);
  }
}

@page :right {
  @top-left {
    content: env(doc-title);
  }
  @top-right {
    content: counter(page);
  }
}
```

### 最初のページのヘッダーを消す

最初のページを、ヘッダーのないすっきりした見た目にします。

```css
@page :first {
  @top-left {
    content: none;
  }
  @top-right {
    content: none;
  }
  @bottom-center {
    content: none;
  }
}
```

## ページ番号の付け方

### 前付のローマ数字

部分ごとに、番号の形式を変えます。

```css
/* 前付は小文字のローマ数字 */
@page front-matter {
  @bottom-center {
    content: counter(page, lower-roman);
  }
}

/* 本文はアラビア数字 */
@page main-content {
  @bottom-center {
    content: counter(page);
  }
}
```

原稿に適用します。

```md
<div style="page: front-matter;">

# まえがき

前付の内容

</div>

<div style="page: main-content; counter-reset: page 1;">

# 第1章

ここから本文が始まる

</div>
```

フロントマターでクラスを付け、CSSでページのスタイルを割り当てることもできます。

```md
---
class: front-matter
---

# まえがき

前付の内容
```

```css
.front-matter {
  page: front-matter;
}
```

### 開始ページ番号

ページ番号を1から始めます。

```css
.new-chapter {
  counter-reset: page 1;
}
```

特定の番号から続けることもできます。

```css
.volume-two {
  counter-set: page 201;
}
```

## 改ページの制御

### 強制的な改ページ

決まった位置で新しいページを始めます。

```css
.chapter {
  break-before: page;
}
```

改ページ専用のクラスを使う方法もあります。

```css
.page-break {
  break-after: page;
}
```

Markdownでの書き方：

```md
# 第1章

内容

<div class="page-break"></div>

# 第2章

新しいページから始まる章
```

### 改ページを避ける

ひとまとまりの内容が分かれないようにします。

```css
/* 見出しと続く内容を分けない */
h1,
h2,
h3,
h4,
h5,
h6 {
  break-after: avoid;
}

/* 表を途中で分けない */
table {
  break-inside: avoid;
}

/* 図を途中で分けない */
figure {
  break-inside: avoid;
}

/* コードブロックを途中で分けない */
pre {
  break-inside: avoid;
}
```

### オーファンとウィドウ

段落の一部の行だけが、前後のページに取り残されるのを防ぎます。

```css
p {
  orphans: 3; /* ページの末尾に残す最小の行数 */
  widows: 3; /* ページの先頭に送る最小の行数 */
}
```

## 段組み

### 2段組みの文章

新聞のような段組みを作ります。

```css
.two-column {
  column-count: 2;
  column-gap: 2em;
  column-rule: 1px solid #ddd;
}
```

使い方：

```md
<div class="two-column">

# はじめに

この文章は2段に分かれて流れ、雑誌のようなレイアウトになります。内容は、段の間で自動的に均等に配分されます。

column-ruleを指定すると、段の間に罫線が入ります。

</div>
```

### 段の区切り

段の区切りを制御します。

```css
.column-break-before {
  break-before: column;
}

.avoid-column-break {
  break-inside: avoid;
}
```

### 段抜き

すべての段にまたがる要素を作ります。

```css
.two-column h2 {
  column-span: all;
  margin-top: 1em;
  margin-bottom: 0.5em;
}
```

## 名前付きページ

### ページのひな形を作る

異なるページのスタイルを定義します。

```css
@page chapter-opening {
  margin-top: 50mm;
  @top-left {
    content: none;
  }
  @top-right {
    content: none;
  }
}

@page standard {
  margin-top: 20mm;
  @top-left {
    content: env(doc-title);
  }
  @top-right {
    content: counter(page);
  }
}

@page appendix {
  @bottom-center {
    content: '付録' counter(page, upper-alpha);
  }
}
```

### 名前付きページの適用

```md
<div style="page: chapter-opening;">

# 第1章　始まり

</div>

<div style="page: standard;">

章の通常の内容

</div>
```

## 見開きのデザイン

### 向かい合うページ

見開き2ページのデザインを作ります。

```css
@page :left {
  margin-left: 30mm;
  margin-right: 15mm;
  background: linear-gradient(to left, #fff 95%, #f8f8f8 100%);
}

@page :right {
  margin-left: 15mm;
  margin-right: 30mm;
  background: linear-gradient(to right, #fff 95%, #f8f8f8 100%);
}
```

### 空白ページ

章の始まりに合わせて、空白ページを入れます。

```css
.chapter {
  break-before: right; /* 必ず右ページから始める */
}
```

必要な場合は、空白の左ページが自動で入ります。

## ページの背景

### 背景画像

```css
@page {
  background-image: url('./images/watermark.png');
  background-position: center;
  background-size: 80%;
  background-repeat: no-repeat;
}
```

### 飾り枠

```css
@page {
  border: 2pt double #333;
  padding: 10mm;
}
```

### 特定のページの背景

```css
@page cover {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  margin: 0;
}

@page :first {
  background-color: #f9f9f9;
}
```

## 出力先に応じたデザイン

### 画面用と印刷用のスタイル

出力先ごとにスタイルを最適化します。

```css
/* 印刷用のスタイル */
@media print {
  @page {
    size: A5;
    margin: 20mm;
  }

  body {
    font-size: 10pt;
  }
}

/* 画面用のスタイル */
@media screen {
  body {
    max-width: 800px;
    margin: 0 auto;
    padding: 20px;
    font-size: 16px;
  }
}
```

## デザインの指針

### 1. 早いうちから何度も確かめる

制作中は、ページのデザインをこまめにプレビューしましょう。改ページは、思わぬ形でレイアウトに影響することがあります。

### 2. 媒体を考える

画面で読むPDFと印刷用のファイルでは、デザインを変えましょう。画面用のPDFでは色を自由に使えますが、印刷用ではグレースケールや特定のカラープロファイルが必要になることがあります。

### 3. 製本を計画に入れる

余白を決めるときは、製本の方法（無線綴じ、中綴じ、リング製本など）を考慮しましょう。

### 4. 間隔を統一する

文書全体で余白や間隔を統一すると、整った印象になります。

### 5. 印刷の標準に従う

商業印刷に出すときは、標準的な塗り足し（3mm）を付け、断ち落としで切れない範囲に内容を収めましょう。

## まとめ

丁寧なページデザインは、内容を本格的な出版物に変えます。これらのテクニックを試して、読みやすく美しいレイアウトを作ってください。

よいデザインは目に見えません。読者が意識を向けるべきなのは、体裁ではなく内容です。
