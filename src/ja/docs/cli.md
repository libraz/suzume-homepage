---
title: "suzume-cli：ネイティブ開発 CLI リファレンス"
description: "ネイティブ開発用コマンド suzume-cli のリファレンスです。複数の出力形式での解析、辞書のコンパイルと検証、トークン化テストとベンチマークの実行方法を説明します。"
---

# ネイティブ開発 CLI リファレンス

`suzume-cli` は Suzume のネイティブ開発コマンドです。解析に加えて、辞書のコンパイルと検証、テスト、ベンチマークを提供します。

Python ホイールは、解析に絞った別の `suzume` コマンドをインストールします。そちらは [Python CLI](/ja/docs/python-cli) を参照してください。

このページはコマンドの使い方を説明します。バイナリをソースからビルドする方法は [ネイティブビルド](/ja/docs/native-build) を参照してください。

## CLI 概要

`suzume-cli` には `analyze`、`dict`、`test` の3つのサブコマンドがあり、これに加えてユーティリティコマンドとして `version` と `help` を備えています。`suzume-cli --version` は `suzume-cli <version>` の 1 行だけを出力します。`suzume-cli --help` の出力は次のとおりです。

```text
suzume-cli - Japanese tokenizer

Usage:
  suzume-cli [command] [options] [arguments]

Commands:
  analyze     Tokenize text (default)
  dict        Dictionary management
  test        Verification and testing
  version     Show version information
  help        Show this help
Use 'suzume-cli [command] --help' for command-specific help.

Global Options:
  -d, --dictionary PATH             Load a user dictionary; .dic is binary, anything else source (repeatable)
  -m, --mode MODE                   Analysis mode: normal, search, split
  -f, --format FMT                  Output format: tsv (default), json, chasen, tags
  -V, --verbose                     Verbose output
  -VV, --very-verbose               Very verbose output (includes lattice dump)
  --debug                           Write lattice diagnostics to stderr; preserves the selected output format
  --skip-core-dictionary            Skip the auto-loaded core.dic
  --skip-bundled-user-dictionary    Skip only the bundled user.dic; -d dictionaries still load
  --skip-env-config                 Ignore scorer configuration environment variables
  --compare                         Write user-dictionary comparison diagnostics to stderr; preserves output format
  --no-preserve-vu                  Normalize ヴ to ビ etc. (default: preserve)
  --no-preserve-case                Convert ASCII to lowercase (default: preserve)
  --preserve-symbols                Keep punctuation-like SYMBOL tokens (emoji and content symbols stay OTHER either way)
  --no-lemmatize                    Keep dictionary base forms without post-analysis correction
  --merge-compounds                 Merge consecutive noun compounds
  --tag-no-exclude-particles        Keep particles in tag output
  --tag-no-exclude-auxiliaries      Keep auxiliaries in tag output
  --tag-no-exclude-formal-nouns     Keep formal nouns in tag output
  --tag-no-exclude-low-info         Keep low-information words in tag output
  --tag-exclude-basic               Exclude hiragana-only basic words
  --tag-no-remove-duplicates        Keep duplicate tags
  --tag-no-use-base-form            Use the surface instead of the base form for tags
  --tag-pos-filter NAME             Keep only NOUN, VERB, ADJ, ADV, PARTICLE, or AUX (repeatable)
  --tag-min-length N                Minimum tag length (default: 2)
  --tag-max-tags N                  Maximum tags (default: 0, unlimited)
  -h, --help                        Show this help
  -v, --version                     Show the version

Long options that take a value also accept --option=value.
--tag-* options require -f tags.
Text operands are joined with spaces; with none, text is read from stdin.

Output Formats:
  tsv                    surface TAB pos TAB base_form TAB start TAB end (default)
  json                   JSON format
  chasen                 ChaSen-like format (Japanese POS, conjugation info)
  tags                   tag TAB pos, one per line
  TAB formats escape backslash, TAB, CR, and LF as \\, \t, \r, and \n
  Morpheme start/end offsets refer to normalized text; JSON includes it as normalized_text

Environment:
  SUZUME_DEBUG           Debug level: 1=basic, 2=detailed, 3=trace
  SUZUME_SCORER_CONFIG   Path to a scorer-options JSON file
  SUZUME_SCORER_{SECTION}_{KEY}
                         Override one scorer option; sections are JOIN, SPLIT,
                         UNARY, BIGRAM, VERB, and INFL

Examples:
  suzume-cli "text"                  Analyze text
  suzume-cli analyze -f json "text"  Analyze with JSON output
  suzume-cli dict compile user.tsv   Compile dictionary
  suzume-cli dict -i user.tsv        Interactive dictionary editor
```

## analyze

日本語テキストをトークン化します。既定のコマンドなので `analyze` は省略できます。

```bash
# 基本的な使い方
suzume-cli "東京スカイツリーに行きました"

# コマンドを明示
suzume-cli analyze "東京スカイツリーに行きました"

# 標準入力から読み込み
echo "東京スカイツリーに行きました" | suzume-cli
```

位置引数を渡すと、CLI はそれらを半角スペース 1 つで連結します。引数がなく非対話的な標準入力がある場合は、1 つの文書として読み込みます。解析前に先頭の UTF-8 BOM と末尾の LF 1 個（または CRLF）を取り除き、途中の改行は保持します。引数がなく標準入力が対話的な端末の場合は、`suzume-cli: error: no input text provided` と出力して終了コード `2` で終わります。明示的な空文字列（`""`）と、空または改行のみの標準入力は有効な入力で、何も出力せず終了コード `0` で終わります。

### 出力形式

`-f, --format` フラグで出力の形を選びます。既定は `tsv` です。TAB 区切りの形式では、フィールド内のバックスラッシュ、TAB、CR、LF を `\\`、`\t`、`\r`、`\n` にエスケープします。

| 形式 | 説明 |
|--------|-------------|
| `tags` | 内容語の `タグ` TAB `品詞` の組（[タグ抽出](#tag-extraction)を参照） |
| `json` | 解析・デバッグ用フィールドを含む構造化 JSON |
| `tsv` | 既定。`表層形` TAB `品詞` TAB `原形` TAB `開始位置` TAB `終了位置` |
| `chasen` | ChaSen 風の形式（日本語の品詞名と活用情報。活用型と活用形の列は、トークンがその値を持つときだけ値が入ります。値を持てるのは `VERB`、`ADJ`、`AUX` のトークンだけで（`美しい` は活用形だけを持ち、活用型は持ちません）、それ以外は `*` です） |

```bash
# 既定（tsv）: 表層形 TAB 品詞 TAB 原形 TAB 開始位置 TAB 終了位置
# （実際の列区切りはタブ。ここでは見やすさのためスペースで揃えています）
suzume-cli "食べている"
# 食べ    VERB        食べる    0    2
# て      PARTICLE    て        2    3
# いる    AUX         いる      3    5

# JSON
suzume-cli -f json "食べている"

# タグのみ
suzume-cli -f tags "東京スカイツリーに行きました"
# 東京            NOUN
# スカイツリー    NOUN
# 行く            VERB

# TSV を明示（表層形, 品詞, 原形, 開始位置, 終了位置）
suzume-cli -f tsv "食べている"

# ChaSen 風の形式（日本語品詞、活用情報）
suzume-cli -f chasen "食べている"
```

JSON 出力は、トップレベルに `input`、`normalized_text`、`morphemes` を持つオブジェクトです。各トークンには `surface`、`pos`、`base_form`、`pos_ja`、`conj_type`、`conj_form`、`extended_pos`、`start`、`end`、`is_user_dict`、`is_formal_noun`、`is_low_info`、`is_unknown`、`is_from_dictionary`、`score` がこの順で含まれます。`conj_type` と `conj_form` は該当がなければ `null` です。`start` と `end` は `normalized_text` 内の Unicode コードポイントオフセットです。

### 解析モード

```bash
# 通常モード（既定）
suzume-cli -m normal "API開発と高層ビル群"
# API開発 / と / 高層 / ビル / 群

# 検索モード（名詞複合語を保持）
suzume-cli -m search "API開発と高層ビル群"
# API開発 / と / 高層ビル群

# 分割モード（細粒度の分割）
suzume-cli -m split "API開発と高層ビル群"
# API / 開発 / と / 高層 / ビル / 群
```

### オプション

| オプション | 説明 |
|--------|-------------|
| `-f, --format FMT` | 出力形式: `tsv`（既定）, `json`, `chasen`, `tags` |
| `-m, --mode MODE` | 解析モード: `normal`, `search`, `split` |
| `-d, --dictionary PATH` | ユーザー辞書を読み込み（複数指定可） |
| `--no-lemmatize` | 解析後の原形補正をせず、元の原形のまま残します。品詞と活用情報は変わりません（[詳細](/ja/docs/analysis-modes#normalization-vs-lemma)） |
| `--merge-compounds` | 連続する名詞複合語を結合（既定は無効） |
| `--no-preserve-vu` | ヴ行をバ行に畳み込みます（`ヴァイオリン` → `バイオリン`）。既定では保持します |
| `--no-preserve-case` | ASCII を小文字に変換（既定: 保持） |
| `--preserve-symbols` | 句読点などの `SYMBOL` を出力に保持（既定：除去）。内容を持つ記号と絵文字は設定にかかわらず `OTHER` として保持 |
| `--skip-bundled-user-dictionary` | 同梱の `user.dic` を読み込まない（`-d` で指定した辞書は読み込まれる） |
| `--skip-core-dictionary` | 自動で読み込まれる `core.dic` を読み込まない |
| `--skip-env-config` | スコアラー設定用の環境変数を無視 |
| `--compare` | ユーザー辞書あり/なしの比較（診断は stderr に出力され、出力形式は変わらない） |
| `--debug` | ラティス候補とスコアを表示（stderr に出力され、出力形式は変わらない） |
| `-V, --verbose` | 詳細出力 |
| `-VV, --very-verbose` | より詳細な出力（ラティスダンプを含む） |

グローバルフラグとして `-v, --version` と `-h, --help` も使えます。`--format` や `--mode` に未対応の値を渡すと使い方エラー（終了コード `2`）になります（例: `suzume-cli: error: invalid mode: fast (expected one of: normal, search, split)`）。値を取る長いオプションは `--option=value` 形式でも指定できます（例: `--mode=search`、`--tag-min-length=1`）。

値を取るオプションは、`-` で始まる 2 文字以上の次の引数を値として受け取りません。`suzume-cli: error: missing value for <入力したとおりのオプション名>` と出力して終了コード `2` で終わります（例: `--tag-max-tags -1` は `missing value for --tag-max-tags`）。`-` だけの引数は値として扱われます。`-` で始まる値を渡すには、長いオプションで `--option=value` と書きます。

### 環境変数

| 変数 | 効果 |
|----------|--------|
| `SUZUME_DATA_DIR` | データルート。`analyze` は `core.dic` と `user.dic` をまずここで探し、続いて `~/.suzume`、インストール先のデータディレクトリ（`<prefix>/share/suzume`）、`/usr/local/share/suzume`、`/usr/share/suzume`、`./data` の順に探して、ファイルごとに最初に見つかったものを読み込みます（Windows ではホームとシステムのパスの代わりに `%USERPROFILE%\.suzume` と `%ProgramData%\suzume` を探します）。`dict lookup` は `./data` の代わりにこのルート配下の `core/*.tsv` と `user/*.tsv` を読みます。ほかのバインディングは[辞書レイヤー](/ja/docs/user-dictionary#dictionary-layers)で比較しています |
| `SUZUME_DEBUG` | stderr に出すデバッグログのレベル。`1` が基本、`2` が詳細、`3` がトレース。`--debug` はレベル `1` を設定します。`ENABLE_DEBUG_LOG` を有効にしたビルドでのみ働きます（ネイティブビルドでは既定で有効） |
| `SUZUME_SCORER_CONFIG` | スコアラーオプションを上書きする JSON ファイルのパス |
| `SUZUME_SCORER_{SECTION}_{KEY}` | スコアラーオプションを 1 つ上書きします。`SECTION` は `JOIN`、`SPLIT`、`UNARY`、`BIGRAM`、`VERB`、`INFL` のいずれか、`KEY` はオプションのフィールド名です。[キー](/ja/docs/api#scorer-options)はほかのバインディングと共通です |

<DiagramScorerConfig />

JSON ファイルに未知のセクションやキーがあると、無視せずに拒否します。

### タグ抽出 {#tag-extraction}

`-f tags` を指定すると、Suzume は内容語のタグを抽出し、情報量の少ないトークンを既定で除きます。次のフラグでタグ集合に何を残すかを調整できます。`--tag-*` フラグは `-f tags` と一緒にしか使えません。ほかの形式と組み合わせると、`analyze` は `suzume-cli: error: --tag-* options require -f tags` と出力して終了コード `2` で終わります。

| オプション | 既定 | 説明 |
|--------|---------|-------------|
| `--tag-no-exclude-particles` | 無効 | 助詞をタグに残す |
| `--tag-no-exclude-auxiliaries` | 無効 | 助動詞をタグに残す |
| `--tag-no-exclude-formal-nouns` | 無効 | 形式名詞（こと、もの等）を残す |
| `--tag-no-exclude-low-info` | 無効 | 情報量の少ないトークンを残す |
| `--tag-no-remove-duplicates` | 無効 | 重複を除去せずそのまま残す |
| `--tag-no-use-base-form` | 無効 | 原形ではなく表層形を使う |
| `--tag-pos-filter NAME` | すべて | 1 つの品詞（`NOUN`、`VERB`、`ADJ`、`ADV`、`PARTICLE`、`AUX`）を残す。複数指定可。`PARTICLE` や `AUX` を指定すれば、追加のフラグなしでそれらを残す |
| `--tag-exclude-basic` | 無効 | 原形がひらがなのみのタグを除外 |
| `--tag-min-length N` | `2` | タグの最小文字数（`0` から `4294967295`） |
| `--tag-max-tags N` | `0` | タグの最大数（`0` = 無制限。`0` から `4294967295`） |

未知の名前を渡すと `suzume-cli: error: invalid --tag-pos-filter value: noun (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)` と出力して終了コード `2` で終わります。長さや件数に `4294967295` を超える値を渡した場合も使い方エラーで、終了コード `2` になります（例: `suzume-cli: error: invalid --tag-min-length value: 4294967296`）。

```bash
# 助詞と助動詞を残し、1文字のタグも許可
suzume-cli -f tags --tag-no-exclude-particles --tag-no-exclude-auxiliaries --tag-min-length 1 "本を読む"
# 本    NOUN
# を    PARTICLE
# 読む  VERB

# 助詞と助動詞だけを残す
suzume-cli -f tags --tag-pos-filter PARTICLE --tag-pos-filter AUX --tag-min-length 1 "本を読む"
# を    PARTICLE

# 表層形を使い、先頭5件のタグに絞る
suzume-cli -f tags --tag-no-use-base-form --tag-max-tags 5 "東京スカイツリーに行きました"
# 東京            NOUN
# スカイツリー    NOUN
# 行き            VERB
```

### ユーザー辞書

`-d, --dictionary PATH` はソース（`.tsv`）またはバイナリ（`.dic`）の辞書を読み込み、複数回指定できます。各辞書の読み込みで出た警告は、その読み込みの直後に stderr へ出力されます（例: `warning: Skipped 6 duplicate expanded dictionary entries`）。`-V` を付けると、読み込みに成功したときに `info: loaded dictionary: PATH` も出力します。読み込めないファイルがあると、コマンドは終了コード `1` で終わります。

```text
suzume-cli: error: failed to load dictionary: /nonexistent.dic: Failed to open binary dictionary file: /nonexistent.dic
```

### 使用例

```bash
# ユーザー辞書を指定
suzume-cli -d user.dic "ChatGPTを使う"

# ユーザー辞書あり/なしの比較
suzume-cli --compare -d user.dic "ChatGPTを使う"

# 同梱のユーザー辞書、またはコア辞書を読み込まない
suzume-cli --skip-bundled-user-dictionary "ChatGPTを使う"
suzume-cli --skip-core-dictionary "ChatGPTを使う"

# 名詞複合語を結合
suzume-cli --merge-compounds "東京都新宿区"

# 原形補正なしで解析
suzume-cli --no-lemmatize "蠢いている"
# 蠢い    VERB    蠢い    0    2   （先頭のトークン。補正ありでは原形が 蠢く）

# ヴの正規化
suzume-cli --no-preserve-vu "ヴァイオリン"
# バイオリン    NOUN    バイオリン    0    5
```

## dict

辞書の作成、編集、コンパイル、検証を行います。

### サブコマンド

```bash
# 新しい辞書ファイルを作成
suzume-cli dict new user.tsv

# TSV をバイナリ（.dic）にコンパイル
suzume-cli dict compile user.tsv           # → user.dic（既存ファイルは上書きしない）
suzume-cli dict compile user.tsv user.dic  # user.dic を明示して置き換える
suzume-cli dict compile user.tsv out.dic   # 出力先を指定
suzume-cli dict compile a.tsv b.tsv out.dic   # 複数の入力を 1 つのファイルにまとめる
suzume-cli dict compile --filter-trivial user.tsv   # 3 文字以上の純漢字・純カタカナのエントリを除く

# バイナリを TSV に逆コンパイル（--force なしでは上書きしない）
suzume-cli dict decompile user.dic         # → user.dump.tsv

# 辞書を検証（"OK: N entries, no errors" と出力）
suzume-cli dict validate user.tsv

# 辞書情報を表示
suzume-cli dict info user.tsv

# 組み込みエントリ、core/user の TSV ソース、追加パスで単語を検索
suzume-cli dict lookup すぎる

# パターンでエントリを検索
suzume-cli dict search user.tsv "パターン"

# エントリを一覧表示（非インタラクティブ）
suzume-cli dict list user.tsv --pos=NOUN --pattern="東京*" --limit=20
```

`--filter-trivial` はコンパイル後のファイルを小さくします。漢字 3 文字以上、またはカタカナ 3 文字以上の連続は、トークナイザーが文字種だけで再構成できるため、そうした行は除かれ、`dict compile` は `filtered N trivial entries (kept M)` と報告します。リスクは、除かれた行が品詞、原形、境界を指定しなくなることです。`東京`、`都庁`、`前`、`都庁前` の行がある場合、`東京都庁前` は完全な `.dic` では `東京` / `都庁前` になりますが、フィルター済みの `.dic` では `東京` / `都庁` / `前` になります。2 文字の行、文字種が混在する行、ひらがなの行は残ります。解析結果を上書きするための行を集めた辞書では、このフラグを使わないでください。

`dict list` はスペース区切りの形式も受け付けます（例: `--pos NOUN --limit 20`）。`-` で始まる値は `--pattern=-x` のように書く必要があり、`--pattern -x` は `missing value for --pattern` で止まります。

`dict` の使い方エラーは終了コード `2` で終わります。未知のサブコマンド（`suzume-cli: error: unknown dict subcommand: bogus`。続けて `dict` のヘルプを表示）、オペランドの不足（`suzume-cli: error: usage: suzume-cli dict validate <file.tsv>`）、未知のオプション、不正な値（`suzume-cli: error: invalid --pos value: BAD`、`invalid --limit value: abc`）が該当します。I/O の失敗、パースエラー、既存の出力先の上書き拒否は終了コード `1` で終わります。

`dict new` は、`# Format: surface<TAB>pos<TAB>conj_type<TAB>base_form` を含むコメント付きのヘッダーを書き出します。自分のエントリを追加するときに置き換えてください。

`dict validate` と `dict compile` は、ローダーが受け付けない形式の行に最初に当たった時点で停止し、終了コード `1` で終わります。エラーには行番号が含まれます。

```text
suzume-cli: error: parse error: Removed legacy TSV layout at line 1: column 4 is a numeric cost; rows are surface, POS[, conj_type][, base_form]
suzume-cli: error: parse error: Removed cost column at line 1: column 3 is numeric; rows are surface, POS[, conj_type][, base_form]
suzume-cli: error: parse error: Removed legacy CSV layout at line 1; use tab-separated rows
suzume-cli: error: parse error: Invalid quoting at line 1: unterminated quoted field
```

`dict compile` は同じ文面を `compile error: Failed to parse <file>: ` の後ろに出力します。

ソースを解析した後、両コマンドは活用を展開したエントリを検査します。表層形や原形が UTF-8 で 255 バイトを超えるか、表層形に NUL バイトが含まれていると、`Invalid entry at line 1: Dictionary base form exceeds 255 bytes: …` のように行番号と理由を表示し、終了コード 1 で終了します。`dict validate` は問題の件数を表示し、`dict compile` はバイナリ辞書を書き出す前に終了します。

`dict lookup` は、組み込みのエントリ（[L1](/ja/docs/user-dictionary#dictionary-layers)）、`SUZUME_DATA_DIR`（未設定時は `data`）配下の `core/` と `user/` にあるすべての `*.tsv`、および単語の後に指定した追加の TSV／`.dic` パスを検索します。

### インタラクティブモード

辞書編集用のインタラクティブ REPL を起動します。

```bash
suzume-cli dict -i user.tsv
```

`suzume-cli dict --interactive user.tsv` は `-i` の長い形式です。

インタラクティブコマンドは次のとおりです。

| コマンド | 説明 |
|---------|-------------|
| `add <surface> <pos> [conj_type]` | エントリを追加。動詞・形容詞では活用型が必要 |
| `remove <surface> [pos]` | エントリを削除 |
| `update <surface> <pos> [conj_type]` | 既存エントリを更新 |
| `list [--pos=POS] [--pattern=PATTERN] [--limit=N]` | エントリを一覧表示 |
| `search <pattern>` | エントリを検索 |
| `find <surface>` | 全レイヤーで検索 |
| `layer [N]` | 作業レイヤーを表示・変更（2 = `core.dic`、3 = `user.dic`） |
| `import <file.tsv> [--skip-duplicates]` | TSV ファイルからエントリをインポート |
| `analyze <text>` | 現在の辞書でテキストを解析 |
| `validate` | 検証で見つかった問題を表示し、対話セッションを続ける |
| `compile <output.dic>` | バイナリにコンパイル |
| `save` | 変更を保存 |
| `stats` | 統計情報を表示 |
| `quit` | 終了 |

### 辞書レイヤー

`layer` と `find` は L1 から L4 の 4 つのレイヤーを指し、`layer` が受け付けるのは 2（`core.dic`）と 3（`user.dic`）です。各レイヤーの内容と組み合わせ方は、[辞書レイヤー](/ja/docs/user-dictionary#dictionary-layers) を参照してください。

### TSV 形式

辞書ソースファイルは TSV 形式です。

```tsv
東京	NOUN
食べる	VERB	ICHIDAN
読み直し	NOUN	読み直す
```

行形式は `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]` です。活用型は省略可能で、活用形を展開させる場合に指定します。第3列が既知の活用型でなければ原形として扱われます。数値のコスト列やカンマ区切りの行は、[サブコマンド](#サブコマンド) に示したエラーで拒否されます。完全な形式は [ユーザー辞書](/ja/docs/user-dictionary) を参照してください。

**品詞（POS）:** 実行時のラベル `NOUN`、`VERB`、`ADJ`、`ADV`、`PARTICLE`、`AUX`、`CONJ`、`DET`、`PRON`、`PREFIX`、`SUFFIX`、`INTJ`、`SYMBOL`、`OTHER`、長い別名の `ADJECTIVE`、`ADVERB`、`AUXILIARY`、`CONJUNCTION`、`DETERMINER`、`ADNOMINAL`、`PRONOUN`、`INTERJECTION`、`SYM`、固有名詞用の `PROPN` と `PROPER_NOUN`、`OTHER` として格納される `PHRASE`、および `名詞` や `動詞` などの日本語名を受け付けます。大文字と小文字は区別されます。一覧表は [品詞の値](/ja/docs/user-dictionary#品詞の値) を参照してください。

**活用型:** 動詞・形容詞用の `ICHIDAN`、`GODAN_KA`、`GODAN_GA`、`GODAN_SA`、`GODAN_TA`、`GODAN_NA`、`GODAN_BA`、`GODAN_MA`、`GODAN_RA`、`GODAN_WA`、`SURU`、`KURU`、`I_ADJ`、`NA_ADJ` に加えて、マーカーの `INTJ`（感動詞）と `FAMILY`／`GIVEN`（姓と名）を受け付けます。各値には PascalCase の表記（`Ichidan`、`GodanKa`、…、`Suru`、`Kuru`、`IAdjective`、`NaAdjective`、`Interjection`、`ProperFamily`、`ProperGiven`）もあり、マーカーは `INTERJECTION`、`PROPER_FAMILY`、`PROPER_GIVEN` も受け付けます。`NONE` は活用型なしを表します。大文字と小文字は区別されます。詳しくは [活用型](/ja/docs/user-dictionary#活用型) を参照してください。

### バイナリ形式

`dict compile` は `.dic` バイナリ形式を書き出します。現在の形式はバージョン 4 です。Suzume は別バージョンの形式を拒否するため、TSV ソースを保管し、必要になったときに現在の CLI で再コンパイルしてください。ファイルは 16 バイトの `SZMD` ヘッダー、前方差分で圧縮した表層形テーブル、文法パレット、可変長のエントリ配列、省略可能な重複除去済みの原形テーブルで構成されます。同じ表層形に異なる文法エントリを保持できます。バイナリの読み込みは追加方式で、失敗しても既存の辞書は維持されます。コードからの読み込みは [バイナリ辞書](/ja/docs/user-dictionary#binary-dictionaries) を参照してください。

## test

検証テストとベンチマークを実行します。解析、正規化、辞書、`--tag-*` の各オプションは `analyze` と共通です。`test` はタグ集合を比較するため、`-f tags` なしでタグオプションを受け付けます。

```bash
# 単一入力のテスト
suzume-cli test "テスト文" --expect "テスト"

# ファイルからテストを実行
suzume-cli test --file tests.tsv

# ユーザー辞書を指定してテスト
suzume-cli test --file tests.tsv -d user.dic

# 再現可能なベンチマーク（1回ウォームアップ後、5サンプルの中央値）
suzume-cli test benchmark --iterations=1000 --samples=5 --warmup=1
```

`--expect` の単一テストは、カンマ区切りの期待タグを生成されたタグ集合と比較します。成功すると何も出力せず、終了コード `0` で終わります。失敗すると `FAIL:` に続けて期待・実際・不足・余分のタグを出力し、終了コード `1` で終わります。ファイルモードは全行を実行して `Results:` の集計行を出力し、1 件でも失敗すれば終了コード `1` になります。

ベンチマークは初期化・初回解析・定常解析の中央値、定常スループット、テキストごとのレイテンシ、ピーク RSS を報告します。組み込みコーパスを置き換えるには `--file corpus.txt` を指定します。

```bash
suzume-cli test benchmark --file corpus.txt
```

`test` の使い方エラーは終了コード `2` で終わります。`--expect` の欠落（`suzume-cli: error: no expected tags provided (use --expect)`）、未知のオプション、不正な値（`suzume-cli: error: invalid --iterations value: abc`。`--samples` と `--warmup` も同じ形式で報告されます）が該当します。`--iterations`、`--samples`、`--warmup` は `--samples 5` と `--samples=5` のどちらでも指定できます。`-` で始まる値は `--expect=-a` のように `=` 形式で渡します。開けないテストファイルは終了コード `1` で終わります。

ここで `-f` は出力形式であり、ファイルを指定するオプションではありません。ファイルを指定できるのは `test --file` と `test benchmark --file` です。

### テストファイル形式

入力と期待されるタグの TSV です。

```tsv
東京スカイツリーに行きました	東京,スカイツリー,行く
美しい花が咲いている	美しい,咲く
```

## 関連ページ

- [ネイティブビルド](/ja/docs/native-build) — `suzume-cli` バイナリと辞書をソースからビルドする方法
- [API リファレンス](/ja/docs/api) — これらのフラグが対応する JavaScript / WASM の API
