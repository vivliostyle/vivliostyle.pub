---
title: 実装済みフォーマット一覧
lang: ja
---

[[toc]]

# 第一章　CommonMark {#commonmark}

段落の中に *強調*、**強い強調**、***両方***、`インラインコード`、[リンク](https://vivliostyle.org "タイトル")、[参照リンク][vivliostyle]、<https://example.com> の自動リンクがあります。
行末のバックスラッシュで\
強制改行し、行末の二つの空白でも
改行します。\*エスケープ\* と &copy; 文字参照も書けます。

[vivliostyle]: https://vivliostyle.org

Setext 見出し
------------

## 引用とリスト

> 引用の中の段落。
>
> > 入れ子の引用。

- 箇条書き
- 二つ目
  - 入れ子
    1. 番号付き
    2. 二つ目

3. 3 から始まる番号付きリスト
4. 次

***

    インデントによるコードブロック

```
フェンスのコードブロック
```

<span lang="en">宣言されていない HTML は raw のまま残ります</span>

<details>
<summary>raw の HTML ブロック</summary>

中身

</details>

# 第二章　GFM {#gfm}

~~取り消し線~~ と https://vivliostyle.org や www.example.com の素の URL、hello@example.com のメールアドレス。

| 左寄せ | 中央 | 右寄せ |
| :--- | :---: | ---: |
| a | **b** | `c` |
| 1 | 2 | 3 |

- [ ] 未完了のタスク
- [x] 完了したタスク
- [X] 大文字の X

1. [ ] 番号付きリストのタスク
2. [x] 完了

# 第三章　VFM {#vfm .chapter data-level="1"}

## ルビ

{漢字|かんじ}を読む。{**強調された**漢字|かんじ}、漢{字|じ}かな、{振|ふ}り。

## 数式

インライン数式 $E = mc^2$ と $x^2$、ディスプレイ数式 $$\sum_{i=1}^n i$$ を本文に書けます。

$$
\int_0^1 f(x)\,dx
$$

数式が続くときは空コメントで区切ります: $x$<!---->$y$。

## 脚注

インライン脚注^[脚注の *内容* と {漢字|かんじ} と $y$] と参照脚注[^1]、名前付き脚注[^note]。

[^1]: 参照脚注の本文。*強調* $x$ {漢字|かんじ}^[注の注]

    二段落目の脚注。

[^note]: 名前付き脚注の本文。

## 属性

**強い強調**{.important}、*強調*{#em1 .a .b key="v w" flag}、[リンク](u){target="_blank"}。

## 見出しの属性 {#attrs-heading .cls key="a b"}

### 閉じる記号つき見出し {#closing} ###

### 次の行に属性を書いた見出し
{#next-line-attrs .blk}

## 図とキャプション

![図のキャプション *強調* `code`](image.png){#fig-sample width="50%"}

![](no-caption.png)

## コードブロックの題と属性

```js:app.js
const a = 1;
```

```js title="my app.js" {#code1 .cc}
console.log('hello');
```

## 段落の続き

段落の直後の ATX 見出しは段落の行の続きです
# これは見出しではない
{#not-attrs} です。

## セクションの終わり

このセクションは次の行で終わります。

##

セクションの外の段落。

[[foo bar=1]]

# 第四章　テーマのマークアップ {#theme-markup}

## theme-base

本文に注を入れます<span class="footnote" id="fn1">注の**本文**と[リンク](u)</span>。

<aside class="sidenote" id="sn-1">

傍注の**本文**

</aside>

傍注への参照<a href="#sn-1" data-ref="sidenote"></a>、図への参照<a data-ref="fig" href="#fig-sample"></a>、式への参照<a data-ref="eq" href="#eq1"></a>、表への参照<a data-ref="tbl" href="#t1"></a>、章への参照<a data-ref="sec" href="#vfm"></a>、他ファイルの節<a data-ref="sec" href="other.html#intro"></a>。

<div class="equation" id="eq1">

$$
E = mc^2
$$

</div>

<div class="theorem" id="thm1">

**定理** 定理の本文。

二段落目。

</div>

<figure class="tbl" id="t1">

<figcaption>表の題</figcaption>

| a | b |
| - | - |
| 1 | 2 |

</figure>

<p class="fig-caption" id="c1">図の題</p>

<p class="tbl-caption">表の題</p>

<p class="lst-caption">コードの題</p>

## theme-bunko / theme-epub3j

<span class="tcy">12</span>月、<span class="upright">A</span>と<span class="sesame">圏点</span><span class="sesame_dot">傍点</span>、<span class="em-sesame">em 圏点</span>。

## theme-academic

<div class="frame" id="frame1">

枠で囲んだ段落。

</div>

## テンプレートの囲み

<div class="note">

**Note:** 注記の本文

</div>

<div class="warning">

警告の本文

</div>
