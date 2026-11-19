---
title: "MeCab との違い：トークン境界の比較"
description: "同じ日本語テキストで Suzume と MeCab の単語境界が分かれる箇所を、結合・分割・表記のトピック別にまとめた入口です。比較の前提条件も載せています。"
---

# MeCab との違い

MeCab と Suzume は、語の境界と品詞の付け方が異なります。まず調べたい話題を選び、比較例で具体的な違いを確認してください。どちらがどの用途に向くかは[使い分けの指針](/ja/docs/how-it-works#when-to-use-which)を参照してください。

意図的な差異の正本は、テスト期待値を生成する [Python の MeCab 期待値生成パイプライン](https://github.com/libraz/suzume/tree/main/scripts/mcp/src/suzume_mcp/core)です。

## 話題から探す

| 調べたいこと | 詳細 |
|---|---|
| 複合語、数字と単位、地名、接尾辞の境界 | [複合語・数量・名前](/ja/docs/mecab-compounds) |
| 複合動詞と補助動詞、助詞、否定、文語の境界 | [動詞・文法表現](/ja/docs/mecab-grammar) |
| 口語の表記、長音、識別子、URL、記号 | [表記・技術テキスト](/ja/docs/mecab-text) |
| 同じトークンに付く品詞、原形、拡張品詞 | [品詞分類の違い](/ja/docs/pos-differences) |

## 比較条件

この比較ガイドの MeCab の境界と表示する素性は、すべて MeCab 0.996 と mecab-ipadic 2.7.0-20070801（UTF-8 版 IPA 辞書）の出力から記録しています。ラベルは読みやすいように MeCab のカンマ区切り素性を略記していますが、トークン境界は書き換えていません。`mecab` を既定の設定で実行し、ユーザー辞書は読み込んでいません。使用中の設定は次のコマンドで確認できます。

```bash
mecab --version
mecab -D
```

Suzume の行は、`normal` モード、既定のオプション、同梱辞書で解析した結果です。

MeCab の出力は、選択した辞書、そのコスト、ユーザー辞書によって変わります。UniDic、NEologd、カスタマイズした IPA 辞書では、このページと異なる境界や品詞になることがあります。

**MeCab 期待値生成パイプライン**（上記の Python コード）は、この IPA 辞書の出力を起点に、Suzume の一般化した比較規則を適用してテスト期待値を生成します。文字の[正規化](/ja/docs/analysis-modes#normalization)とは別の処理です。

::: info 比較の読み方
各比較では、**MeCab** 行に MeCab の日本語品詞名、**Suzume** 行に公開 API のタグ（`NOUN`、`VERB`、`ADJ` など）を、コードごとに日本語の品詞名を併記して示します。各トークンには品詞色のアンダーラインが付くので、2 つのトークナイザーがどこで分割・結合するかが一目で分かります。
:::

## 制約

Suzume の特徴量ベースアーキテクチャに起因する既知の制限事項です。

### 結合された複合語の分割不可

Suzume は、未知の同一文字種複合語の内部にある任意の語彙境界を推測できません。ただし、文法規則やコンパクトな辞書で根拠のある境界は分割できます。

<TokenDiff input="東京都庁前" mecab="東京 / 都庁 / 前" suzume="東京都庁前(NOUN)" note="Suzume cannot determine the internal boundaries; MeCab splits them from its dictionary" noteJa="Suzume は内部境界を判定できず、MeCab は辞書に基づいて分割します" />

**回避策：** アプリケーションで必要な境界は、[ユーザー辞書ガイドの分割の例](/ja/docs/user-dictionary#splitting-a-compound)に従って登録します。[実行時読み込みの例](/ja/docs/user-dictionary#実行時の読み込み)は、JavaScript、Python、Go、C++、C、ネイティブ CLI を掲載しています。
