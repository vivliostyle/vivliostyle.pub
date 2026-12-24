# スタイルとカスタマイズ

## 独自のスタイルについて

この章では、CSSカスタムプロパティと独自のクラスを使って、出版物の見た目をカスタマイズする方法を紹介します。章内の例は、このテンプレートに含まれる`custom.css`で使えます。

## CSSカスタムプロパティを使う

CSSカスタムプロパティ（CSS変数）を使うと、テーマのファイルを直接変更せずに文書の見た目を変えられます。

### 基本的な文字の設定

文書全体のフォントを変えるには、`custom.css`の`--vs-font-family`の値を変更します。

```css
:root {
  --vs-font-family: 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', serif;
}
```

この1行で、出版物全体の書体が変わります。

### 文字サイズの調整

見出しのサイズを個別に指定できます。

```css
:root {
  --vs--h1-font-size: 3rem;
  --vs--h2-font-size: 2.25rem;
  --vs--h3-font-size: 1.75rem;
}
```

すべての見出しにまとめて同じスタイルを適用することもできます。

```css
:root {
  --vs--heading-font-family: 'Hiragino Sans', 'Noto Sans JP', sans-serif;
  --vs--heading-font-weight: 700;
  --vs--heading-line-height: 1.3;
}
```

## 特別な要素のための独自クラス

### メモの囲み

<div class="note">

**メモ**：これは情報を伝えるための囲みです。本文の流れを妨げずに、大切な補足情報に注意を向けられます。

このスタイルを有効にするには、`custom.css`の`.note`クラスの定義のコメントを外します。

</div>

この囲みのMarkdownは次のとおりです。

```md
<div class="note">

**メモ**：ここに内容を書きます。

</div>
```

### 警告の囲み

<div class="warning">

**警告**：これは、特に注意が必要な重要な情報のための囲みです。起こりうる問題や大切な注意事項を目立たせたいときに、控えめに使ってください。

</div>

## ページレイアウトのカスタマイズ

### ヘッダーとフッター

CSSカスタムプロパティでヘッダーとフッターを設定すると、本格的な文書に仕上がります。

```css
:root {
  /* 下中央にページ番号を表示 */
  --vs-page--mbox-bottom-center-content: counter(page);

  /* 左上に書名を表示 */
  --vs-page--mbox-top-left-content: env(pub-title);

  /* 右上に章のタイトルを表示 */
  --vs-page--mbox-top-right-content: env(doc-title);
}
```

### 改ページの指定

改ページを制御して、レイアウトを整えられます。

<div style="break-after: page;"></div>

要素に`break-after: page`を指定すると、その後で必ず改ページします。`break-inside: avoid`を指定すると、要素の途中での改ページを避けられます。この直前の改ページは、`<div style="break-after: page;"></div>`によるものです。

## 配色

### 色のカスタマイズ

統一感のある配色を定義します。

```css
:root {
  --vs-color-background: #ffffff;
  --vs-color-foreground: #2c3e50;
  --vs--anchor-text-color: #3498db;
}
```

### シンタックスハイライト

コードブロックの見た目をカスタマイズします。

```css
:root {
  --vs-prism--background: #f8f8f8;
  --vs-prism--text-color: #2c3e50;
  --vs-prism--comment-text-color: #6a737d;
}
```

独自のスタイルを適用する例：

```python:data_processing.py
import pandas as pd
import numpy as np

def process_data(df):
    """DataFrameを処理し、要約統計量を返す。"""
    return df.describe()

# データを読み込んで処理する
data = pd.read_csv('input.csv')
summary = process_data(data)
print(summary)
```

## 表とリスト

### 表のスタイル

表の見た目をカスタマイズします。

```css
:root {
  --vs--table-border-width-column: 2px;
  --vs--table-border-color: #34495e;
  --vs--table-cell-padding-block: 1em;
}
```

独自のスタイルを適用する表の例：

| 項目             | 基本のテーマ     | 独自のテーマ     |
| ---------------- | ---------------- | ---------------- |
| 書体             | システムフォント | 独自のフォント   |
| 色               | 既定の色         | ブランドの色     |
| 余白             | 標準             | 最適化した余白   |
| ページレイアウト | 片面             | 両面             |

### リストのカスタマイズ

リストのスタイルを変更します。

```css
:root {
  --vs--ul-list-style-type: square;
  --vs--ol-list-style-type: lower-roman;
  --vs--li-margin-block: 0.75em;
}
```

## 数式

数式は、適切な間隔で美しく表示されます。

二次方程式$ax^2 + bx + c = 0$の解は、解の公式で求められます。

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

インライン数式の例として、直角三角形では三平方の定理$a^2 + b^2 = c^2$が成り立ちます。

## 脚注と参照

脚注を使うと、本文を煩雑にせずに補足を加えられます<span class="footnote">これは、既定のスタイルを示すための脚注です。</span>。脚注のスタイルはカスタマイズできます。

```css
:root {
  --vs-footnote--call-font-size: 0.75em;
  --vs-footnote--call-content: '[' counter(footnote) ']';
}
```

脚注の内容は、参照する箇所にそのまま書きます<span class="footnote">本文と脚注が原稿の同じ場所にあるので、対応関係がわかりやすくなります。</span>。離れた場所と行き来せずに、原稿を編集できます。

## 引用

> 引用のスタイルを、文書の雰囲気に合わせてカスタマイズします。
>
> ```css
> :root {
>   --vs--blockquote-font-size: 0.95em;
>   --vs--blockquote-margin-inline: 2em 0;
> }
> ```
>
> 本文と見分けやすい引用になります。

## 2段組み

特定の部分だけを2段組みにできます。

```css
.two-column {
  column-count: 2;
  column-gap: 2em;
  column-rule: 1px solid #e0e0e0;
}
```

## 節番号

長い文書では、節番号を自動で付けられます。

```css
:root {
  --vs-section--marker-display: inline;
}
```

節に番号が自動で付き、相互参照に使えるようになります。

## 高度なテクニック

### ページに応じたスタイル

最初のページだけ、スタイルを変えます。

```css
@page :first {
  @top-left {
    content: none;
  }
  @top-right {
    content: none;
  }
}
```

### 左右のページのレイアウト

両面印刷のために、左右のページでページ番号の位置を変えます。

```css
@page :left {
  --vs-page--mbox-bottom-left-content: counter(page);
}

@page :right {
  --vs-page--mbox-bottom-right-content: counter(page);
}
```

## 組み合わせて使う

Vivliostyleのテーマの強みは、これらのテクニックを組み合わせられることです。CSS変数を調整し、意味に沿ったクラスを使うことで、目的やブランドに合った本格的な出版物を作れます。

まずは小さな変更から始め、こまめにプレビューしながら、慣れてきたら複雑なカスタマイズに進んでください。

## 参考資料

- [Vivliostyle Themesのドキュメント](https://github.com/vivliostyle/themes)
- [CSS Paged Media Module](https://www.w3.org/TR/css-page-3/)
- [Vivliostyleユーザーガイド](https://docs.vivliostyle.org/)
