---
title: "Go バインディング：Go で日本語を解析"
description: "github.com/libraz/go-suzume で Go から日本語をトークン化します。辞書を埋め込んだ cgo バインディングの要件、解析モード、オフセット、タグ生成、ユーザー辞書を説明します。"
---

# Go バインディング

[`github.com/libraz/go-suzume`](https://github.com/libraz/go-suzume) モジュールは Suzume の Go バインディングです。Go のサービスやコマンドラインツールから、JavaScript/WASM パッケージを介さずに同じ日本語トークナイザーを使えます。

このバインディングはネイティブ C++ コアを薄く包んだ cgo レイヤーです。コア辞書とユーザー辞書は `go:embed` で埋め込まれるため、ビルドした実行バイナリに外部辞書ファイルは不要です。

## 必要環境

- Go 1.26 以上
- CGO 有効、かつ C++17 コンパイラ（GCC 9+、Clang 10+、Apple Clang 12+）
- CMake 3.15 以上（初回の静的ライブラリビルドに使用）

Python ホイールと違いコンパイル済みバイナリは同梱されておらず、Suzume の静的ライブラリを一度だけ手元でソースからビルドします。

## インストール

静的ライブラリと辞書はどちらも C++ ソースから生成され、Go モジュールには含まれません。そのため `go get` だけではビルドできません。

<DiagramGoBuild />

リポジトリをクローンし、固定された Suzume のソースと辞書をビルドします。

```bash
git clone https://github.com/libraz/go-suzume.git
cd go-suzume
make lib    # 固定された Suzume のソースを取得し、libsuzume.a と辞書 2 種をビルド
make test   # 任意: テストを実行
```

利用側のモジュールからは、このチェックアウトを参照します。

```bash
go mod edit -replace github.com/libraz/go-suzume=/path/to/go-suzume
go get github.com/libraz/go-suzume
```

ビルド成果物はチェックアウト先に書き込まれるため、書き込み可能なディレクトリに置いてください。Go のモジュールキャッシュは読み取り専用なので、そこにはビルドできません。共有マシンでは `make JOBS=4 lib` のように並列数を制限できます。

cgo のフラグはパッケージ内に固定されているため、`pkg-config` の設定や `CGO_CFLAGS`／`CGO_LDFLAGS` は不要です。

新規チェックアウトでは、`make lib` がビルド前に固定された Suzume のソースを用意します。`make sync-local` でローカルのソースを選んだ後は、そのソースを使ってビルドします。固定されたソースへ戻すには `make sync` を実行します。ローカルの Suzume チェックアウトにある変更を使う場合は、追跡対象のソースと辞書入力を次のように同期します。

```bash
./sync-upstream.sh --local /path/to/suzume
make lib
```

同期はキャッシュされたコアと辞書を置き換えるため、次のビルドは選んだソースを使います。`make sync-local` は隣の `../suzume` チェックアウトを使います。スクリプトには別のチェックアウトのパスも渡せます。ローカルで変更した追跡対象ファイルはコピーされますが、未追跡・無視対象ファイルと生成済み辞書バイナリはコピーされません。

| コマンド | 取得元 |
|---------|--------|
| `make sync` | 固定された上流ソースを取得（`./sync-upstream.sh`） |
| `make sync-local` | `../suzume` から追跡対象のソースと辞書入力をコピー（`./sync-upstream.sh --local`） |

コアまたは `libsuzume.a` を更新した後は、利用する Go アプリケーションを `go build -a` で再ビルドしてください。Go のビルドキャッシュは cgo の入力として静的ライブラリの変更を追跡しません。

## トラブルシューティング

起動時にパッケージは、ヘッダーに記録された C ABI リビジョンと `libsuzume.a` のリビジョンを比較します。一致しない場合は `suzume: C ABI mismatch: headers describe revision 2, libsuzume.a provides revision 1; run 'make lib' to rebuild` のように panic します。必要なシンボルがライブラリにない場合は、先にリンクエラーになります。バインディングのチェックアウトで `make lib` を実行し、ライブラリをビルドし直してください。

## クイックスタート

パッケージ名は `suzume` です。`New()` で解析器を作成し、`defer s.Close()` でネイティブハンドルを確実に解放して、解析されたトークンを反復処理します。

```go
package main

import (
	"fmt"
	"log"

	"github.com/libraz/go-suzume"
)

func main() {
	s, err := suzume.New()
	if err != nil {
		log.Fatal(err)
	}
	defer s.Close()

	morphemes, err := s.Analyze("東京都に住んでいます")
	if err != nil {
		log.Fatal(err)
	}
	for _, m := range morphemes {
		fmt.Printf("%s\t%s\t%s\n", m.Surface, m.POS, m.BaseForm)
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
```

`Analyze()` は `[]Morpheme` スライスと `error` を返します。失敗しうるメソッドはすべて `error` を返します（[エラー](#errors) を参照）。`Close()` は何度呼んでも安全で、ファイナライザによる解放も予備として用意されていますが、明示的に `defer` するのが想定された使い方です。

インスタンスはネイティブ側の可変状態を保持しており、並行呼び出しには安全ではありません。ゴルーチンごとに 1 インスタンスを使うか、アクセスを直列化してください。別々のインスタンスは並行に動作でき、作成コストも小さいです。

::: tip 埋め込み辞書
パッケージの init 時に、埋め込まれた辞書はユーザーキャッシュディレクトリ配下のコンテンツアドレス方式のディレクトリへ書き出され、各インスタンスはそのディレクトリをデータディレクトリとしてコアに渡します。パッケージが `SUZUME_DATA_DIR` を設定することはありません。パッケージ初期化時に `SUZUME_DATA_DIR` が設定されていると、埋め込み辞書の展開を省きます。変数を設定したままインスタンスを作ると、指定ディレクトリを先に検索し、その後コアの標準検索パスを使います。環境変数のパスは `DictionaryWarnings()` に報告されます。その後で変数を解除すると、コアへ渡す展開先がないため、コアの標準検索パスを使います。
:::

## 解析モード

`NewWithOptions()` は `Options` を受け取り、分割モード・[原形](/ja/docs/glossary#lemma)補正・[複合語](/ja/docs/glossary#compound)結合・正規化を制御します。`Options` のゼロ値はライブラリの既定値と一致しないため、`DefaultOptions()` を起点にしてください（[ゼロ値](#zero-values) を参照）。

```go
opts := suzume.DefaultOptions()
opts.Mode = suzume.ModeSearch // 検索向けに分割し、名詞複合語を結合

s, err := suzume.NewWithOptions(opts)
if err != nil {
	log.Fatal(err)
}
defer s.Close()
```

指定できるモードは `ModeNormal`（既定）、`ModeSearch`、`ModeSplit` です。各モードが分割に与える影響は [解析モード](/ja/docs/analysis-modes) を参照してください。

`Options` のフィールドと既定値は次のとおりです。

| フィールド | 型 | 既定値 | 説明 |
|-----------|-----|-------|------|
| `PreserveVu` | `bool` | `true` | ヴ行をそのまま保持します。`false` にするとバ行に畳み込みます（`ヴァイオリン` → `バイオリン`） |
| `PreserveCase` | `bool` | `true` | ASCII 英字の大文字・小文字を保持 |
| `PreserveSymbols` | `bool` | `false` | 句読点系の `SYMBOL` トークンを保持。内容を持つ記号と絵文字は設定にかかわらず `OTHER` として残る |
| `Mode` | `AnalysisMode` | `ModeNormal` | `ModeNormal`、`ModeSearch`、`ModeSplit` のいずれかを選択 |
| `Lemmatize` | `bool` | `true` | 元の原形を補正後の原形に置き換えます。`false` では元の原形のまま残り、品詞と活用情報はどちらの場合も計算されます（[詳細](/ja/docs/analysis-modes#normalization-vs-lemma)） |
| `MergeCompounds` | `bool` | `false` | 連続する名詞複合語を結合 |
| `SkipBundledUserDictionary` | `bool` | `false` | 同梱ユーザー辞書の自動読み込みだけを省略。`LoadUserDictionary()` で読み込んだ辞書には影響しない |
| `SkipCoreDictionary` | `bool` | `false` | 同梱コア辞書の自動読み込みを省略 |
| `ReportScorerConfig` | `bool` | `false` | スコアラー設定の診断を `DictionaryWarnings()` に追加 |
| `SkipEnvConfig` | `bool` | `false` | スコアラー設定用の環境変数を無視 |
| `ScorerOptions` | `string` | 空文字列 | 環境設定の後に適用する、スコアラー上書き用の JSON テキスト（[キー一覧](/ja/docs/api#scorer-options)） |
| `DataDirectory` | `string` | 空文字列 | 埋め込み辞書の代わりに、このディレクトリだけから辞書を読み込み |

`ScorerOptions` には有効な JSON を指定してください。無効な値を指定すると `NewWithOptions()` は `ErrorCodeParse` を持つ `*suzume.Error` を返します。`SkipEnvConfig` は環境設定を無効にしますが、`ScorerOptions` は無効にしません。

コアは、各辞書を次の順に検索します。コアの標準検索を使う場合、`SUZUME_DATA_DIR` が設定されていればそのパスを先に検索します。コア辞書と同梱ユーザー辞書は別々のディレクトリから見つかる場合があります。ほかのバインディングは[辞書レイヤー](/ja/docs/user-dictionary#dictionary-layers)で比較しています。

| `DataDirectory` | `SUZUME_DATA_DIR` | 辞書の検索先 |
|-----------------|-------------------|----------------|
| 空でない | どちらでも | `DataDirectory` 内の通常ファイル `core.dic` と `user.dic` のみ |
| 空 | インスタンス作成時に設定済み | `SUZUME_DATA_DIR` を先に検索し、その後コアの標準検索パスを検索。環境変数のパスは `DictionaryWarnings()` に表示 |
| 空 | 未設定、かつパッケージ初期化時も未設定 | 初期化時にユーザーキャッシュへ展開した埋め込み辞書のみ |
| 空 | 未設定、ただしパッケージ初期化時は設定済み | 埋め込み辞書は展開されていないため、コアの標準検索パス |

`Mode()` は現在のモードを返します。`SetMode()` は辞書を読み直さずにモードを変更し、3 つ以外のモードには `ErrorCodeInvalidInput` を持つ `*suzume.Error` を返します。`Close()` の後の `Mode()` は `ModeInvalid` を返します。

```go
s, err := suzume.New()
if err != nil {
	log.Fatal(err)
}
defer s.Close()

if err := s.SetMode(suzume.ModeSplit); err != nil {
	log.Fatal(err)
}
fmt.Println(s.Mode() == suzume.ModeSplit) // true
```

### ゼロ値 {#zero-values}

オプション構造体は全フィールドをそのままコピーするため、未設定のフィールドがある構造体リテラルではライブラリの既定値が無効になります。

| 構造体 | ゼロ値の影響 | 起点にするもの |
|--------|-------------|---------------|
| `Options` | `PreserveVu`、`PreserveCase`、`Lemmatize` が `false` になる。ASCII は小文字に、ヴは畳み込まれ、原形は補正されない | `DefaultOptions()` |
| `TagOptions` | すべての除外フィルターが無効になり、`UseBaseForm` も `false` になる | `DefaultTagOptions()` |

たとえば `NewWithOptions(suzume.Options{})` は ASCII を小文字にし、ヴを畳み込みます。

```go
s, err := suzume.NewWithOptions(suzume.Options{})
if err != nil {
	log.Fatal(err)
}
defer s.Close()

morphemes, _ := s.Analyze("ＧｉｔＨｕｂでヴァイオリンを食べた")
for _, m := range morphemes {
	fmt.Print(m.Surface, " ")
}
// github で バイオリン を 食べ た
```

`New()` と `NewWithOptions(suzume.DefaultOptions())` では `GitHub` と `ヴァイオリン` が表記のまま残ります。

`Options.Mode` はネイティブ呼び出しの前に検査されます。3 つのモード定数以外の値を渡すと、`NewWithOptions()` は `ErrorCodeInvalidInput`、`Op` が `create`、メッセージが `invalid mode: 99 (expected one of: normal, search, split)` のエラーで失敗します。

## 正規化後テキストとオフセット

`AnalyzeWithNormalizedText()` は `AnalysisResult` を返します。`NormalizedText` と `Morphemes` を持ち、各 `Start`／`End` は `NormalizedText` 上のオフセットです。オフセットは Unicode コードポイント単位で `End` は終端を含まないため、正規化後文字列を `[]rune` に変換してから切り出してください。

```go
result, err := s.AnalyzeWithNormalizedText("ＡＢＣを検索")
if err != nil {
	log.Fatal(err)
}
runes := []rune(result.NormalizedText)
for _, m := range result.Morphemes {
	fmt.Println(string(runes[m.Start:m.End]))
}
```

```text
ABC
を
検索
```

オフセットが元の入力にも対応する条件は [解析モード](/ja/docs/analysis-modes#offsets) を参照してください。

## Morpheme のフィールド {#morpheme-fields}

`Analyze()` は `Morpheme` 構造体のスライスを返します。以下の [品詞](/ja/docs/glossary#pos) などの用語は [用語集](/ja/docs/glossary) を参照してください。

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `Surface` | `string` | 正規化後の解析で使われたトークン文字列。正規化により入力と異なることがあります |
| `POS` | `string` | 英語の品詞（大文字、例: `NOUN`） |
| `BaseForm` | `string` | [原形](/ja/docs/glossary#lemma) |
| `POSJa` | `string` | 日本語の品詞（例: 名詞） |
| `ConjType` | `string` | [活用型](/ja/docs/glossary#conjugation-type)。`IsConjugatable` が true でなければ空文字列で、true でも空の場合あり |
| `ConjForm` | `string` | [活用形](/ja/docs/glossary#conjugation-form)。`IsConjugatable` が true でなければ空文字列 |
| `ExtendedPOS` | `string` | 安定した[拡張品詞](/ja/docs/glossary#extended-pos)コード（例: `VERB_連用`） |
| `Start` | `int` | 正規化後テキストにおける開始オフセット（Unicode コードポイント単位） |
| `End` | `int` | 正規化後テキストにおける終了オフセット（Unicode コードポイント単位、終端を含まない） |
| `IsUserDict` | `bool` | ユーザー辞書にマッチした場合 true |
| `IsFormalNoun` | `bool` | こと・ものなどの[形式名詞](/ja/docs/glossary#formal-noun)で true |
| `IsLowInfo` | `bool` | タグ生成向けに[低情報量](/ja/docs/glossary#low-info)と判定された場合 true |
| `IsUnknown` | `bool` | [未知語](/ja/docs/glossary#unknown-word)候補として生成された場合 true |
| `IsFromDictionary` | `bool` | いずれかの辞書にマッチした場合 true |
| `IsConjugatable` | `bool` | 活用フィールドが意味を持つ場合 true |
| `Score` | `float32` | 解析器がトークンに付けたコスト。小さいほど尤もらしく、入力が異なる場合は比較できない |

`IsConjugatable` は動詞・形容詞だけでなく助動詞でも true になります。活用可能なトークンでも、該当する活用型がなければ `ConjType` は空文字列です。

`POS` と `ExtendedPOS` の全一覧は[品詞ラベル](/ja/docs/pos-labels)を参照してください。

## タグ生成

`GenerateTags()` はテキストからキーワードタグを抽出します。既定では内容語（名詞、動詞、形容詞、副詞）を残し、助詞、助動詞、形式名詞、低情報量の語を除外します。

```go
tags, err := s.GenerateTags("東京都の天気予報を確認する")
if err != nil {
	log.Fatal(err)
}
for _, t := range tags {
	fmt.Printf("%s (%s)\n", t.Tag, t.POS)
}
```

```text
東京都 (NOUN)
天気予報 (NOUN)
確認 (NOUN)
する (VERB)
```

結果はそれぞれ `Tag` 構造体で、`Tag`（キーワードのテキスト）と `POS`（その品詞）の 2 フィールドを持ちます。

`GenerateTagsWithOptions()` は `TagOptions` 構造体を受け取ります。`TagOptions` のゼロ値はすべての除外フィルターが無効になり、ライブラリの既定値と一致しないため、`DefaultTagOptions()` を起点にしてください。`POSFilter` フィールドは `POSNoun`（1）、`POSVerb`（2）、`POSAdjective`（4）、`POSAdverb`（8）、`POSParticle`（16）、`POSAuxiliary`（32）定数を組み合わせる `TagPOS` ビットマスクです。`POSNoun` には代名詞も含まれ、`0` はすべてのフィルター対象品詞を選びます。その他の品詞は常に除外されます。指定した品詞は除外フラグが立っていても通るため、`ExcludeParticles` が既定で `true` でも `POSParticle` を指定すれば助詞が残ります。代名詞は `ExcludeLowInfo` で除外される場合があります。

```go
opts := suzume.DefaultTagOptions()
opts.POSFilter = suzume.POSNoun | suzume.POSVerb // 名詞と動詞のみ
opts.MaxTags = 10                                // 出現順の先頭 10 件のタグのみ残す

tags, err := s.GenerateTagsWithOptions("美味しいラーメンを食べた", opts)
```

結果は `[{ラーメン NOUN} {食べる VERB}]` です。`opts.POSFilter = suzume.POSParticle` と `opts.MinLength = 1` を指定すると、`東京の天気を確認する` は `[{の PARTICLE} {を PARTICLE}]` を返します。

残りの `TagOptions` フィールドとライブラリの既定値は次のとおりです。

| フィールド | 型 | 既定値 | 説明 |
|-----------|-----|-------|------|
| `POSFilter` | `TagPOS` | `0` | 対象とする品詞のビットマスク。`0` はすべてのフィルター対象品詞を選び、指定した品詞は除外フラグがあっても通り、`POSNoun` には代名詞も含む |
| `ExcludeBasic` | `bool` | `false` | 原形がひらがなのみの語を除外 |
| `UseBaseForm` | `bool` | `true` | 表層形ではなく原形（辞書形）を使う |
| `MinLength` | `int` | `2` | タグの最小文字数（0 から 4294967295） |
| `MaxTags` | `int` | `0` | タグの最大件数（`0` = 無制限、0 から 4294967295） |
| `ExcludeParticles` | `bool` | `true` | `POSFilter` が `POSParticle` を指定しない限り助詞を除外 |
| `ExcludeAuxiliaries` | `bool` | `true` | `POSFilter` が `POSAuxiliary` を指定しない限り助動詞を除外 |
| `ExcludeFormalNouns` | `bool` | `true` | こと・ものなどの形式名詞を除外 |
| `ExcludeLowInfo` | `bool` | `true` | 低情報量の語を除外（代名詞も対象） |
| `RemoveDuplicates` | `bool` | `true` | 重複するタグを除去 |

オプションはネイティブ呼び出しの前に検査され、失敗はすべて `Op` が `generate_tags` の `ErrorCodeInvalidInput` エラーになります。範囲外の値は丸められず、拒否されます。

```text
invalid pos_filter: 64 (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)
invalid min_length: -1 (expected an integer from 0 to 4294967295)
invalid max_tags: -1 (expected an integer from 0 to 4294967295)
```

`pos_filter` の検査はマスク全体が対象で、未知のビットが 1 つあるだけで呼び出しは失敗します。

## ユーザー辞書

`LoadUserDictionary()` で、カスタム語を[ユーザー辞書](/ja/docs/glossary#user-dictionary)へ実行時に追加できます。行はタブ区切りで、`surface<TAB>POS[<TAB>conj_type][<TAB>base_form]` の形式です。活用マーカーから展開されるエントリも含め、各エントリの表層形と原形は UTF-8 でそれぞれ 255 バイト以下です。表層形に NUL を含めないでください。コスト列、カンマ区切り、削除済みの旧 TSV レイアウトなどは `ErrorCodeParse` で拒否されます。戻り値は、活用形を展開した後に登録されたエントリ数です。一部の行だけ拒否された場合は、登録数を返し、`DictionaryWarnings()` に警告を追加します。空でないソースに読み込み可能なエントリがない場合は、`ErrorCodeParse` と `Dictionary source contains no loadable entries` を返します。

```go
source := []byte("東京公園\tNOUN\n点検する\tVERB\tSURU\n")
installed, err := s.LoadUserDictionary(source)
if err != nil {
	log.Fatal(err)
}
fmt.Println("installed:", installed)

morphemes, _ := s.Analyze("東京公園を点検する")
for _, m := range morphemes {
	fmt.Println(m.Surface, m.POS, m.IsUserDict)
}
```

```text
installed: 8
東京公園 NOUN true
を PARTICLE false
点検する VERB true
```

コンパイル済みのバイナリ `.dic` 辞書は、`LoadBinaryDictionary()` でメモリから読み込めます。こちらも登録されたエントリ数を返します。

```go
data, err := os.ReadFile("custom.dic")
if err != nil {
	log.Fatal(err)
}
installed, err := s.LoadBinaryDictionary(data)
if err != nil {
	log.Fatal(err)
}
```

どちらのローダーも、読み込みに失敗すると非 nil の `error` を返し、インスタンスはそれまでの辞書を保ちます。空のデータは拒否され、`LoadUserDictionary()` は `ErrorCodeInvalidInput`、`LoadBinaryDictionary()` は `ErrorCodeDictionaryLoadFailed` で、どちらもメッセージは `Empty dictionary data` です。読み込みは `ClearUserDictionaries()` まで累積されます。

`DictionaryWarnings()` は、インスタンス作成時の自動読み込みと、その後のソース／バイナリ辞書読み込みで発生した警告を返します（ない場合は `nil`。既定の `New()` では警告はありません）。一部の行だけを受理したソース辞書は、エラーを返さずに警告を追加する場合があります。

```go
for _, w := range s.DictionaryWarnings() {
	fmt.Println("warning:", w)
}
```

`ClearUserDictionaries()` は呼び出し側が読み込んだ辞書を削除し、同梱ユーザー辞書を残します。`HasCoreDictionary()` は同梱コア辞書が読み込まれているかを返します。`Close()` の後、`SkipCoreDictionary` を指定した場合、または辞書が見つからない場合は `false` です。コア辞書がない場合は `DictionaryWarnings()` で通知されますが、解析器は動作します。

## エラー

パッケージが報告する失敗はすべて `*suzume.Error` です。メッセージを解析せず、`errors.As` で調べてください。フィールドは 3 つあります。

| フィールド | 意味 |
|-----------|------|
| `Code` | 下表の安定した `ErrorCode` の値 |
| `Op` | 失敗した操作。`create`、`analyze`、`generate_tags`、`load_user_dictionary`、`load_binary_dictionary`、`clear_user_dictionaries`、`mode`（`SetMode()` が使用） |
| `Message` | ネイティブ診断をそのまま（接頭辞なしで）保持した文字列。ライブラリが文言を返さない場合は、ちょうど `<op> failed`（例: `load_user_dictionary failed`） |

`Error()` は `Message` を返します。

| 定数 | 発生する場面 |
|------|-------------|
| `ErrorCodeSuccess` | エラーとしては返らない（値 0） |
| `ErrorCodeInvalidUTF8` | 入力が有効な UTF-8 ではない |
| `ErrorCodeDictionaryLoadFailed` | 辞書を読み込めなかった |
| `ErrorCodeFileNotFound` | 必要なファイルが見つからない |
| `ErrorCodeParse` | ソースや JSON を解析できなかった（無効な `ScorerOptions` や従来形式の辞書行など） |
| `ErrorCodeOutOfMemory` | ネイティブ側のメモリ確保に失敗した |
| `ErrorCodeInvalidInput` | 引数が無効（未知のモードや範囲外のタグオプションなど） |
| `ErrorCodeInternal` | 想定外の内部エラー |
| `ErrorCodeUnknown` | ライブラリが、このバインディングの知らないコードを報告した。ライブラリ自身は返さない（値 255） |

```go
package main

import (
	"errors"
	"fmt"
	"log"

	"github.com/libraz/go-suzume"
)

func main() {
	s, err := suzume.New()
	if err != nil {
		log.Fatal(err)
	}
	defer s.Close()

	_, err = s.LoadBinaryDictionary([]byte("not a valid dictionary"))

	var serr *suzume.Error
	if errors.As(err, &serr) {
		fmt.Println(serr.Code, serr.Op, serr.Message)
	}
}
```

```text
2 load_binary_dictionary Invalid dictionary magic number
```

### Close 後の呼び出し

`Close()` の後は、エラーを返すメソッドがすべて、`ErrorCodeInvalidInput`、その呼び出しの `Op`、メッセージ `Suzume instance has been released` を持つ `*suzume.Error` を返します。どれも `errors.Is(err, suzume.ErrClosed)` が true になります。解放済みの検査はオプション検証より先に行われます。ゲッターは静かに縮退し、`Mode()` は `ModeInvalid`、`HasCoreDictionary()` は `false`、`DictionaryWarnings()` は `nil` を返します。

```go
s.Close()
_, err := s.Analyze("東京")
fmt.Println(errors.Is(err, suzume.ErrClosed)) // true
```

## API 概要

パッケージレベルの関数:

| 関数 | 説明 |
|------|------|
| `New() (*Suzume, error)` | 既定オプションで解析器を作成 |
| `NewWithOptions(opts Options) (*Suzume, error)` | モード・正規化・原形補正・複合語結合・辞書オプションを指定して作成 |
| `DefaultOptions() Options` | ライブラリ既定値の `Options`。起点として使います |
| `DefaultTagOptions() TagOptions` | ライブラリ既定値の `TagOptions`。起点として使います |
| `Version() string` | ネイティブ Suzume ライブラリのバージョン文字列 |

`*Suzume` のメソッド:

| メソッド | 説明 |
|---------|------|
| `Analyze(text string) ([]Morpheme, error)` | テキストを解析（[Morpheme のフィールド](#morpheme-fields)を参照） |
| `AnalyzeWithNormalizedText(text string) (AnalysisResult, error)` | 正規化後テキストとコードポイントオフセットを返しながら解析 |
| `GenerateTags(text string) ([]Tag, error)` | 既定フィルターでキーワード `Tag` を抽出 |
| `GenerateTagsWithOptions(text string, opts TagOptions) ([]Tag, error)` | フィルターや件数制限を指定して `Tag` を抽出 |
| `Mode() AnalysisMode` | 現在のモードを返す。`Close()` 後は `ModeInvalid` |
| `SetMode(mode AnalysisMode) error` | 辞書を読み直さずにモードを変更 |
| `LoadUserDictionary(data []byte) (int, error)` | タブ区切りのユーザー辞書を読み込み、登録エントリ数を返す |
| `LoadBinaryDictionary(data []byte) (int, error)` | バイナリ `.dic` 辞書を読み込み、登録エントリ数を返す |
| `ClearUserDictionaries() error` | 呼び出し側の辞書を削除し、同梱ユーザー辞書を残す |
| `HasCoreDictionary() bool` | コア辞書が読み込まれているかを返す |
| `DictionaryWarnings() []string` | 作成時と実行時の辞書読み込み警告 |
| `Close()` | ネイティブハンドルを解放（何度呼んでも安全） |

## 関連ページ

- [品詞ラベル](/ja/docs/pos-labels) — 品詞と `ExtendedPOS` の値一覧。
- [はじめに](/ja/docs/getting-started) — すべてのバインディングに共通する Suzume の入門。
- [go-suzume（GitHub）](https://github.com/libraz/go-suzume) と [pkg.go.dev リファレンス](https://pkg.go.dev/github.com/libraz/go-suzume)。
