# 高度な機能とテクニック

## 複雑な文書を扱う

この章では、Vivliostyle CLIで凝った出版物を作るための高度な機能を紹介します。

## 複数のファイルからなる出版物

### 大きなプロジェクトの整理

書籍や長い文書では、内容を複数のファイルに分けて整理します。

```
my-book/
├── vivliostyle.config.js
├── custom.css
├── chapters/
│   ├── 01-introduction.md
│   ├── 02-getting-started.md
│   ├── 03-advanced-topics.md
│   └── 04-conclusion.md
├── front-matter/
│   ├── cover.md
│   ├── preface.md
│   └── acknowledgments.md
└── back-matter/
    ├── appendix.md
    ├── glossary.md
    └── references.md
```

### 設定ファイルの準備

複数のファイルからなるプロジェクトを、`vivliostyle.config.js`で設定します。

```js
export default {
  title: '私の本',
  author: '著者名',
  language: 'ja',
  size: 'A5',
  theme: '@vivliostyle/theme-techbook',
  entry: [
    // 前付
    { path: 'front-matter/cover.md', theme: 'cover.css' },
    'front-matter/preface.md',
    'front-matter/acknowledgments.md',
    // 本文
    { rel: 'contents' }, // 自動生成される目次
    'chapters/01-introduction.md',
    'chapters/02-getting-started.md',
    'chapters/03-advanced-topics.md',
    'chapters/04-conclusion.md',
    // 後付
    'back-matter/appendix.md',
    'back-matter/glossary.md',
    'back-matter/references.md',
  ],
  toc: {
    title: '目次',
  },
  output: [
    'book.pdf',
    {
      path: './webpub',
      format: 'webpub',
    },
  ],
};
```

## 目次の高度な設定

### 目次の深さ

どのレベルの見出しまでを目次に載せるかを指定します。

```js
export default {
  toc: {
    title: '目次',
    htmlPath: 'toc.html',
    sectionDepth: 2, // h1とh2だけを載せる
  },
};
```

### 目次のスタイル

`custom.css`で見た目をカスタマイズします。

```css
/* 目次全体のスタイル */
nav[role='doc-toc'] {
  line-height: 1.8;
}

nav[role='doc-toc'] > ol {
  padding-left: 0;
}

nav[role='doc-toc'] li[data-section-level='1'] {
  font-weight: 600;
  font-size: 1.1em;
}

nav[role='doc-toc'] li[data-section-level='2'] {
  font-weight: initial;
  font-size: 0.8em;
}
```

## 表紙のカスタマイズ

### 表紙の自動生成

メタデータから表紙を作ります。

```js
export default {
  title: '本格的な出版物',
  author: '山田花子',

  cover: {
    htmlPath: 'cover.html',
  },
};
```

### 独自の表紙デザイン

細部まで自分でデザインするには、フロントマターを使って独自の表紙を作ります。

```md
---
class: cover-page
---

<div class="cover-container">

# 本のタイトル

## 一からわかる完全ガイド

### 著者名

**2024年版**

</div>
```

`custom.css`でスタイルを指定します。

```css
.cover-page {
  text-align: center;
  padding-top: 30%;
  page-break-after: always;
}

.cover-page h1 {
  font-size: 3.5rem;
  font-weight: 700;
  margin-bottom: 2rem;
  color: #2c3e50;
}

.cover-page h2 {
  font-size: 2rem;
  font-weight: 300;
  margin-bottom: 3rem;
  color: #7f8c8d;
}

.cover-page h3 {
  font-size: 1.5rem;
  margin-bottom: 1rem;
}
```

## 相互参照と引用

### 図の参照

図を自動の番号で参照します。

```md
詳しくは[](#chart-sales){data-ref="fig"}を参照してください。

![年間売上の推移（2020–2024年）](./images/sales-chart.png){#chart-sales}
```

### 表の参照

表も同じように参照できます。

```md
[](#results-summary){data-ref="tbl"}のデータは、次のことを示しています。

<figure id="results-summary">

| 年   | 売上      | 成長率 |
| ---- | --------- | ------ |
| 2022 | 1.2億円   | 15%    |
| 2023 | 1.5億円   | 25%    |
| 2024 | 2.1億円   | 40%    |

</figure>
```

### 節の相互参照

ほかの節を参照します。

```md
詳しくは[](#advanced-techniques){data-ref="sec"}を参照してください。

## 高度なテクニック {#advanced-techniques}
```

## 画像を扱う

### 画像の自動調整

画像は、使える幅に合わせて表示されます。

```md
![風景写真](./images/landscape.jpg)
```

### 画像のサイズ指定

属性やインラインスタイルでサイズを指定します。

```md
![小さなロゴ](./logo.png){width="100px"}

![半分の幅の画像](./diagram.png){style="width: 50%;"}
```

### キャプション付きの図

```md
![サービス間の通信とデータの流れを示す
マイクロサービスの構成図](./architecture.png)
```

## 高度な文字組み

### ドロップキャップ

段落の最初の文字を装飾します。

```css
.chapter-start::first-letter {
  float: left;
  font-size: 3.5em;
  line-height: 0.9;
  margin-right: 0.1em;
  font-weight: bold;
}
```

使い方：

```md
<p class="chapter-start">
物語は、暗い嵐の夜に始まる。
</p>
```

### スモールキャピタル

欧文を強調するときに、スモールキャピタルを使います。

```css
.smallcaps {
  font-variant: small-caps;
  letter-spacing: 0.05em;
}
```

例：<span class="smallcaps">Chapter One</span>

### Webフォントの読み込み

CSSでWebフォントを読み込みます。

```css
@import url('https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@300;400;700&display=swap');

:root {
  --vs-font-family: 'Noto Serif JP', serif;
}
```

## コードの表示

### シンタックスハイライトのテーマ

`custom.css`で、シンタックスハイライトのテーマを変更します。

```css
/* コードブロックにOkaidiaテーマを使う */
@import '@vivliostyle/theme-base/prism/theme-okaidia';
```

## 数式の組版

### 複雑な数式

複雑な数式も表示できます。

**行列の演算：**

$$
\begin{bmatrix}
a_{11} & a_{12} & a_{13} \\
a_{21} & a_{22} & a_{23} \\
a_{31} & a_{32} & a_{33}
\end{bmatrix}
\times
\begin{bmatrix}
x \\
y \\
z
\end{bmatrix}
=
\begin{bmatrix}
b_1 \\
b_2 \\
b_3
\end{bmatrix}
$$

**微積分：**

$$
\frac{d}{dx}\int_{a}^{x} f(t)\,dt = f(x)
$$

**統計：**

正規分布の確率密度関数は次のとおりです。

$$
f(x \mid \mu, \sigma^2) = \frac{1}{\sqrt{2\pi\sigma^2}} e^{-\frac{(x-\mu)^2}{2\sigma^2}}
$$

### 位置を揃えた数式

式の変形を順に示します。

$$
\begin{aligned}
(a + b)^2 &= (a + b)(a + b) \\
&= a^2 + ab + ba + b^2 \\
&= a^2 + 2ab + b^2
\end{aligned}
$$

## 国際化

### 複数の言語

さまざまな文字体系に対応しています。

**日本語（横書き）：**

Vivliostyle CLIは、{日本語|にほんご}を含む{多言語|たげんご}に{対応|たいおう}しています。

**日本語（縦書き）：**

縦書きは、次のように設定します。

```js
export default {
  language: 'ja',
  theme: '@vivliostyle/theme-bunko',
};
```

**右から左に書く言語：**

アラビア語やヘブライ語などでは、書字方向を指定します。

```css
:root {
  direction: rtl;
}
```

### 言語ごとのスタイル

言語に応じてスタイルを適用します。

```css
:lang(ja) {
  --vs-font-family: 'Noto Serif JP', 'Yu Mincho', serif;
  line-height: 1.9;
}

:lang(en) {
  --vs-font-family: 'Georgia', 'Times New Roman', serif;
  line-height: 1.6;
}
```

## 印刷向けの機能

### トンボと塗り足し

商業印刷のために、トンボを付けます。

```bash
vivliostyle build book.md -m --bleed 3mm --crop-offset 10mm
```

CSSでも設定できます。

```css
@page {
  marks: crop cross;
  bleed: 3mm;
  crop-offset: 10mm;
}
```

## 表示の高速化

### クイックプレビュー

大きな文書では、クイックプレビューを使います。

```bash
vivliostyle preview large-book.md --quick
```

ページ数を概算することで、表示が速くなります。

## 次のステップ

これらの高度な機能を使えば、従来の方法で組版された書籍に匹敵する、本格的な出版物を作れます。いろいろな組み合わせを試して、自分に合った進め方を見つけてください。

そのほかの例やコミュニティの成果は、次のページで見られます。

- [Vivliostyleの作例](https://vivliostyle.org/ja/samples/)
- [Awesome Vivliostyle](https://github.com/vivliostyle/awesome-vivliostyle)
