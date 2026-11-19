---
title: "Python バインディング：Python で日本語を解析"
description: "PyPI の suzume パッケージで日本語をトークン化します。コンストラクタのオプション、解析結果、Morpheme のフィールド、タグ生成、ユーザー辞書、エラーを説明します。"
---

# Python バインディング

[`suzume`](https://pypi.org/project/suzume/) パッケージは、Suzume のネイティブライブラリを呼び出す ctypes バインディングです。ホイールには共有ライブラリと同梱辞書が含まれます。

## 動作要件とインストール

Python 3.10 以上が必要です。PyPI では次の環境向けにバイナリホイールを公開しています。

- Linux x86_64（`manylinux2014` / `manylinux_2_17`）
- macOS arm64、macOS 11 以降

Windows、macOS x86_64、Linux arm64、その他のプラットフォームやアーキテクチャには対応していません。ソースディストリビューションも公開していないため、互換性のあるホイールがない環境では `pip install` できません。

::: code-group

```bash [pip]
pip install suzume
```

```bash [poetry]
poetry add suzume
```

```bash [uv]
uv add suzume
```

:::

ホイールをインストールすると `suzume` コマンドも使えるようになります。詳しくは [Python CLI](/ja/docs/python-cli) を参照してください。開発者向けのネイティブコマンド `suzume-cli` とは別のものです。

## クイックスタート

コンテキストマネージャーを使うと、終了時に `Suzume` のネイティブハンドルが解放されます。

```python
from suzume import Suzume

with Suzume() as analyzer:
    for morpheme in analyzer.analyze("東京都に住んでいます"):
        print(morpheme.surface, morpheme.pos, morpheme.base_form)
```

コンテキストマネージャーを使わない場合は、最後に `close()` を呼び出してください。`close()` は複数回呼び出しても安全です。ガベージコレクション時のハンドル解放はベストエフォート（`weakref.finalize`）で、保証されるのは `with` または `close()` による解放です。`close()` 後のインスタンスに `with` で入っても例外にはならず、最初のメンバー呼び出しで例外が発生します。

同じ `Suzume` インスタンスへの呼び出しは直列化されるため、複数の Python スレッドから安全に共有できます。ネイティブ解析を並列実行する場合は、ワーカーごとに別のインスタンスを作成してください。

## コンストラクタオプション

コンストラクタの引数はすべてキーワード専用です。無効なオプションは `SuzumeError` ではなく `ValueError` になります。

| オプション | 型 | 既定値 | 説明 |
|-----------|----|--------|------|
| `mode` | `Mode \| str` | `Mode.NORMAL` | 分割モード: `normal`、`search`、`split` |
| `preserve_vu` | `bool` | `True` | ヴ行をそのまま保持します。`false` にするとバ行に畳み込みます（`ヴァイオリン` → `バイオリン`） |
| `preserve_case` | `bool` | `True` | ASCII 英字の大文字・小文字を保持 |
| `preserve_symbols` | `bool` | `False` | 句読点などの `SYMBOL` を保持。内容を持つ記号と絵文字は設定にかかわらず `OTHER` として保持 |
| `lemmatize` | `bool` | `True` | 元の原形を補正後の原形に置き換えます。`False` では元の原形のまま残り、品詞と活用情報はどちらの場合も計算されます（[詳細](/ja/docs/analysis-modes#normalization-vs-lemma)） |
| `merge_compounds` | `bool` | `False` | 連続する名詞複合語を結合 |
| `skip_bundled_user_dictionary` | `bool` | `False` | 同梱ユーザー辞書を読み込まない |
| `skip_core_dictionary` | `bool` | `False` | 同梱コア辞書を読み込まない |
| `skip_env_config` | `bool` | `False` | スコアラー設定用の環境変数を無視 |
| `report_scorer_config` | `bool` | `False` | スコアラー設定の診断を `dictionary_warnings` に追加 |
| `scorer_options` | `str \| dict \| None` | `None` | JSON 文字列またはマッピングで指定するスコアラーの上書き設定（[キー一覧](/ja/docs/api#scorer-options)） |

真偽値のオプションには `True` か `False` だけを指定できます。`Suzume(preserve_vu="false")` は `ValueError: invalid preserve_vu: "false" (expected a boolean)` を送出します。`mode` に指定できるのは `normal`、`search`、`split` だけです（`Mode` のメンバーまたはその文字列値）。インストール済みのホイールは、同梱辞書を常にパッケージのディレクトリから読み込みます。`data_directory` 引数はなく、ホイールが `SUZUME_DATA_DIR` や `~/.suzume` を参照することもありません。同梱の `.dic` がないソースチェックアウトでは、ネイティブライブラリの検索順序にフォールバックします。各バインディングの読み込み元は[辞書レイヤー](/ja/docs/user-dictionary#dictionary-layers)で比較しています。

通貨・単位記号、矢印、技術記号、絵文字は、既定でも `OTHER` として残ります。`preserve_symbols` が制御するのは、`。` など句読点系の `SYMBOL` トークンです。

```python
from suzume import Mode, Suzume

with Suzume(
    mode=Mode.NORMAL,
    merge_compounds=True,  # search モードを使わずに名詞複合語を結合
    skip_env_config=True,
    scorer_options={"unary": {"user_dict_bonus": -3.0}},
) as analyzer:
    morphemes = analyzer.analyze("東京スカイツリーの展望台")
```

`mode` は後から変更できます。変更しても辞書は再読み込みされません。

```python
with Suzume() as analyzer:
    analyzer.mode = "split"
    assert analyzer.mode is Mode.SPLIT
```

各モードの分割動作は[解析モード](/ja/docs/analysis-modes#modes)を参照してください。

## 解析と正規化後テキスト

`analyze()` は `tuple[Morpheme, ...]` を返します。各トークンの `start` と `end` は正規化後テキスト上の Unicode コードポイントオフセットで、入力テキスト上の位置とは異なる場合があります。概念は[オフセット](/ja/docs/analysis-modes#offsets)を参照してください。

オフセットが参照する文字列も必要な場合は `analyze_with_normalized_text()` を使います。

```python
with Suzume(preserve_case=False) as analyzer:
    result = analyzer.analyze_with_normalized_text("ABCを検索")
    print(result.normalized_text)
    print(result.morphemes)
```

戻り値は dataclass `AnalysisResult`（`frozen=True, slots=True, kw_only=True`）で、`normalized_text: str` と `morphemes: tuple[Morpheme, ...]` を持ちます。結果の dataclass はキーワード引数でのみ構築でき、`__dict__` は持ちません。

## Morpheme のフィールド

`Morpheme` は `frozen=True, slots=True, kw_only=True` で宣言された dataclass です。

| フィールド | 型 | 説明 |
|-----------|----|------|
| `surface` | `str` | 正規化後テキスト中の表層形 |
| `pos` | `str` | 英語の[品詞](/ja/docs/glossary#pos)。例: `NOUN` |
| `base_form` | `str` | [原形](/ja/docs/glossary#lemma) |
| `pos_ja` | `str` | 日本語の品詞 |
| `conj_type` | `str \| None` | [活用型](/ja/docs/glossary#conjugation-type)。該当がなければ `None` |
| `conj_form` | `str \| None` | [活用形](/ja/docs/glossary#conjugation-form)。活用しない語では `None` |
| `extended_pos` | `str` | 安定した[拡張品詞](/ja/docs/glossary#extended-pos)コード |
| `start` | `int` | 正規化後テキストにおける開始 Unicode コードポイントオフセット |
| `end` | `int` | 正規化後テキストにおける終了 Unicode コードポイントオフセット |
| `is_user_dict` | `bool` | ユーザー辞書にマッチしたか |
| `is_formal_noun` | `bool` | こと・ものなどの[形式名詞](/ja/docs/glossary#formal-noun)か |
| `is_low_info` | `bool` | 低情報量の語としてマークされているか |
| `is_unknown` | `bool` | 未知語候補か |
| `is_from_dictionary` | `bool` | いずれかの辞書にマッチしたか |
| `score` | `float` | 解析器がトークンに付けたコスト。小さいほど尤もらしく、入力が異なる場合は比較できない |

`conj_type` は、活用するトークンでも `None` になることがあります。たとえば形容詞 `美しかっ` は `conj_form` が `連用形` ですが、`conj_type` は `None` です。形の判断には `pos`、`extended_pos`、`conj_form` を使ってください。

`pos` と `extended_pos` の値は[品詞ラベル](/ja/docs/pos-labels)を参照してください。

## タグ生成

`generate_tags()` は `tuple[Tag, ...]` を返します。各 `Tag` は `tag` と `pos` のフィールドを持ちます。

```python
with Suzume() as analyzer:
    tags = analyzer.generate_tags(
        "東京都の天気予報を確認する",
        pos_filter=["NOUN", "VERB"],
        max_tags=10,
    )
```

`pos_filter` には、品詞名の `str` 1 つか、品詞名の `list`、`tuple`、`set`、`frozenset` を指定できます。名前は `NOUN`、`VERB`、`ADJ`、`ADV`、`PARTICLE`、`AUX` の 6 つだけで、大文字・小文字を区別します。`NOUN` は代名詞（`PRON`）も含みます。既定値は `None` で、`None` または空のコンテナはフィルターを適用せず、フィルター可能な品詞（代名詞を含む名詞、動詞、形容詞、副詞、助詞、助動詞）をすべて選択します。その場合でも、接続詞、記号などその他の品詞は除外されます。代名詞は `exclude_low_info` で除外される場合があります。

それ以外の値は `ValueError` になります。整数（`0` を含む）、小文字の名前、ジェネレーター、`dict`、`bytes`、入れ子のリストが該当します。メッセージには、問題の値と受け付ける名前が含まれます。

```text
ValueError: invalid pos_filter: "adjective" (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)
```

`pos_filter` で品詞名を指定すると、その品詞が結果に含まれます。`PARTICLE` や `AUX` を指定すれば、`exclude_particles` や `exclude_auxiliaries` を変更しなくてもそのタグが返ります。

```python
with Suzume() as analyzer:
    particles = analyzer.generate_tags(
        "本を読む",
        pos_filter="PARTICLE",
        min_length=1,
    )
```

その他のオプションは次のとおりです。

| オプション | 型 | 既定値 | 説明 |
|-----------|----|--------|------|
| `exclude_basic` | `bool` | `False` | 原形がひらがなのみの語を除外 |
| `use_base_form` | `bool` | `True` | 表層形ではなく原形を使用 |
| `min_length` | `int` | `2` | タグの最小文字数（`0` から `4294967295`） |
| `max_tags` | `int` | `0` | 最大件数（`0` は無制限。`0` から `4294967295`） |
| `exclude_particles` | `bool` | `True` | 助詞を除外 |
| `exclude_auxiliaries` | `bool` | `True` | 助動詞を除外 |
| `exclude_formal_nouns` | `bool` | `True` | 形式名詞を除外 |
| `exclude_low_info` | `bool` | `True` | 低情報量の語を除外 |
| `remove_duplicates` | `bool` | `True` | 重複タグを除去 |

`min_length` と `max_tags` には整数と、`2.0` のように整数値の float を指定できます。小数、`NaN`、真偽値、負の値、`4294967295` を超える値は `ValueError` になります。

## ユーザー辞書

`load_user_dictionary()` はタブ区切りの辞書テキストを読み込みます。`str`、`bytes`、`bytearray`、`memoryview` を受け付け、バイト列はそのままライブラリに渡されます。戻り値は、活用形を展開した後にインストールされたエントリ数です。

```python
from suzume import Suzume

dictionary = "食べ直す\tVERB\tGODAN_SA\n"

with Suzume() as analyzer:
    expanded_count = analyzer.load_user_dictionary(dictionary)
    print(expanded_count)
```

`load_user_dictionary()` と `load_binary_dictionary()` はどちらも、インストールされたエントリ数を `int` で返します。この値は常に 1 以上です。エントリを 1 つもインストールできない辞書ソースや、解析できない形式（カンマ区切りの行など）は `SuzumeError` を送出します。UTF-8 でないソースは、`ErrorCode.PARSE` で、メッセージ `Dictionary entry is not valid UTF-8 at line N` の `SuzumeError` を送出します。ほかの型は `ValueError: invalid dictionary: 123 (expected a string or binary data)` を送出します。コンパイル済みの `.dic` 辞書は `load_binary_dictionary(bytes)` で読み込みます。`clear_user_dictionaries()` は呼び出し側が読み込んだ辞書を削除しますが、同梱ユーザー辞書は残します。

```python
from pathlib import Path
from suzume import Suzume

with Suzume() as analyzer:
    analyzer.load_binary_dictionary(Path("custom.dic").read_bytes())
    analyzer.clear_user_dictionaries()
```

`has_core_dictionary` は同梱コア辞書が読み込まれているかを返します。`dictionary_warnings` は辞書読み込み、解析、スコアラー設定の診断をタプルで返します。診断がなければ空です。

## エラー

ネイティブ処理の失敗時は、`RuntimeError` のサブクラスである `SuzumeError` が送出されます。`code` 属性は安定した `ErrorCode` 値なので、メッセージを解析せずに処理を分岐できます。`operation` 属性は失敗した呼び出しを、リテラル型 `Operation` の値（`"create"`、`"analyze"`、`"generate_tags"`、`"load_user_dictionary"`、`"load_binary_dictionary"`、`"clear_user_dictionaries"`、`"mode"`、`"dictionary_warnings"`、`"has_core_dictionary"`、`"version"`）で示します。メッセージはネイティブライブラリ自身のテキストです。コンストラクタは `SuzumeError(message, code=ErrorCode.INTERNAL, *, operation=None)` です。

```python
from suzume import ErrorCode, Suzume, SuzumeError

try:
    Suzume(scorer_options="{")
except SuzumeError as error:
    if error.code is ErrorCode.PARSE:
        print("invalid scorer configuration")
```

| `ErrorCode` | 値 |
|-------------|---:|
| `SUCCESS` | `0` |
| `INVALID_UTF8` | `1` |
| `DICTIONARY_LOAD_FAILED` | `2` |
| `FILE_NOT_FOUND` | `3` |
| `PARSE` | `4` |
| `OUT_OF_MEMORY` | `5` |
| `INVALID_INPUT` | `6` |
| `INTERNAL` | `7` |
| `UNKNOWN` | `255` |

`UNKNOWN` はバインディング用に予約された値で、`0` から `7` の範囲外のネイティブコードは `UNKNOWN` として報告されます。

| 状況 | 送出される例外 |
|------|---------------|
| ネイティブ側の失敗 | 対応する `ErrorCode` の `SuzumeError` |
| `close()` 後のインスタンスの使用（再度の `close()` を除く） | `INVALID_INPUT` で、メッセージ `Suzume instance has been released` の `SuzumeError`。この確認はオプションや引数の検証より先に行われます |
| 無効なオプションまたは引数。`mode`、`pos_filter`、サイズ、真偽値、型の違う `text`（`invalid text: 123 (expected a string)`）や辞書（`invalid dictionary: "x" (expected binary data)`）、テキスト・辞書データ・`scorer_options` に含まれる対になっていないサロゲート（`invalid text: contains an unpaired surrogate`） | `ValueError`（`SuzumeError` ではない） |

検証は決まった順序で行われます。`close()` 後の確認、`text`、ネイティブのオプション構造体の順に並んだオプションの順です。`pos_filter` に渡した `set` はソート順に検証されるため、同じ無効な集合は常に同じ名前を指摘します。

## API 概要

| メンバー | 説明 |
|---------|------|
| `Suzume(*, ...)` | 解析器を作成 |
| `analyze(text)` | `tuple[Morpheme, ...]` を返す |
| `analyze_with_normalized_text(text)` | `AnalysisResult` を返す |
| `generate_tags(text, *, ...)` | フィルター済みのキーワードタグを `tuple[Tag, ...]` で返す |
| `mode` | 解析モードを取得または変更 |
| `load_user_dictionary(source)` | TSV テキストまたはバイト列を読み込み、展開後エントリ数を返す |
| `load_binary_dictionary(data)` | コンパイル済み辞書を読み込み、エントリ数を返す |
| `clear_user_dictionaries()` | 呼び出し側が読み込んだ辞書を削除 |
| `dictionary_warnings` | 辞書とスコアラーの診断をタプルで返す |
| `has_core_dictionary` | コア辞書が読み込まれているかを返す |
| `close()` | ネイティブハンドルを解放 |
| `suzume.version()` | モジュールレベル関数。ネイティブライブラリのバージョンを返す |
| `suzume.__version__` | インストール済み Python パッケージのバージョン |

## 関連ページ

- [Python CLI](/ja/docs/python-cli) — ホイールがインストールする `suzume` コマンド。
- [ネイティブ CLI リファレンス](/ja/docs/cli) — 別配布の開発者向け `suzume-cli`。
- [はじめに](/ja/docs/getting-started) — 全バインディング共通の入門。
