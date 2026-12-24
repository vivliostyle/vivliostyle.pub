# VFM：Vivliostyle Flavored Markdown

## VFMとは

VFM（Vivliostyle Flavored Markdown）は、本格的な出版に適したMarkdownの方言です。標準的なMarkdownに、高品質な文書や出版物を作るための機能を加えています。

VFMはCommonMarkとGitHub Flavored Markdownをもとに、組版、数式、文書の意味構造のための拡張を備えています。

## Markdownの基本構文

VFMでは、標準的なMarkdownの機能をすべて使えます。

### 見出し

```md
# 見出し1

## 見出し2

### 見出し3
```

### 文字の書式

文字は*斜体*や**太字**で強調できます。2つを組み合わせて***太字の斜体***にすることもできます。

### リスト

順序なしリスト：

- 1つ目の項目
- 2つ目の項目
  - 入れ子の項目
  - もう1つの入れ子の項目
- 3つ目の項目

順序付きリスト：

1. 最初の手順
2. 2番目の手順
3. 3番目の手順

### リンクと画像

[Webサイトへのリンク](https://vivliostyle.org/ja/)を作ったり、ほかの文書を参照したりできます。

画像にはキャプションを付けられます。

![図のキャプションの例](image-with-caption.webp)

### 引用

> これは引用です。複数行にわたって書くことができ、重要な情報を目立たせたり、外部の資料を引用したりするのに便利です。
>
> 引用には複数の段落を含められます。

### コード

インラインコードは`const x = 42;`のように表示されます。

シンタックスハイライト付きのコードブロック：

```js
function greet(name) {
  return `こんにちは、${name}さん！`;
}

console.log(greet('世界'));
```

## VFMの拡張機能

### キャプション付きのコードブロック

VFMでは、コードブロックにキャプションを付けられます。

```js:example.js
// このコードブロックにはキャプションがあります
function calculateSum(a, b) {
  return a + b;
}
```

次の構文も使えます。

```python title=data_analysis.py
import pandas as pd

df = pd.read_csv('data.csv')
print(df.head())
```

### 数式

VFMでは、LaTeXの構文で数式を書けます。

インライン数式：$E = mc^2$は、質量とエネルギーの等価性を表します。

大きな数式には、ディスプレイ数式を使います。

$$
\int_{-\infty}^{\infty} e^{-x^2} dx = \sqrt{\pi}
$$

より複雑な例：

$$
f(x) = \sum_{n=0}^{\infty} \frac{f^{(n)}(a)}{n!}(x-a)^n
$$

### ルビ

ルビは、漢字の読みを示したり、語句に注釈を添えたりするのに使います。

ルビは{漢字|かんじ}のように、親文字と読みを縦線で区切って書きます。

読み以外の用途にも使えます：{HTML|Hypertext Markup Language}

### フロントマター

VFMのファイルには、メタデータを指定するYAMLのフロントマターを書けます。

```yaml
---
title: '文書のタイトル'
class: document-page
---
```

### 改行の扱い

設定で有効にすると、VFMは原稿中の改行を`<br>`要素に変換します。
原稿の見た目どおりの
改行を、
出力にも反映できます。

### HTMLの直接記述

必要に応じて、HTMLをそのまま書けます。

<div class="custom-container">

HTMLブロックの中でも、空行を挟めば**Markdown**の書式を使えます。

</div>

### セクション化

VFMは、見出しとそれに続く内容を自動的に`<section>`要素で囲みます。これにより文書のアウトラインが正しく作られ、文書の構造に基づいたスタイルを指定できます。

自動でセクションを作らないようにするには、見出しの末尾に、先頭と同じ数の`#`を付けます。

```md
# セクションを作らない見出し #
```

## 参考資料

VFMの仕様全体や高度な機能については、次の資料を参照してください。

- [VFMのドキュメント](https://vivliostyle.github.io/vfm/#/ja/vfm)
- [Vivliostyleユーザーガイド](https://docs.vivliostyle.org/)
- [Vivliostyle Themes](https://github.com/vivliostyle/themes)
