---
title: "C / C++ ライブラリ：ネイティブに組み込む"
description: "C++17 ラッパーと C ABI で Suzume をネイティブコードに組み込みます。インストール、CMake と pkg-config、解析結果、モード、タグ生成、エラー、所有権、ABI 互換性を扱います。"
---

# C / C++ ライブラリ

Suzume にはネイティブの静的ライブラリ、任意でビルドする共有ライブラリ、2つの公開ヘッダーがあります。

| ヘッダー | 言語 | API |
|----------|------|-----|
| `suzume/suzume.hpp` | C++17 | ヘッダーオンリーの RAII ラッパー（`suzume::Tokenizer`） |
| `suzume/suzume_c.h` | C | C ABI（`suzume_*` 関数） |

C++ ラッパーは C ハンドルを所有し、結果を `std::string` と `std::vector` にコピーします。失敗は `suzume::Expected<T>` として返します。`Expected<T>` は値か `suzume::Error`（`code`、`message`、失敗した `operation`）のどちらかを持ちます。ラッパーは例外を投げず、エラーの状態で `value()` や `operator*` を呼ぶと `std::abort()` します。ただし、標準ライブラリによるメモリ確保は `std::bad_alloc` を投げる場合があります。

## 要件

- C++17 コンパイラ（GCC 9+、Clang 10+、Apple Clang 12+、MSVC 2019+）
- CMake 3.15 以降

コアは ICU や Boost などのサードパーティー製ランタイムに依存しません。ネイティブプログラムには C++ ランタイムとヒープが必要です。

## インストール

ライブラリ、ヘッダー、CMake パッケージ設定、pkg-config ファイル、CLI、コンパイル済み辞書をビルドしてインストールします。

```bash
git clone https://github.com/libraz/suzume.git
cd suzume
make install                 # /usr/local へ。PREFIX=/opt/suzume で変更可
```

`make install` は `suzume::suzume`（静的）と `suzume::suzume_shared`（共有）の両方をビルドします。辞書を埋め込まない場合、`core.dic` と `user.dic` は `<prefix>/share/suzume` にインストールされます。

## C++ の使い方

`analyzeWithNormalizedText()` は、オフセットの基準となる正規化済みテキストとトークンをまとめて返します。

```cpp
#include <cstdio>

#include "suzume/suzume.hpp"

int main() {
  auto tokenizer = suzume::Tokenizer::create();
  if (!tokenizer) {
    std::fprintf(stderr, "%s\n", tokenizer.error().message.c_str());
    return 1;
  }

  const auto result =
      tokenizer->analyzeWithNormalizedText("東京都に住んでいます");
  if (!result) {
    std::fprintf(stderr, "%s\n", result.error().message.c_str());
    return 1;
  }

  for (const suzume::Morpheme& m : result->morphemes) {
    std::printf("%s\t%s\t%s\n",
                m.surface.c_str(), m.pos.c_str(), m.base_form.c_str());
  }

  const auto tags = tokenizer->generateTags("東京スカイツリーに行きました");
  if (!tags) {
    std::fprintf(stderr, "%s\n", tags.error().message.c_str());
    return 1;
  }
  for (const suzume::Tag& tag : *tags) {
    std::printf("%s\t%s\n", tag.tag.c_str(), tag.pos.c_str());
  }
}
```

出力:

```text
東京都	NOUN	東京都
に	PARTICLE	に
住ん	VERB	住む
で	PARTICLE	で
い	AUX	いる
ます	AUX	ます
東京	NOUN
スカイツリー	NOUN
行く	VERB
```

`Tokenizer` を作る方法は `Tokenizer::create(const Options& = {})` だけで、`Expected<Tokenizer>` を返します。ハンドルを作る前に、ライブラリの ABI リビジョンとヘッダーのリビジョンを比較し（[ABI 互換性](#abi-互換性)を参照）、一致しなければ `ErrorCode::Internal` で失敗します。`analyze()` は `Expected<std::vector<Morpheme>>`、`analyzeWithNormalizedText()` は `Expected<AnalysisResult>` を返します。どちらも `std::string_view` を受け取るため、部分文字列を NUL 終端の一時コピーにする必要はありません。`Tokenizer` はムーブ専用で、デストラクタから `suzume_destroy()` を呼びます。

ムーブ元の `Tokenizer` は、`Expected` を返すすべてのメンバーから `Error{ErrorCode::InvalidInput, "Suzume instance has been released", ...}` を返します。`noexcept` のゲッターは安全に呼べます。`mode()` は `Mode::Normal`、`hasCoreDictionary()` は `false` を返し、`dictionaryWarnings()` は空のベクターを返します。

## C の使い方

範囲指定関数はポインターとバイト数を受け取ります。入力に含まれる U+0000 も保持します。

```c
#include <stdio.h>

#include "suzume/suzume_c.h"

int main(void) {
  if (suzume_abi_version() != SUZUME_ABI_VERSION) {
    fputs("Suzume header/library ABI mismatch\n", stderr);
    return 1;
  }

  suzume_t handle = suzume_create();
  if (handle == NULL) {
    fprintf(stderr, "%s\n", suzume_last_error());
    return 1;
  }

  static const char text[] = "東京都に住んでいます";
  suzume_result_t* result =
      suzume_analyze_n(handle, text, sizeof(text) - 1);
  if (result == NULL) {
    fprintf(stderr, "%s\n", suzume_last_error());
    suzume_destroy(handle);
    return 1;
  }

  for (size_t i = 0; i < result->count; ++i) {
    const suzume_morpheme_t* m = &result->morphemes[i];
    fwrite(m->surface, 1, m->surface_size, stdout);
    printf("\t%s\t", suzume_pos_label(m->pos));
    fwrite(m->base_form, 1, m->base_form_size, stdout);
    putchar('\n');
  }

  suzume_result_free(result);
  suzume_destroy(handle);
  return 0;
}
```

出力:

```text
東京都	NOUN	東京都
に	PARTICLE	に
住ん	VERB	住む
で	PARTICLE	で
い	AUX	いる
ます	AUX	ます
```

簡易関数の `suzume_analyze()`、`suzume_generate_tags()`、`suzume_generate_tags_with_options()` は NUL 終端入力を読みます。対応する `_n` 関数は明示したバイト範囲を読みます。`size` が0でも `text` を NULL にしてはいけません。空入力には `""` を渡します。

- `suzume_analyze_n(handle, text, size)`
- `suzume_generate_tags_n(handle, text, size)`
- `suzume_generate_tags_with_options_n(handle, text, size, options)`

どちらの `_with_options` 関数も、`options` に NULL を渡すと `suzume_init_tag_options()` が書き込む既定値を使います。

空入力は成功し、`count == 0` の結果を返します（NULL ではありません）。不正な UTF-8 は NULL を返し、最終エラーを設定します。

## 解析結果

`Tokenizer::analyzeWithNormalizedText()` は `suzume::AnalysisResult` を返します。C では `suzume_result_t` が対応します。

| C++ | C | 説明 |
|-----|---|------|
| `normalized_text` | `normalized_text`, `normalized_text_size` | 正規化済み UTF-8 とバイト長 |
| `morphemes` | `morphemes`, `count` | トークン配列と要素数 |

`start` と `end` は正規化済みテキスト上のコードポイント（文字）単位のオフセットで、`end` は含みません。UTF-8 のバイトオフセットではありません。

| C++ `Morpheme` | C `suzume_morpheme_t` | 説明 |
|----------------|-------------------------|------|
| `surface` | `surface`, `surface_size` | 表層形の UTF-8 ビューとバイト長 |
| `base_form` | `base_form`, `base_form_size` | 原形とバイト長 |
| `pos` / `pos_ja` | `pos` | C++ では英語／日本語ラベル、C では安定した `SUZUME_POS_*` コード。ラベルは `suzume_pos_label()`（英語）と `suzume_pos_label_ja()`（日本語）で取得 |
| `conj_type` | `conjugation_type` | C++ では日本語ラベルの `std::optional<std::string>`（該当しなければ `std::nullopt`）、C では安定した数値コード |
| `conj_form` | `conjugation_form` | C++ では日本語ラベルの `std::optional<std::string>`（該当しなければ `std::nullopt`）、C では安定した数値コード |
| `extended_pos` | `extended_pos` | C++ では安定したラベル、C では安定した数値コード |
| `start`, `end` | `start`, `end` | 正規化済みテキスト上の文字範囲 |
| `score` | `score` | トークンのコスト。小さいほど尤もらしく、入力が異なるスコア同士は比較できません |
| bool フィールド | `flags` | C++ では個別の bool、C ではビットフィールド |

C の文字列と配列は、それを含む結果から借用したものです。`normalized_text`、`surface`、`base_form` には U+0000 が含まれ得るため、`strlen()` ではなく明示されたサイズを使ってください。

`flags` のビットは次のとおりです。

| ビット | C++ フィールド／意味 |
|--------|----------------------|
| `SUZUME_MORPHEME_USER_DICT` | `is_user_dict` |
| `SUZUME_MORPHEME_FORMAL_NOUN` | `is_formal_noun` |
| `SUZUME_MORPHEME_LOW_INFO` | `is_low_info` |
| `SUZUME_MORPHEME_UNKNOWN` | `is_unknown` |
| `SUZUME_MORPHEME_FROM_DICTIONARY` | `is_from_dictionary` |
| `SUZUME_MORPHEME_CONJUGATABLE` | 活用フィールドが有効 |

## モードとオプション

C++ のモードは `Mode::Normal`、`Mode::Search`、`Mode::Split` です。C では `SUZUME_MODE_NORMAL`、`SUZUME_MODE_SEARCH`、`SUZUME_MODE_SPLIT` が対応します。

```cpp
suzume::Options options;
options.mode = suzume::Mode::Search;

auto tokenizer = suzume::Tokenizer::create(options);
if (!tokenizer) {
  return 1;
}
if (const auto changed = tokenizer->setMode(suzume::Mode::Split); !changed) {
  std::fprintf(stderr, "%s\n", changed.error().message.c_str());
  return 1;
}
const suzume::Mode current = tokenizer->mode();  // Mode::Split
```

`setMode()` は `Expected<void>` を返し、辞書を読み直さずにモードを切り替えます。`mode()` と `hasCoreDictionary()` は `noexcept` のゲッターです。

C のアクセサーは `suzume_set_mode()` と `suzume_mode()` で、モードの型は `suzume_mode_t` です。値は固定で、`SUZUME_MODE_NORMAL` は0、`SUZUME_MODE_SEARCH` は1、`SUZUME_MODE_SPLIT` は2、`SUZUME_MODE_INVALID` は255です。`suzume_mode()` が `SUZUME_MODE_INVALID` を返すのは NULL ハンドルのときだけで、C++ ラッパーはこの値を公開しません。

| C++ `Options` / C フィールド | 既定値 | 意味 |
|------------------------------|--------|------|
| `preserve_vu` | `true` | ヴ行をそのまま保持します。`false` にするとバ行に畳み込みます（`ヴァイオリン` → `バイオリン`） |
| `preserve_case` | `true` | ASCII の大文字／小文字を保持 |
| `preserve_symbols` | `false` | 句読点などの `SYMBOL` を保持。内容を持つ記号と絵文字は設定にかかわらず `OTHER` として保持 |
| `mode` | Normal | 解析モード |
| `lemmatize` | `true` | 元の原形を補正後の原形に置き換えます。`false` では元の原形のまま残り、品詞と活用情報はどちらの場合も計算されます（[詳細](/ja/docs/analysis-modes#normalization-vs-lemma)） |
| `merge_compounds` | `false` | 連続する複合名詞を結合 |
| `skip_bundled_user_dictionary` | `false` | 同梱ユーザー辞書の自動読み込みを省略 |
| `skip_core_dictionary` | `false` | コア辞書の自動読み込みを省略 |
| `skip_env_config` | `false` | ネイティブのスコアラー環境変数を無視 |
| `report_scorer_config` | `false` | スコアラー設定を辞書警告へ追加 |
| `scorer_options`（C は `scorer_options_json`） | 空 / NULL | JSON 形式のスコアラー上書き設定。C++ のフィールドは `std::string` で、C のフィールドが NUL 終端文字列のため、途中に NUL が含まれるとそれ以降は無視されます |
| `data_directory` | 空 / NULL | 排他的に使う辞書ディレクトリ。空なら通常の探索先を使用。すべてのバインディングにあるわけではなく、Python パッケージは同梱のデータディレクトリに固定し、WASM パッケージにはありません。[辞書レイヤー](/ja/docs/user-dictionary#dictionary-layers)を参照 |

通貨・単位記号、矢印、技術記号、絵文字は、既定のオプションでも `OTHER` として残ります。`preserve_symbols` が制御するのは、`。` など句読点系の `SYMBOL` トークンです。

C では構造体を初期化してからフィールドを変更します。

```c
suzume_options_t options;
suzume_init_options(&options);
options.mode = SUZUME_MODE_SEARCH;
suzume_t handle = suzume_create_with_options(&options);
```

いくつかの既定値が真なので、初期化を省略しないでください。ゼロ初期化は有効ですが既定値ではなく、`preserve_vu`、`preserve_case`、`lemmatize` が無効になります。`suzume_options_t` の文字列ポインターは、`suzume_create_with_options()` の呼び出し中だけ借用されます。NULL を渡すと `suzume_create()` と同じく、すべて既定値になります。

## タグ生成

`Tag` は `tag` と英語の `pos` ラベルを持ちます。C の `suzume_tags_t` は、並行する `tags` 配列と数値 `pos` 配列を返します。

```cpp
suzume::TagOptions options;
options.pos_filter = {suzume::TagPos::Noun, suzume::TagPos::Particle};
options.min_length = 1;
options.max_tags = 10;

const auto tags =
    tokenizer->generateTags("東京都の天気予報を確認する", options);
if (!tags) {
  return 1;
}
for (const suzume::Tag& tag : *tags) {
  std::printf("%s\t%s\n", tag.tag.c_str(), tag.pos.c_str());
}
```

出力:

```text
東京都	NOUN
の	PARTICLE
天気予報	NOUN
を	PARTICLE
確認	NOUN
```

`generateTags(text, options = {})` は `Expected<std::vector<Tag>>` を返します。既定の `min_length = 2` では1文字の助詞が落ちるため、ここでは `min_length = 1` を指定しています。

| `TagOptions` / C フィールド | 既定値 | 意味 |
|-----------------------------|--------|------|
| `pos_filter` | 空 / `0` | C++ は `std::vector<TagPos>`（`Noun`、`Verb`、`Adj`、`Adv`、`Particle`、`Aux`）で、重複は無視されます。C は `SUZUME_TAG_POS_*` の `suzume_tag_pos_t` ビットマスク。空または0はフィルター可能な全品詞（代名詞を含む名詞、動詞、形容詞、副詞、助詞、助動詞） |
| `exclude_basic` | `false` | 原形がひらがなのみの基本語を除外 |
| `use_base_form` | `true` | 表層形ではなく原形からタグを生成 |
| `min_length` | `2` | 最小文字数 |
| `max_tags` | `0` | 最大タグ数。0 は無制限 |
| `exclude_particles` | `true` | `pos_filter` で指定しない限り助詞を除外 |
| `exclude_auxiliaries` | `true` | `pos_filter` で指定しない限り助動詞を除外 |
| `exclude_formal_nouns` | `true` | 形式名詞を除外 |
| `exclude_low_info` | `true` | 情報量の低い語を除外 |
| `remove_duplicates` | `true` | 重複タグを除去 |

フィルタービットは `SUZUME_TAG_POS_NOUN`、`SUZUME_TAG_POS_VERB`、`SUZUME_TAG_POS_ADJECTIVE`、`SUZUME_TAG_POS_ADVERB`、`SUZUME_TAG_POS_PARTICLE`、`SUZUME_TAG_POS_AUXILIARY` です。名詞ビットには代名詞も含まれます。その他の品詞は常に除外され、代名詞も `exclude_low_info` で除外される場合があります。C では `pos_filter` のビット n が `SUZUME_POS_*` コード n+1 を選びます。0 以外の `pos_filter` はホワイトリストとして働き、上記以外のビットは何も選ばないため、そのようなビットだけのマスクではタグが生成されません。

品詞を指定するとその品詞が許可されます。`exclude_particles` と `exclude_auxiliaries` が効くのは、0 以外の `pos_filter` が指定していない品詞だけです。オプション構造体では既定値と明示した値を区別できないため、`pos_filter = {TagPos::Particle}` なら `exclude_particles = true` を明示しても助詞が返ります。`exclude_formal_nouns`、`exclude_low_info`、`exclude_basic`、`min_length` は引き続き適用されます。

C では `suzume_init_tag_options()` を呼んでからフィールドを変更し、`suzume_generate_tags_with_options()` または対応する `_n` 関数へ渡します。`options` に NULL を渡すことも可能で、同じ既定値を使います。

## ラベル、エラー、辞書 {#labels-errors-and-dictionaries}

C ABI は安定した数値コードを使います。次の関数は静的ラベルを返します。解放しないでください。いずれも NULL を返しません。未知または範囲外のコードに対しては、`suzume_pos_label()` が `"OTHER"`、`suzume_pos_label_ja()` が `"その他"`、`suzume_extended_pos_label()` が `"UNKNOWN"`、2つの活用ラベル関数が `""` を返します。

- `suzume_pos_label()`
- `suzume_pos_label_ja()`
- `suzume_extended_pos_label()`
- `suzume_conjugation_type_label()`
- `suzume_conjugation_form_label()`

それ以外のエントリポイントは、失敗を NULL、0、または偽相当のコードで通知します。直後に `suzume_last_error()` と `suzume_last_error_code()` を読んでください。メッセージはスレッドローカルの借用文字列で、後続の C API 呼び出しが消去または置換すると無効になります。読み取り専用の問い合わせ（`suzume_mode()`、`suzume_has_core_dictionary()`、辞書警告の取得関数）は、成功しても直前の診断を消しません。安定したコードには `SUZUME_ERROR_SUCCESS`（0）のほか、不正 UTF-8、辞書、ファイル、解析、メモリ不足、不正入力、内部エラー（7）があります。255 はバインディング用に予約されており、ライブラリが返すことはありません。

C++ では同じ値を `suzume::ErrorCode`（`Success`、`InvalidUtf8`、`DictionaryLoadFailed`、`FileNotFound`、`Parse`、`OutOfMemory`、`InvalidInput`、`Internal`）と `Unknown = 255` で表し、`errorCodeFromNative(int)` は 0 から 7 の範囲外の値を `Unknown` に対応づけます。`Error::message` はネイティブのテキストそのままで、ライブラリがテキストを返さなかった場合は `<operation> failed` になります。`Error::operation` は `create`、`analyze`、`generate_tags`、`load_user_dictionary`、`load_binary_dictionary`、`clear_user_dictionaries`、`mode` のいずれかです。

ユーザー辞書 API は追加式です。

| C++ | C | 用途 |
|-----|---|------|
| `Expected<std::size_t> loadUserDictionary(std::string_view)` | `size_t suzume_load_user_dictionary(handle, data, size)` | UTF-8 TSV ソースを読み込み、登録件数を返す |
| `Expected<std::size_t> loadBinaryDictionary(std::string_view bytes)` | `size_t suzume_load_binary_dictionary(handle, data, size)` | コンパイル済み `.dic` をメモリから読み込み、登録件数を返す |
| `Expected<void> clearUserDictionaries()` | `int suzume_clear_user_dictionaries(handle)` | 呼び出し側が追加した辞書を削除。同梱ユーザー辞書は保持 |
| `hasCoreDictionary()` | `suzume_has_core_dictionary()` | コア辞書（[L2](/ja/docs/user-dictionary#dictionary-layers)）が読み込まれているか確認 |
| `dictionaryWarnings()` | `suzume_dictionary_warning_count()`, `suzume_dictionary_warning()` | 読み込み、解析、スコアラーの診断を取得。`dictionaryWarnings()` はコピーした `std::vector<std::string>` を返す |

現在の TSV 行は `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]` 形式です。

```cpp
const auto loaded =
    tokenizer->loadUserDictionary("東京スカイツリー\tNOUN\n");
if (!loaded) {
  std::fprintf(stderr, "%s\n", loaded.error().message.c_str());
  return 1;
}
std::printf("%zu\n", *loaded);  // 1
```

C++ では、読み込みの失敗は返される `Error` で表します。空のソースは `InvalidInput`、読み込める項目のないソースは `Parse` で失敗します。C では2つのローダーとも登録件数を返し、0 は失敗を表して `suzume_last_error()` と `suzume_last_error_code()` が設定されるため、直後に読んでください。読み込みに失敗しても、そのハンドルに読み込み済みの辞書は保持されます。`suzume_dictionary_warning()` が返すのは Suzume が所有するスレッドローカルのコピーで、同じスレッドで次の警告を取得するか、ハンドルを破棄するまで有効です。保持するにはコピーしてください。

リンク中のライブラリのバージョンは、C++ では `suzume::version()`、C では `suzume_version()` から取得できます。どちらもライブラリの SemVer 文字列を返します。

## 所有権とメモリ確保失敗

NULL でない `suzume_result_t*` は、必ず `suzume_result_free()` でちょうど1回解放してください。配列と文字列も同時に無効になります。`suzume_tags_t*` と `suzume_tags_free()` にも同じ規則が適用されます。各ハンドルは `suzume_destroy()` で破棄します。3つの解放／破棄関数は NULL を受け取れます。

C++ 例外が C ABI を越えることはありません。例外を有効にしたネイティブビルドでは、メモリ確保失敗を所定の失敗戻り値と `SUZUME_ERROR_OUT_OF_MEMORY` に変換します。WASM パッケージを含む `-fno-exceptions` ビルドはメモリ確保失敗から回復できず、処理を終了します。C++ ラッパーは成功した C の結果を標準ライブラリのコンテナーへコピーするため、そのメモリ確保が `std::bad_alloc` を投げる場合があります。

## ABI 互換性

現在の C ABI リビジョンは2です。

```c
if (suzume_abi_version() != SUZUME_ABI_VERSION) {
  /* 続行前に、ヘッダーとライブラリを揃えて再コンパイルまたは再配置する。 */
  return 1;
}
```

C++ では `Tokenizer::create()` がこの確認を行います。C では、ヘッダーと、リンクまたは動的読み込みするライブラリを別々に取得する場合に、ライブラリが返した構造体を使う前にこの比較を行ってください。不一致ならサイズやフィールドオフセットを信用できません。配置済みライブラリのヘッダーで利用側を再コンパイルするか、ヘッダーに合うライブラリを配置してください。シンボルの削除やシグネチャ変更はリンク時またはロード時にも失敗します。

`suzume_sizeof_*()` と `suzume_offsetof_*()` は、バインディング生成と ABI テストがライブラリ側の構造体レイアウトを調べるための基準です。ABI リビジョン比較の代わりにはなりません。

インストール済みの CMake パッケージと pkg-config メタデータを使うと、通常は同じプレフィックスのヘッダーとライブラリを参照できます。

```cmake
find_package(suzume CONFIG REQUIRED)

target_link_libraries(myapp PRIVATE suzume::suzume)          # 静的
# target_link_libraries(myapp PRIVATE suzume::suzume_shared) # ビルド済みなら共有
```

静的アーカイブへリンクする C 実行ファイルは C++ リンカードライバーを使います。

```cmake
set_target_properties(myapp PROPERTIES LINKER_LANGUAGE CXX)
```

pkg-config では次のようにします。

```bash
cc -c myapp.c $(pkg-config --cflags suzume) -o myapp.o
c++ myapp.o $(pkg-config --libs suzume) -o myapp
```

実行可能な C / C++ プログラムと、単独の `find_package` 利用側プログラムは [`examples/`](https://github.com/libraz/suzume/tree/main/examples) にあります。

## 辞書の組み込み

`-DSUZUME_EMBED_DICT=ON` で設定するか、簡易ターゲットを使います。

```bash
make embedded
```

`core.dic` と `user.dic` が静的ライブラリへ埋め込まれ、辞書ファイルの探索を行わなくなります。スコアラー設定は `SUZUME_SCORER_CONFIG` を読み得るため、環境変数で指定されたファイルも参照させない場合は `Options::skip_env_config = true`（または同名の C オプションフィールド）を指定します。C++ ランタイムとヒープを持つホスト型組み込み／RTOS で利用できます。freestanding のベアメタルは対象外です。

## シンボルの可視性

`suzume_c.h` は、すべてのエントリポイントに `SUZUME_EXPORT` を付けています。展開結果を決めるマクロは次のとおりです。

| マクロ | 定義する側 | 効果 |
|-------|------------|--------|
| `SUZUME_EXPORTS` | 共有ライブラリをコンパイルするビルド | シンボルをエクスポート（Windows では `dllexport`、その他では既定の可視性） |
| `SUZUME_STATIC` | `suzume::suzume` の CMake ターゲット（利用側へ伝播） | 装飾なし |
| どちらもなし | 共有ライブラリの利用側 | インポート（Windows では `dllimport`） |

インストールされた CMake ターゲットや pkg-config 経由でリンクすれば、これらは正しく設定されます。`SUZUME_STATIC` を自分で定義するのは、CMake ターゲットを使わずに Windows で静的アーカイブをリンクするときだけです。定義しないとヘッダーが関数を `dllimport` として宣言し、リンクに失敗します。利用側で `SUZUME_EXPORTS` を定義してはいけません。

## スレッド安全性

ハンドルは可変な解析状態を持ちます。1つのハンドルで解析やタグ生成を並行実行しないでください。スレッドごとに `Tokenizer` または `suzume_t` を1つ使うか、アクセスを直列化します。異なるハンドルは並行して使えます。

## 関連ページ

- [品詞ラベル](/ja/docs/pos-labels) — 品詞と拡張品詞の値。
- [ネイティブビルド](/ja/docs/native-build) — ソースビルドのオプション。
- [はじめに](/ja/docs/getting-started) — その他のバインディング。
