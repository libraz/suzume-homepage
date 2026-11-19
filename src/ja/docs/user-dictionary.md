---
title: "ユーザー辞書で独自の単語を追加する"
description: "専門用語を 1 トークンのまま扱う、品詞や原形を指定する、といった調整をユーザー辞書で行います。TSV の書き方、実行時の読み込み、バイナリ辞書へのコンパイルを説明します。"
---

# ユーザー辞書

ドメイン固有の語を 1 トークンとして扱いたい場合や、品詞や[原形](/ja/docs/glossary#lemma)を明示したい場合に[ユーザー辞書](/ja/docs/glossary#user-dictionary)を使います。

## クイックスタート

辞書がない状態では、`生成AI` は 2 つのトークンに分かれます。TSV を 1 行登録すると 1 トークンになります。

```typescript
import { Suzume } from '@libraz/suzume'

const suzume = await Suzume.create()
const show = () => suzume.analyze('生成AIで要約した').map((m) => m.surface).join(' | ')

console.log(show()) // 生成 | AI | で | 要約 | し | た
const count = suzume.loadUserDictionary('生成AI\tNOUN\n')
console.log(count)  // 1
console.log(show()) // 生成AI | で | 要約 | し | た
suzume.destroy()
```

下のデモで自分の行を試せます。同じテキストを、辞書なしと辞書ありで解析して並べます。

<UserDictDemo />

## ソース形式

ソース形式は 1 行 1 エントリのタブ区切りテキストです。すべてのローダーと `suzume-cli dict compile` / `dict validate` が、この 1 つの形式を読みます。

```text
surface<TAB>POS[<TAB>conj_type][<TAB>base_form]
```

| フィールド | 必須 | 説明 |
|-------------|------|------|
| `surface` | はい | 辞書が照合する表層形 |
| `POS` | はい | [品詞](/ja/docs/glossary#pos) |
| `conj_type` | いいえ | [活用型](/ja/docs/glossary#conjugation-type)または固有名詞の種別 |
| `base_form` | いいえ | 原形。`base_form` だけを指定するときは `conj_type` を空欄にする |

次の例は、名詞、活用形を展開する動詞、原形を明示した名詞を 1 行ずつ登録します。

```tsv
生成AI	NOUN
もふる	VERB	GODAN_RA
スマホ	NOUN		スマートフォン
```

各行を登録すると、文の解析結果が次のように変わります。

| 行 | 文 | 行なし | 行あり |
|----|----|--------|--------|
| `生成AI` `NOUN` | 生成AIで要約した | 生成 / AI / で / 要約 / し / た | 生成AI / で / 要約 / し / た |
| `もふる` `VERB` `GODAN_RA` | 猫をもふった | 猫 / を / も / ふっ / た | 猫 / を / もふっ / た（`もふっ` の原形は `もふる`） |
| `スマホ` `NOUN`（原形 `スマートフォン`） | スマホを買った | `スマホ` の原形は `スマホ` | `スマホ` の原形は `スマートフォン` |

フィールドの間には実際のタブ文字を入れてください。空行と、空白を除いた先頭文字が `#` の行は無視されます。

フィールドの長さは UTF-8 エンコード後のバイト数で数えます。指定できる文字数はテキストによって異なります。

| フィールド | 実行時にソースから読み込む場合 | `.dic` ファイルにコンパイルする場合 |
|------------|--------------------------------|-------------------------------------|
| `surface` | 最大 255 バイト | 最大 255 バイト |
| `base_form` | バイト数の制限なし | 最大 255 バイト。超える原形は `dict compile` が拒否する |

### 品詞の値

`POS` は大文字と小文字を含めて完全一致で照合します。`NOUN` は読み込めますが、`noun` は `Invalid POS at line N: noun` で失敗します。各品詞は、その行に並べた名前を受け付けます。

| 品詞 | 受け付ける名前 |
|------|----------------|
| 名詞 | `NOUN`, `PROPN`, `PROPER_NOUN`, `名詞` |
| 動詞 | `VERB`, `動詞` |
| 形容詞 | `ADJ`, `ADJECTIVE`, `形容詞` |
| 副詞 | `ADV`, `ADVERB`, `副詞` |
| 助詞 | `PARTICLE`, `助詞` |
| 助動詞 | `AUX`, `AUXILIARY`, `助動詞` |
| 接続詞 | `CONJ`, `CONJUNCTION`, `接続詞` |
| 連体詞 | `DET`, `DETERMINER`, `ADNOMINAL`, `連体詞` |
| 代名詞 | `PRON`, `PRONOUN`, `代名詞` |
| 接頭辞 | `PREFIX`, `接頭辞` |
| 接尾辞 | `SUFFIX`, `接尾辞` |
| 感動詞 | `INTJ`, `INTERJECTION`, `感動詞` |
| 記号 | `SYMBOL`, `SYM`, `記号` |
| その他または句 | `OTHER`, `PHRASE`, `その他` |

`PROPN` と `PROPER_NOUN` は、固有名詞に分類された名詞を作ります。`ミカヅキ堂` の行は、`ミカヅキ堂へ行く` の `ミカヅキ堂` に拡張品詞 `NOUN_固有` を付けます（`NOUN` の行では `NOUN` です）。感動詞の行には、感動詞の活用型が自動で付きます。

::: tip 閉じたクラスのエントリ
`PARTICLE` と `AUX` は受け付けますが、各行について警告が追加されます。文法的な助詞と助動詞は通常、ユーザー辞書ではなく Suzume の組み込みレイヤー（[L1](#dictionary-layers)）に属します。
:::

### 活用型

活用型や詳しい文法上の分類を示すには `conj_type` を指定します。表層形と活用型が適合する動詞とイ形容詞では、原形から活用エントリを生成します。

| 値 | 用途 |
|----|------|
| `ICHIDAN` | 一段動詞 |
| `GODAN_KA`, `GODAN_GA`, `GODAN_SA`, `GODAN_TA` | 対応する行の五段動詞 |
| `GODAN_NA`, `GODAN_BA`, `GODAN_MA`, `GODAN_RA`, `GODAN_WA` | 対応する行の五段動詞 |
| `SURU`, `KURU` | 不規則動詞 |
| `I_ADJ`, `NA_ADJ` | [イ形容詞またはナ形容詞](/ja/docs/glossary#i-na-adjective) |
| `INTJ` | 感動詞マーカー |
| `FAMILY`, `GIVEN` | 姓または名のマーカー |
| `NONE` | 活用型なし。空欄と同じ |

`conj_type` は大文字と小文字を含めて完全一致で照合します。上の名前のほかに、PascalCase の `Ichidan`、`GodanKa`、`GodanGa`、`GodanSa`、`GodanTa`、`GodanNa`、`GodanBa`、`GodanMa`、`GodanRa`、`GodanWa`、`Suru`、`Kuru`、`IAdjective`、`NaAdjective`、`Interjection`、`ProperFamily`、`ProperGiven`、`None` と、`INTERJECTION`、`PROPER_FAMILY`、`PROPER_GIVEN` も受け付けます。動詞またはイ形容詞に適合するマーカーを付けると活用形に展開され、活用形ごとに実行時のエントリが 1 つずつ追加されます。

<DiagramConjExpansion />

姓・名のマーカーとナ形容詞のマーカーは、活用形を増やす代わりにトークンのラベルを変えます。

| 行 | 文 | トークン | 効果 |
|----|----|----------|------|
| `榊原` `NOUN` `FAMILY` | 榊原さんが来た | `榊原` | `NOUN_姓`（`NOUN` の行では `NOUN`） |
| `朔也` `NOUN` `GIVEN` | 朔也くんが来た | `朔也` | `NOUN_名`（`NOUN` の行では `NOUN`） |
| `ゆるふわ` `ADJ` `NA_ADJ` | ゆるふわな服 | `ゆるふわ` | `ADJ_NA`（マーカーなしの `ADJ` の行では `ADJ_終止`） |

`NA_ADJ` は展開されません。1 行で 1 エントリが加わります。

3 列目がマーカーでない場合、その値は原形として読み込まれます。`suru` のように小文字で書いたり綴りを誤ったりしたマーカーは、警告なしに原形として扱われ、活用形は展開されません。3 列目が数値の場合はエラーです（[廃止されたレイアウト](#廃止されたレイアウト)を参照）。数値の原形は、3 列目を空にして 4 列目に書きます（`一<TAB>NOUN<TAB><TAB>1` など）。

::: tip conj_type の選び方
辞書形から種類を判断します。動詞の区別は [五段と一段](/ja/docs/glossary#godan-ichidan) を参照してください。

| エントリ | `POS` | `conj_type` | 種類 |
|----------|-------|-------------|------|
| 食べる | `VERB` | `ICHIDAN` | 一段動詞（食べない、食べます） |
| 書く | `VERB` | `GODAN_KA` | く で終わる五段動詞（書かない、書きます） |
| 話す | `VERB` | `GODAN_SA` | す で終わる五段動詞（話さない、話します） |
| 点検する | `VERB` | `SURU` | 名詞＋する（[`SURU` の行で何が変わるか](#suru-verb-rows)を参照） |
| 高い | `ADJ` | `I_ADJ` | イ形容詞（高くない） |
| 静か | `ADJ` | `NA_ADJ` | ナ形容詞（静かな） |

選択を誤っても、エラーも警告も出ません。行は読み込まれますが、誤った活用形に展開されます。上の図の `ICHIDAN` の行がその例です。読み込んだ後は活用した文を解析し、[ユーザー辞書フラグ](#辞書との一致を確認する)を確認してください。
:::

<UserDictDemo :initial-source="'もふる\tVERB\tGODAN_RA'" initial-text="猫をもふらない" />

### SURU の行で何が変わるか {#suru-verb-rows}

行がなければ、組み込みの解析は[サ変動詞](/ja/docs/glossary#suru-verb)を、名詞のあとに `する` が続くものとして扱います。`点検する` は `点検`（NOUN）/ `する`（VERB）、`点検した` は `点検` / `し`（VERB、原形 `する`）/ `た` になります。`点検する` `VERB` `SURU` の行が全体の 1 エントリとして加えるのは、一部の活用形だけです。`点検する`、`点検すれば`、`点検しろ`、`点検せよ` は、それぞれ原形 `点検する` の `VERB` 1 トークンになりユーザー辞書フラグが立ちますが、`点検した`、`点検します`、`点検しない` は `点検` / `し` / … に分かれます。

### 廃止されたレイアウト

古いレイアウトの行は、変換も無視もされません。次のいずれも、すべてのローダーと `suzume-cli dict compile` / `dict validate` で解析エラーとなり、読み込み全体が失敗します。`N` は行番号です。

| 行の形 | エラーテキスト |
|--------|----------------|
| カンマ区切りの行（例: `生成AI,NOUN,5000`） | `Removed legacy CSV layout at line N; use tab-separated rows` |
| 3 列目が数値（例: `生成AI<TAB>NOUN<TAB>5000`） | `Removed cost column at line N: column 3 is numeric; rows are surface, POS[, conj_type][, base_form]` |
| 4 列以上で、活用型でない空でない 3 列目の後ろに数値の 4 列目がある行 | `Removed legacy TSV layout at line N: column 4 is a numeric cost; rows are surface, POS[, conj_type][, base_form]` |

形式が崩れたクォート付きフィールドは `Invalid quoting at line N: <detail>` で失敗します。detail は `unterminated quoted field` または `unexpected character after closing quote` です。活用型でない空でない 3 列目と、空でない 4 列目の両方がある行は `Ambiguous non-empty TSV columns 3 and 4 at line N` で失敗します。

## 実行時の読み込み

読み込みに成功するたび、同じインスタンスへソース辞書またはバイナリ辞書が追加されます。CLI は、繰り返し指定できる各 `--dictionary`（`-d`）引数を、そのコマンドで使うインスタンスへ適用します。

::: code-group

```typescript [JavaScript]
import { Suzume, SuzumeError } from '@libraz/suzume'

const suzume = await Suzume.create()
const source = '生成AI\tNOUN\nもふる\tVERB\tGODAN_RA\n'

try {
  const expandedCount = suzume.loadUserDictionary(source)
  console.log(expandedCount)
} catch (error) {
  if (error instanceof SuzumeError) {
    console.error(error.message)
  }
  throw error
} finally {
  suzume.destroy()
}
```

```python [Python]
from suzume import Suzume, SuzumeError

source = "生成AI\tNOUN\nもふる\tVERB\tGODAN_RA\n"

with Suzume() as suzume:
    try:
        expanded_count = suzume.load_user_dictionary(source)
    except SuzumeError as error:
        print(error)
        raise
```

```go [Go]
package main

import (
	"fmt"
	"log"

	"github.com/libraz/go-suzume"
)

func main() {
	analyzer, err := suzume.New()
	if err != nil {
		log.Fatal(err)
	}
	defer analyzer.Close()

	source := []byte("生成AI\tNOUN\nもふる\tVERB\tGODAN_RA\n")
	expandedCount, err := analyzer.LoadUserDictionary(source)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(expandedCount)
}
```

```cpp [C++]
#include "suzume/suzume.hpp"

#include <iostream>

int main() {
  auto tokenizer = suzume::Tokenizer::create();
  if (!tokenizer) {
    std::cerr << tokenizer.error().message << "\n";
    return 1;
  }
  const auto expanded_count =
      tokenizer->loadUserDictionary("生成AI\tNOUN\nもふる\tVERB\tGODAN_RA\n");
  if (!expanded_count) {
    std::cerr << expanded_count.error().message << "\n";
    return 1;
  }
  std::cout << *expanded_count << "\n";
  return 0;
}
```

```c [C]
#include "suzume/suzume_c.h"

#include <stdio.h>
#include <string.h>

int main(void) {
  suzume_t tokenizer = suzume_create();
  if (!tokenizer) {
    fprintf(stderr, "%s\n", suzume_last_error());
    return 1;
  }
  const char* source = "生成AI\tNOUN\nもふる\tVERB\tGODAN_RA\n";
  const size_t expanded_count =
      suzume_load_user_dictionary(tokenizer, source, strlen(source));
  if (expanded_count == 0) {
    fprintf(stderr, "%s\n", suzume_last_error());
    suzume_destroy(tokenizer);
    return 1;
  }
  printf("%zu\n", expanded_count);
  suzume_destroy(tokenizer);
  return 0;
}
```

```bash [CLI]
# user.tsv には上と同じタブ区切りの行が入っている。
# -d / --dictionary は繰り返し指定でき、コンパイル済みの .dic も受け付ける。
suzume --dictionary user.tsv "生成AIで要約した"                 # Python ホイール
suzume-cli analyze --dictionary user.tsv "生成AIで要約した"     # ネイティブ CLI
```

:::

### 戻り値とエラー

| バインディング | ソース辞書の結果 | 失敗時の詳細 |
|----------------|------------------|--------------|
| JavaScript | `loadUserDictionary()` は追加されたエントリ数を返す | `SuzumeError`（`code`、`operation`、`message`）を送出 |
| Python | `load_user_dictionary()` は追加されたエントリ数を返す | `SuzumeError` を送出 |
| Go | `LoadUserDictionary()` は `(int, error)` を返す | `Code`、`Op`、`Message` を持つ `*suzume.Error` |
| C++ | `loadUserDictionary()` は `Expected<std::size_t>` を返す | 結果の `error()` が `code`、`message`、`operation` を持つ |
| C ABI | `suzume_load_user_dictionary()` は追加されたエントリ数を返す | 戻り値 `0` が失敗。`suzume_last_error()` / `suzume_last_error_code()` を読む |
| CLI | 辞書を読み込めない場合はステータス 1 で終了 | 標準エラーへ `<prog>: error: failed to load dictionary: <path>: <native text>` を出力 |

バイナリ辞書のローダー（`loadBinaryDictionary()` と各言語の対応 API）も、同じ形で追加されたエントリ数を返します。失敗は、C ABI を除くすべてのバインディングで例外またはエラー値になり、C ABI は `0` を返します。ソースの読み込みに成功した場合は、必ず 1 件以上のエントリが追加されます。件数はソース行数ではなく、活用形の展開と重複除去を終えた後に数えます。

`message` はネイティブ側のテキストそのままです。ソースの形式が崩れている場合は解析エラー（コード 4）、ソースが空の場合は `Empty dictionary data`（コード 6、入力が不正）になります。`生成AI,NOUN,5000` を読み込むと次のメッセージになります。

```text
Removed legacy CSV layout at line 1; use tab-separated rows
```

JavaScript と Python のローダーは、ソースをテキストまたはその UTF-8 バイト列で受け取ります。JavaScript では `Uint8Array`、Python では `bytes`、`bytearray`、`memoryview` です。UTF-8 として正しくないバイト列は `Dictionary entry is not valid UTF-8 at line N`（コード 4）で失敗します。それ以外の型の引数は `invalid dictionary: <value> (expected a string or binary data)` で拒否され、JavaScript ではコード 6 の `SuzumeError`、Python では `ValueError` になります。

ソース辞書またはバイナリ辞書の読み込みに失敗しても、インスタンスへ追加済みの辞書は削除も置換もされません。ソースファイルの先頭にある妥当な行だけが追加されることもありません。成功した読み込みは、明示的に消去するかインスタンスを破棄するまで加算されます。

### 警告と一部だけ妥当な入力

<DiagramDictLoadFlow />

実行時のソース読み込みでは、フィールドが 2 個未満のレコードをスキップします。別の行が妥当なら、その行は追加され、スキップした行は警告として記録されます。

```text
missing-pos
生成AI	NOUN
```

レコードは解析できても、登録時に拒否される場合があります。たとえば表層形が 255 バイトを超える場合です。別の展開エントリを 1 件以上登録できれば、該当エントリを警告付きでスキップして読み込みを続けます。展開エントリがすべて拒否されると読み込みは失敗します。不正な UTF-8 は解析エラーなので、読み込み全体が失敗します。

実行時読み込みの警告は、インスタンスの辞書警告一覧へ追加されます。

| バインディング | 警告の取得 |
|----------------|------------|
| JavaScript | `dictionaryWarnings` |
| Python | `dictionary_warnings` |
| Go | `DictionaryWarnings()` |
| C++ | `Tokenizer::dictionaryWarnings()` |
| C ABI | `suzume_dictionary_warning_count()` と `suzume_dictionary_warning()` |
| CLI | `-d` / `--dictionary` で読み込むたびに、標準エラーへ `warning: <text>` として出力 |

`clearUserDictionaries()` と各言語の対応 API は実行時読み込みの警告を消去しますが、構築時の警告は残します。

すべてのデータ行がスキップされた場合は、読み込めるエントリがないため失敗します。未知の品詞、必須フィールドの空欄、不正な UTF-8、形式が崩れたクォート、[廃止されたレイアウト](#廃止されたレイアウト)がある場合も、読み込み全体が失敗します。4 列目より後ろに想定外の空でない列がある場合も、全体を拒否します。

## 辞書レイヤー {#dictionary-layers}

<DiagramDictionaryLayers />

レイヤーには L1 から L4 の番号を付けて、ほかのページでもこの名前で呼びます。

| レイヤー | 内容 | 由来 |
|----------|------|------|
| L1 | 組み込みの文法語彙（助詞、助動詞、接続詞、連体詞、代名詞、形式名詞、感動詞） | ライブラリに内蔵 |
| L2 | コア語彙 | `core.dic` |
| L3 | バンドル済みユーザー辞書 | `user.dic` |
| L4 | 呼び出し側で読み込んだ辞書 | [実行時の読み込み](#実行時の読み込み)の各 API |

どの位置でも 4 つのレイヤーすべてを参照し、あるレイヤーが別のレイヤーのエントリを隠すことはありません。L1 は常にあり、`core.dic` と `user.dic` はインスタンスの生成時に自動で読み込みます。L4 は、消去するかインスタンスを破棄するまで残ります。L3 と L4 のエントリにはスコアの優遇があるため、ユーザー辞書の行は置き換え前の分割より選ばれやすくなります。ただし常に選ばれるわけではありません。[行が選ばれない場合](#when-a-row-does-not-win)を参照してください。

2 つのユーザー辞書レイヤーに由来するトークンは、どちらも[ユーザー辞書フラグ](#辞書との一致を確認する)を持ちます。npm パッケージ、PyPI ホイール、Go バインディングは `core.dic` と `user.dic` を埋め込むか同梱しているため、準備は要りません。

`core.dic` と `user.dic` をどこから読むかは、バインディングによって異なります。

| バインディング | `core.dic` と `user.dic` の読み込み元 |
|----------------|----------------------------------------|
| JavaScript | WASM モジュールに埋め込まれたものだけです。データディレクトリのオプションも環境変数もありません |
| Python | ホイールに同梱されたデータディレクトリだけです。`SUZUME_DATA_DIR` と `~/.suzume` は参照せず、`data_directory` 引数もありません |
| Go | `Options.DataDirectory` が設定されていればそれ。なければ、インスタンス生成時に `SUZUME_DATA_DIR` が設定されていればそのディレクトリ。どちらもなければ、パッケージ初期化時にユーザーキャッシュディレクトリへ展開した埋め込みのコピーです |
| C++ と C | `data_directory` が設定されていればそのディレクトリだけです。なければ、`SUZUME_DATA_DIR`、`~/.suzume`、インストール先のデータディレクトリ、`/usr/local/share/suzume`、`/usr/share/suzume`、`./data` のうち、各ファイルを持つ最初のディレクトリから読みます。`SUZUME_EMBED_DICT=ON` で構成したビルドは両ファイルを埋め込み、パスも環境変数も参照しません |
| ネイティブ CLI | C++ と同じ検索です。データディレクトリのフラグはありません。[環境変数](/ja/docs/cli#環境変数)を参照してください |

スキップオプションが効くのはインスタンスの作成時だけです。消去すると、そのインスタンスで読み込んだソース辞書とバイナリ辞書がすべて削除され、ほかの 3 つのレイヤーは残ります。

| バインディング | `core.dic` をスキップ | バンドル済み `user.dic` をスキップ | 呼び出し側で読み込んだ辞書を消去 |
|----------------|-----------------------|------------------------------------|----------------------------------|
| JavaScript | `skipCoreDictionary: true` | `skipBundledUserDictionary: true` | `clearUserDictionaries()` |
| Python | `skip_core_dictionary=True` | `skip_bundled_user_dictionary=True` | `clear_user_dictionaries()` |
| Go | `Options.SkipCoreDictionary` | `Options.SkipBundledUserDictionary` | `ClearUserDictionaries()`（`error` を返す） |
| C++ | `Options::skip_core_dictionary` | `Options::skip_bundled_user_dictionary` | `clearUserDictionaries()`（`Expected<void>` を返す） |
| C ABI | `suzume_options_t` の `skip_core_dictionary` | `suzume_options_t` の `skip_bundled_user_dictionary` | `suzume_clear_user_dictionaries(handle)` |
| CLI | `--skip-core-dictionary` | `--skip-bundled-user-dictionary` | 不要。辞書は 1 回の実行中だけ有効 |

`--skip-bundled-user-dictionary` がスキップするのはバンドル済みの `user.dic` だけです。`--dictionary` で渡したファイルは読み込まれます。

## 辞書との一致を確認する

各トークンは、ユーザー辞書に由来するかどうかを示すフラグを持ちます。バンドル済みユーザー辞書との一致も含みます。

| バインディング | フラグ |
|----------------|--------|
| JavaScript | `isUserDict` |
| Python | `is_user_dict` |
| Go | `IsUserDict` |
| C++ | `is_user_dict` |
| C ABI | `SUZUME_MORPHEME_USER_DICT` フラグ |

## 複合語を分割する {#splitting-a-compound}

`東京都庁前` のような辞書にない漢字の連続は、どの[モード](/ja/docs/analysis-modes#modes)でも 1 トークンのままです。構成要素を登録すると分割できます。

```tsv
東京	NOUN
都庁	NOUN
前	NOUN
```

| 入力 | 行がない場合 | 行がある場合 |
|------|--------------|--------------|
| 東京都庁前 | 東京都庁前 | 東京 / 都庁 / 前 |
| 東京都庁前を歩く | 東京都庁前 / を / 歩く | 東京 / 都庁 / 前 / を / 歩く |

`search` モードや `mergeCompounds` を使うと、3 つの名詞は `東京都庁前` に結合し直されます。

## 行が選ばれない場合 {#when-a-row-does-not-win}

行が選ばれるのは、その行を通る経路の総コストが、競合するどの経路よりも低いときです。別の経路のほうが低ければ負けます。`都庁` だけの行では `東京都庁前` は分割されません。連続全体を覆う 1 トークンのほうが、`東京` + `都庁` + `前` を通る経路よりコストが低いためです。原因を調べるには、次の順に確認します。

1. トークンの[ユーザー辞書フラグ](#辞書との一致を確認する)を見ます。どのトークンにも立っていなければ、その行は選ばれた経路に加わっていません。
2. ネイティブ CLI では、`suzume-cli analyze --compare -d rows.tsv "東京都庁前"` が、行がない場合の解析、ある場合の解析、その差分を表示します。`No structural difference` なら、行は何も変えていません。
3. `suzume-cli analyze --debug -d rows.tsv "東京都庁前"` は、ラティスの候補をコストとともに標準エラーへ出力します。ユーザー辞書の候補には `[dict:user]` の印が付き、最良の経路も表示されます。
4. 上の表のように隣り合う要素も登録するか、必要な境界をまたぐ長いエントリを登録します。`都庁前` の行を 1 つ足すと `東京` / `都庁前` になります。
5. [`scorerOptions`](/ja/docs/api#scorer-options) で `unary.user_dict_bonus`（既定は -2.0）を下げます。-4 にすると、`都庁` だけの行で `東京都庁前` が分割されます。この変更はすべてのユーザー辞書エントリに効きます。

`--compare` と `--debug` はネイティブ CLI だけにあります。

## バイナリ辞書 {#binary-dictionaries}

起動時間を短くしたい場合や、同じ辞書を繰り返し読み込む場合は、ソース TSV をコンパイルします。コンパイルにはネイティブの [`suzume-cli`](/ja/docs/installation#suzume-cli) が必要です。npm パッケージと PyPI ホイールには含まれていません。

```bash
suzume-cli dict compile user.tsv   # user.dic を書き出す
```

<DiagramBinaryDictFlow />

C ABI では `suzume_load_binary_dictionary()` で同じバイト列を読み込み、追加されたエントリ数を受け取ります。コンパイラとファイル構造は [ネイティブ CLI リファレンスの `dict`](/ja/docs/cli#dict) を参照してください。

## 永続化

呼び出し側で読み込んだ辞書はインスタンス内にあり、インスタンスを破棄すると失われます。アプリケーション側で TSV ソースまたはコンパイル済み `.dic` を保存し、新しいインスタンスごとに読み込んでください。

## 推奨事項

1. 実際のタブ文字を使った現行の TSV で作成します。
2. 現在の分割または品詞を修正したい語だけを追加します。
3. 活用形が必要な動詞と形容詞には `conj_type` を指定します。
4. 読み込みごとに、展開後エントリ数または各バインディングのエラーを確認します。
5. 代表的な文を解析し、ユーザー辞書フラグを確認します。

## 関連ページ

- [API リファレンス](/ja/docs/api) — 辞書メソッド、エラー、警告、トークンのフィールド。
- [C / C++ ライブラリ](/ja/docs/cpp) — C++ ラッパーと安定した C ABI。
- [Python API](/ja/docs/python) — Python の戻り値と例外。
- [Go バインディング](/ja/docs/go) — cgo API。
- [ネイティブ CLI](/ja/docs/cli) — 辞書ファイルのコンパイル、確認、読み込み。
