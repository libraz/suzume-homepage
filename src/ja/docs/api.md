---
title: "JavaScript / WASM API リファレンス"
description: "ブラウザ・Node.js・Deno・Bun 向け @libraz/suzume のリファレンスです。Suzume.create のオプション、analyze、generateTags、ユーザー辞書、Morpheme、エラーを扱います。"
---

# API リファレンス

このページは Suzume の JavaScript / WASM バインディングについて解説します。npm では [`@libraz/suzume`](/ja/docs/installation) として公開しています。Python、Go、C/C++、2 種類のコマンドラインインターフェースには別のガイドがあります。

## Suzume クラス

日本語トークン化のメインクラス。

### `Suzume.create(options?)`

新しい Suzume インスタンスを作成します。

```typescript
static async create(options?: SuzumeOptions & RuntimeOptions): Promise<Suzume>
```

**`RuntimeOptions`:**

| オプション | 型 | 既定 | 説明 |
|-----------|------|---------|-------------|
| `wasmPath` | `string` | `undefined` | `suzume.wasm` の URL またはパス。バンドラーがファイルを移動する場合に指定 |
| `freshWasmModule` | `boolean` | `false` | 共有キャッシュを使わず、独立した WASM ランタイムを作成 |

**`SuzumeOptions`:**

| オプション | 型 | 既定 | 説明 |
|-----------|------|---------|-------------|
| `preserveVu` | `boolean` | `true` | ヴ行をそのまま保持します。`false` にするとバ行に畳み込みます（`ヴァイオリン` → `バイオリン`） |
| `preserveCase` | `boolean` | `true` | 大文字小文字を保持（ASCII を小文字化しない） |
| `preserveSymbols` | `boolean` | `false` | 句読点などの `SYMBOL` トークンを保持。絵文字や内容を持つ記号は、この設定にかかわらず `OTHER` として保持 |
| `mode` | `'normal' \| 'search' \| 'split'` | `'normal'` | 解析モード。検索向けの分割には `search` または `split` を使用 |
| `lemmatize` | `boolean` | `true` | 元の原形を補正後の原形に置き換えます。`false` では元の原形のまま残り、品詞と活用情報はどちらの場合も計算されます（[詳細](/ja/docs/analysis-modes#normalization-vs-lemma)） |
| `mergeCompounds` | `boolean` | `false` | 連続する名詞複合を可能な範囲で結合 |
| `skipBundledUserDictionary` | `boolean` | `false` | 同梱ユーザー辞書の自動読み込みを省略 |
| `skipCoreDictionary` | `boolean` | `false` | 同梱のコア辞書（[L2](/ja/docs/user-dictionary#dictionary-layers)）の自動読み込みを省略 |
| `reportScorerConfig` | `boolean` | `false` | スコアラー設定の診断情報を `dictionaryWarnings` に追加 |
| `skipEnvConfig` | `boolean` | `false` | ネイティブのスコアラー設定用環境変数を無視。WASM ビルドでは効果なし |
| `scorerOptions` | `string \| Record<string, unknown> \| null` | `undefined` | 最優先で適用するスコアラー設定。JSON 文字列または JSON 化されるオブジェクト。`null` は指定なし |

真偽値のオプションは型変換されず検証されます。`preserveVu: 'false'` は `invalid preserve_vu: "false" (expected a boolean)` を投げます。`mode` が `null` の場合や未知の値の場合も無効です。未知のオプションキーは実行時には無視され、TypeScript ではコンパイル時にエラーになります。無効なオプションはすべて `Suzume.create()` を `SuzumeError` で失敗させます（[エラーハンドリング](#エラーハンドリング)を参照）。

通貨・単位記号、矢印、数学・技術記号、絵文字はテキストの内容を持つため、既定の解析でも `OTHER` として残ります。`preserveSymbols: true` は、`。` などの句読点もトークンとして必要な場合に指定します。

**戻り値:** `Promise<Suzume>`

**例:**
```typescript
// 通常の使用
const defaultSuzume = await Suzume.create()
defaultSuzume.destroy()

// カスタム WASM パス
const customWasmSuzume = await Suzume.create({ wasmPath: '/path/to/suzume.wasm' })
customWasmSuzume.destroy()

// オプション指定
const customSuzume = await Suzume.create({
  preserveSymbols: true,
  preserveVu: false,
  mode: 'normal',
  mergeCompounds: true, // search モードを使わずに名詞複合語を結合
  scorerOptions: {
    unary: { user_dict_bonus: -3.0 },
  },
})
customSuzume.destroy()
```

**解析モード:**

`mode` オプションはテキストの分割方法を制御します。

| モード | 分割 |
|-------|------|
| `normal` | 汎用向けのバランスの取れた分割（既定） |
| `search` | 連続する名詞複合語を大きな検索単位として結合する、検索向けの出力 |
| `split` | 結合規則と名詞の結合を止め、最も細かい境界を残す |

`normal` モードでは `mergeCompounds` が名詞複合語の結合を制御します。`search` は結合を有効にし、`split` は無効にします。各モードの定義は[モードの選び方](/ja/docs/analysis-modes#modes)を参照してください。

`scorerOptions` は作成時に検証されます。不正な JSON 文字列を渡すと `Suzume.create()` が `SuzumeError`（`Parse`、operation は `create`）で失敗し、JSON 化できないオブジェクト（どの深さであれ `NaN`、`Infinity`、`-Infinity`、`undefined` を含むものを含む）を渡すと `invalid scorer_options: not serializable as JSON` で失敗します。`reportScorerConfig: true` を指定すると、有効な設定が `dictionaryWarnings` に記録されます。WASM ビルドはネイティブのスコアラー環境変数を読み込まないため、このバインディングでは `skipEnvConfig` は効果を持ちません。また WASM バインディングに `dataDirectory` オプションはなく、同梱辞書は常に WASM モジュール内のものを使います（全バインディングの比較は[辞書レイヤー](/ja/docs/user-dictionary#dictionary-layers)）。

#### スコアラーオプション {#scorer-options}

`scorerOptions` は、スコアラーが候補経路のコストに加える値を上書きします。総コストが最も低い経路が選ばれるため、負の値は対象を選ばれやすくし、正の値は選ばれにくくします。指定したキーだけが変わります。未知のセクションやキーを指定すると、`create()` が `invalid scorer options: Unknown scorer option: unary.foo` で失敗します。同じ JSON は全バインディングで使えます（Python と C++ は `scorer_options`、Go は `ScorerOptions`）。

| JSON のパス | キー（既定値） | 制御するもの |
|-------------|----------------|--------------|
| `unary` | `user_dict_bonus`（-2.0）、`noun_prior`（0.0）、`verb_prior`（0.2）、`adj_prior`（0.3）、`adv_prior`（0.2） | `user_dict_bonus` はユーザー辞書由来のすべての候補に加えます。prior は品詞全体のコストではありません。語の通常のコストは品詞の分類から決まり、各 prior は一部の結合・分割候補の経路の基本コストにだけ使われます。`noun_prior` は敬称の様の結合、接尾名詞の結合、未知名詞の結合と分割の基本コスト、`verb_prior`、`adj_prior`、`adv_prior` はそれぞれ一つの結合経路に効きます。prior を変えても通常の文の結果は変わりません |
| `candidates.join` | `compound_verb_bonus`（-0.8）、`verified_v1_bonus`（-0.3）、`verified_noun_bonus`（-0.3） | [結合規則](/ja/docs/glossary#join-rules)の候補への優遇 |
| `candidates.split` | `alpha_kanji_bonus`（-0.3）、`alpha_katakana_bonus`（-0.3）、`digit_kanji_1_bonus`（-0.2）、`digit_kanji_2_bonus`（-0.2）、`duration_period_bonus`（-0.3）、`digit_kanji_3_penalty`（0.5）、`dict_split_bonus`（-0.5）、`split_base_cost`（1.0）、`noun_verb_split_bonus`（-1.0）、`verified_verb_bonus`（-0.8） | 分割候補のコスト。漢字やカタカナに隣接する英字、数と助数詞、辞書語、名詞＋動詞が対象です |
| `bigram` | `noun_to_suffix`、`prefix_to_noun`、`prefix_to_verb`、`pron_to_aux`、`verb_to_verb`、`verb_to_noun`、`verb_to_aux`、`adj_to_aux`、`adj_to_verb`、`adj_to_adj`、`part_to_verb`、`part_to_noun`、`aux_to_part`、`aux_to_aux` | ある品詞とその直後の品詞の接続コスト。組み込みの表の値を置き換えます |
| `verb_candidates`、`inflection` | 調整用の 22 個と 28 個のキー | 動詞と活用の候補の確信度とコスト。フィールド名は Suzume のソースの `scorer_options_loader.cpp` にあります |

ネイティブの環境変数レイヤーは、`SUZUME_SCORER_{SECTION}_{KEY}` を同じキーに対応付けます。セクションは `JOIN`、`SPLIT`、`UNARY`、`BIGRAM`、`VERB`、`INFL` で、`scorerOptions` はこのレイヤーの後に適用されます。

たとえば、`都庁` だけのユーザー辞書の行では `東京都庁前` は分割されません（[行が選ばれない場合](/ja/docs/user-dictionary#when-a-row-does-not-win)）。`scorerOptions: { unary: { user_dict_bonus: -4 } }` を指定すると行が選ばれ、結果は `東京` / `都庁` / `前` になります。このオプションはすべてのユーザー辞書エントリに効くため、読み込むエントリが組み込みの解析を上書きするためのものである場合に限って変更してください。

#### 共有 WASM ランタイム

既定では、同じ `wasmPath` を使う呼び出しが 1 つの WASM ランタイムを共有します。各 `Suzume` オブジェクトは、そのランタイムの線形メモリ上に個別の解析ハンドルと設定を持ちます。

<DiagramWasmRuntime />

ランタイムごと分離する必要がある場合は `freshWasmModule: true` を指定します。単独の `version()` 関数も、`freshWasmModule: true` を指定しない限り同じキャッシュを使います。

---

### `mode`

辞書を読み直さずに解析モードを取得・変更します。モード名は小文字で、大文字小文字を区別します。それ以外の値は `SuzumeError`（`InvalidInput`）を投げ、メッセージは `invalid mode: "fast" (expected one of: normal, search, split)` のようになります。

```typescript
get mode(): 'normal' | 'search' | 'split'
set mode(value: 'normal' | 'search' | 'split')
```

```typescript
console.log(suzume.mode) // "normal"
suzume.mode = 'split'
```

---

### `analyze(text)`

日本語テキストを解析し、トークンの配列を返します。

```typescript
analyze(text: string): readonly Morpheme[]
```

| パラメータ | 型 | 説明 |
|-----------|------|-------------|
| `text` | `string` | 解析する日本語テキスト |

**戻り値:** `readonly Morpheme[]`

**例:**
```typescript
const result = suzume.analyze('東京に行きました')

// 結果:
// [
//   { surface: '東京', pos: 'NOUN', posJa: '名詞', ... },
//   { surface: 'に', pos: 'PARTICLE', posJa: '助詞', ... },
//   { surface: '行き', pos: 'VERB', posJa: '動詞', ... },
//   { surface: 'まし', pos: 'AUX', posJa: '助動詞', ... },
//   { surface: 'た', pos: 'AUX', posJa: '助動詞', ... }
// ]
```

---

### `analyzeWithNormalizedText(text)`

トークンと、そのオフセットが参照する正規化後の文字列を返します。

```typescript
interface AnalysisResult {
  readonly normalizedText: string
  readonly morphemes: readonly Morpheme[]
}

analyzeWithNormalizedText(text: string): AnalysisResult
```

JavaScript の文字列を切り出す場合は UTF-16 オフセットを使います。

```typescript
const { normalizedText, morphemes } =
  suzume.analyzeWithNormalizedText('🎉𠮷字を読む')

for (const morpheme of morphemes) {
  const surface = normalizedText.slice(
    morpheme.startUtf16,
    morpheme.endUtf16,
  )
  console.log(surface)
}
```

`start` と `end` は `normalizedText` 内の Unicode コードポイント単位の位置です。`startUtf16` と `endUtf16` は JavaScript の UTF-16 コードユニット単位で、そのまま `String.prototype.slice()` に渡せます。絵文字や一部の漢字など、基本多言語面の外にある文字より後ろ、またはその文字をまたぐ範囲では両者の値が異なります。

オフセットは入力ではなく[正規化](/ja/docs/glossary#normalization)後の文字列を参照します。詳しくは[オフセット](/ja/docs/analysis-modes#offsets)を参照してください。内容を持つ記号と絵文字は、`preserveSymbols` が `false` でも `OTHER` として出力に残るため、オフセットの対応が欠けません。

---

### `generateTags(text, options?)`

検索インデックス、分類、コンテンツ分析用のタグを生成します。既定では内容語（名詞、動詞、形容詞、副詞）を返し、助詞、助動詞、形式名詞、低情報語を除外します。

```typescript
generateTags(text: string, options?: TagOptions): readonly Tag[]
```

**`Tag`:**

| プロパティ | 型 | 説明 |
|----------|------|-------------|
| `tag` | `string` | タグテキスト（`useBaseForm` 設定に応じて表層形または原形） |
| `pos` | `PosLabel` | [品詞](/ja/docs/glossary#pos)（`NOUN`, `VERB`, `ADJ`, `ADV` 等） |

| パラメータ | 型 | 説明 |
|-----------|------|-------------|
| `text` | `string` | タグを抽出する日本語テキスト |
| `options` | `TagOptions` | タグ生成のオプション設定 |

**`TagOptions`:**

| オプション | 型 | 既定 | 説明 |
|-----------|------|---------|-------------|
| `posFilter` | `TagPosLabel \| readonly TagPosLabel[]` | `undefined`（全て） | 抽出する品詞カテゴリ。名前 1 つまたは配列で指定します。`undefined`、`null`、空配列はフィルター可能な全カテゴリを含みます |
| `excludeBasic` | `boolean` | `false` | ひらがなのみの原形を持つ基本動詞等を除外 |
| `useBaseForm` | `boolean` | `true` | 表層形の代わりに[原形](/ja/docs/glossary#lemma)を使用 |
| `minLength` | `number` | `2` | タグの最小文字数。`0` から `4294967295` の整数 |
| `maxTags` | `number` | `0` | タグの最大数（0 = 無制限）。`0` から `4294967295` の整数 |
| `excludeParticles` | `boolean` | `true` | 助詞を除外。`posFilter` に `PARTICLE` を指定していない場合のみ適用 |
| `excludeAuxiliaries` | `boolean` | `true` | 助動詞を除外。`posFilter` に `AUX` を指定していない場合のみ適用 |
| `excludeFormalNouns` | `boolean` | `true` | こと、もの等の形式名詞を除外 |
| `excludeLowInfo` | `boolean` | `true` | 低情報語を除外 |
| `removeDuplicates` | `boolean` | `true` | 重複タグを削除 |

`TagPosLabel` は `'NOUN' | 'VERB' | 'ADJ' | 'ADV' | 'PARTICLE' | 'AUX'` で、パッケージのエントリから公開されています（`import type { TagPosLabel } from '@libraz/suzume'`）。名前は大文字小文字を区別して完全一致させる必要があり、`NOUN` を指定すると `PRON` も含まれます。タグジェネレーターが対象にするのは、名詞（代名詞を含む）、動詞、形容詞、副詞、助詞、助動詞です。フィルターが空でも、接続詞、記号などその他の品詞は除外されます。空でない `posFilter` は、対象品詞に対する追加のホワイトリストとして働きます。代名詞は `excludeLowInfo` で除外される場合があります。`PARTICLE` や `AUX` を指定すると、`excludeParticles` と `excludeAuxiliaries` が既定で `true` でも、助詞や助動詞が返されます。

無効な値は呼び出し全体を `SuzumeError`（`InvalidInput`）で失敗させ、メッセージには受け付ける名前が並びます。例: `invalid pos_filter: "adjective" (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)`。`minLength` や `maxTags` に小数、`NaN`、負数を渡すと `invalid min_length: 2.5 (expected an integer from 0 to 4294967295)` のように失敗します。

**戻り値:** `readonly Tag[]`

**例:**

```typescript
// 基本的な使い方
const tags = suzume.generateTags('東京スカイツリーに行きました')
// [{ tag: '東京', pos: 'NOUN' },
//  { tag: 'スカイツリー', pos: 'NOUN' },
//  { tag: '行く', pos: 'VERB' }]

// 名詞のみ
const nouns = suzume.generateTags('美しい花が静かに咲いている', {
  posFilter: ['NOUN'],
  minLength: 1,
})
// [{ tag: '花', pos: 'NOUN' }]

// 助詞と助動詞
const functionWords = suzume.generateTags('花が咲きます', {
  posFilter: ['PARTICLE', 'AUX'],
  minLength: 1,
})
// [{ tag: 'が', pos: 'PARTICLE' },
//  { tag: 'ます', pos: 'AUX' }]

// 基本動詞の除外（する、いる、ある、なる等のひらがなのみの原形を持つ語）
const tags2 = suzume.generateTags('新しいプロジェクトを開始して管理する', {
  excludeBasic: false
})
// [{ tag: '新しい', pos: 'ADJ' },
//  { tag: 'プロジェクト', pos: 'NOUN' },
//  { tag: '開始', pos: 'NOUN' },
//  { tag: 'する', pos: 'VERB' },
//  { tag: '管理', pos: 'NOUN' }]

const tags3 = suzume.generateTags('新しいプロジェクトを開始して管理する', {
  excludeBasic: true
})
// [{ tag: '新しい', pos: 'ADJ' },
//  { tag: 'プロジェクト', pos: 'NOUN' },
//  { tag: '開始', pos: 'NOUN' },
//  { tag: '管理', pos: 'NOUN' }]
// 'する' は除外される（原形がひらがなのみ）

// 結果数を制限
const top3 = suzume.generateTags('東京タワーと東京スカイツリーを見学しました', {
  maxTags: 3
})
// [{ tag: '東京', pos: 'NOUN' },
//  { tag: 'タワー', pos: 'NOUN' },
//  { tag: 'スカイツリー', pos: 'NOUN' }]
```

::: tip excludeBasic
`excludeBasic: true` は原形がすべてひらがなで書かれた語を除外します。する、いる、ある、なる、いく、くるなどを除外し、開始、管理、確認など漢字を含む語は残します。
:::

<DiagramTagFilters />

<TagDemo />

<details>
<summary>フィルターパイプライン</summary>

タグジェネレーターは以下の順序でフィルターを適用します。

| 手順 | フィルター | 動作 |
|----:|-----------|------|
| 1 | 助詞 | `excludeParticles` が `true` の場合に除外（既定）。ただし空でない `posFilter` で `PARTICLE` を指定した場合を除く |
| 2 | 助動詞 | `excludeAuxiliaries` が `true` の場合に除外（既定）。ただし空でない `posFilter` で `AUX` を指定した場合を除く |
| 3 | 形式名詞 | `excludeFormalNouns` が `true` の場合に除外（既定） |
| 4 | 低情報語 | `excludeLowInfo` が `true` の場合に除外（既定） |
| 5 | 接続詞 | 常に除外 |
| 6 | 記号 | 常に除外 |
| 7 | 品詞フィルター | `posFilter` が空でない場合は一致するカテゴリのみ通過し、指定した品詞は助詞・助動詞の除外も免れる。空または未指定でも、名詞（代名詞を含む）、動詞、形容詞、副詞、助詞、助動詞だけが対象 |
| 8 | 基本語 | `excludeBasic: true` の場合、ひらがなのみの原形を持つ語を除外 |
| 9 | タグ文字列 | `useBaseForm` に従って原形または表層形を選択 |
| 10 | 最小文字数 | Unicode 文字数が `minLength` 未満のタグを除外 |
| 11 | 重複排除 | `removeDuplicates` が `true` の場合に重複タグを削除 |
| 12 | 結果数 | `maxTags` 件で生成を終了。`0` は無制限 |

</details>

---

### `loadUserDictionary(data)`

解析器にソース形式の[ユーザー辞書](/ja/docs/glossary#user-dictionary)エントリを追加します。`clearUserDictionaries()` を呼ぶまで、読み込み内容は累積します。読み込みに失敗しても、それ以前に読み込んだ辞書は残ります。

```typescript
loadUserDictionary(data: string | Uint8Array): number
```

| パラメータ | 型 | 説明 |
|-----------|------|-------------|
| `data` | `string \| Uint8Array` | TSV 形式の辞書エントリ。テキストまたはその UTF-8 バイト列 |

**戻り値:** `number` — 登録した展開後エントリの件数。常に 1 以上です。活用形を展開するため、1 行から複数のエントリが登録されることがあり、件数は行数を上回る場合があります。

**例外:** ソースを読み込めない場合（空のテキストやエントリのないテキストを含む）は、ネイティブ側のコードとメッセージを持つ `SuzumeError`（operation は `load_user_dictionary`）を投げます。UTF-8 として正しくないバイト列は `Parse` と `Dictionary entry is not valid UTF-8 at line N` で失敗します。それ以外の型の引数には `InvalidInput` を投げます（例: `invalid dictionary: 123 (expected a string or binary data)`）。読み飛ばした行や展開処理の致命的でない診断は `dictionaryWarnings` に追加されます。

**形式:** `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]`。`conj_type` は省略可能で、活用形を展開させる場合に指定します。3 列目が既知の活用型でなければ原形として扱います。3 列目が数値の場合はエラーです。数値の原形を使うには、3 列目を空にして 4 列目に書きます。カンマ区切りの行や旧 4 列形式の行は `Parse` エラーになります。完全な形式は[ユーザー辞書](/ja/docs/user-dictionary)を参照してください。

**例:**
```typescript
// 単一エントリ
suzume.loadUserDictionary('ChatGPT\tNOUN\n') // 1

// 複数エントリ
suzume.loadUserDictionary(`
ChatGPT	NOUN
スカイツリー	NOUN
DeepL	NOUN
`) // 3

// 活用するエントリ: 件数には展開後の活用形も含まれる
suzume.loadUserDictionary('検査する\tVERB\tSURU\n') // 7

// UTF-8 バイト列（ファイルから読んだものなど）
suzume.loadUserDictionary(new TextEncoder().encode('ChatGPT\tNOUN\n')) // 1
```

---

### `loadBinaryDictionary(data)`

コンパイル済みバイナリ辞書（`.dic`）を実行時に追加します。バイナリ辞書とソース辞書の読み込み内容は累積します。

```typescript
loadBinaryDictionary(data: Uint8Array): number
```

| パラメータ | 型 | 説明 |
|-----------|------|-------------|
| `data` | `Uint8Array` | バイナリ辞書データ（.dic 形式） |

**戻り値:** `number` — 登録したエントリの件数。常に 1 以上です。

**例外:** バイト列を読み込めない場合は、コード `DictionaryLoadFailed` とネイティブ側のメッセージ（例: `Dictionary file too small`）を持つ `SuzumeError` を投げます。

**例:**
```typescript
// ファイルから読み込み（Node.js）
import { readFile } from 'fs/promises'
const dictData = new Uint8Array(await readFile('custom.dic'))
suzume.loadBinaryDictionary(dictData)

// URL から読み込み（ブラウザ）
const response = await fetch('/dictionaries/custom.dic')
const browserDictData = new Uint8Array(await response.arrayBuffer())
suzume.loadBinaryDictionary(browserDictData)
```

::: tip バイナリ辞書とソース辞書
バイナリ辞書（`.dic`）はソース TSV よりも高速に読み込めます。`suzume-cli dict compile` で TSV 辞書をコンパイルできます。
:::

---

### `clearUserDictionaries()`

呼び出し元が読み込んだ辞書と、その読み込み時に記録された警告を削除します。自動読み込みされた同梱ユーザー辞書があれば、その辞書は残ります。`destroy()` の後に呼ぶと `SuzumeError`（operation は `clear_user_dictionaries`）を投げます。

```typescript
clearUserDictionaries(): void
```

---

### `hasCoreDictionary`

同梱のコア辞書（[L2](/ja/docs/user-dictionary#dictionary-layers)）が読み込まれているかを返します。

```typescript
get hasCoreDictionary(): boolean
```

`skipCoreDictionary: true` で作成した場合や、コア辞書の自動読み込みに失敗した場合は `false` です。

---

### `version(options?)`

解析ハンドルを作成せずにバージョンを返します。

```typescript
import { version } from '@libraz/suzume'

const current = await version()
console.log(current) // SemVer 文字列
```

```typescript
function version(options?: RuntimeOptions): Promise<string>
```

WASM ランタイムを作成または取得するため、この関数は非同期です。モジュールを読み込めない場合は `SuzumeError`（`Internal`、operation は `version`）で reject されます。

---

### `dictionaryWarnings`

この解析器に記録された、処理を中断しない診断情報を返します。なければ空配列です。

```typescript
get dictionaryWarnings(): readonly string[]
```

配列には、作成時の辞書読み込み診断、任意のスコアラー設定診断、読み飛ばした行や展開後の重複など、読み込みに成功したソース辞書の警告が入ります。`clearUserDictionaries()` は呼び出し元が読み込んだソース辞書の警告を削除しますが、作成時の診断は残します。致命的な読み込み失敗は、読み込みメソッドが投げる `SuzumeError` として必ず報告されます。

---

### `wasmMemoryBytes()`

このランタイムが現在確保している WebAssembly 線形メモリのサイズをバイト単位で返します。

```typescript
wasmMemoryBytes(): number
```

共有ランタイム上のインスタンスは、同じ線形メモリのサイズを返します。`destroy()` の後に呼ぶと `SuzumeError` を投げます。

---

### `destroy()`

この解析ハンドルと関連するメモリを解放します。共有 WASM ランタイムは、ほかのインスタンスや今後作成するインスタンスのためにキャッシュへ残ります。

```typescript
destroy(): void
```

`destroy()` の後は、ハンドルを必要とするすべてのメンバー（`analyze`、`analyzeWithNormalizedText`、`generateTags`、辞書メソッド、`mode`、`dictionaryWarnings`、`hasCoreDictionary`、`wasmMemoryBytes`）がコード `InvalidInput`、メッセージ `Suzume instance has been released` の `SuzumeError` を投げます。`destroy()` 自体は何度呼んでも安全です。使い終わったインスタンスでは明示的に呼び出してください。呼ばなかった場合の挙動は[メモリ管理](#メモリ管理)を参照してください。

**例:**
```typescript
const suzume = await Suzume.create()
// ... suzume を使用 ...
suzume.destroy() // 即座にリソースを解放
```

---

## Morpheme インターフェース

単一のトークン（言語単位）を表します。

```typescript
interface Morpheme {
  readonly surface: string      // 表層形（テキスト中の表記）
  readonly pos: PosLabel        // 品詞（英語）
  readonly baseForm: string     // 原形
  readonly posJa: string        // 品詞（日本語）
  readonly conjType: string | null  // 活用型。該当なしなら null
  readonly conjForm: string | null  // 活用形。活用しない場合は null
  readonly extendedPos: string  // 安定した拡張品詞コード（例: "VERB_連用"）
  readonly start: number        // 正規化後テキスト内の開始位置（Unicode コードポイント単位）
  readonly end: number          // 正規化後テキスト内の終了位置（Unicode コードポイント単位）
  readonly startUtf16: number   // JavaScript UTF-16 単位の開始位置
  readonly endUtf16: number     // JavaScript UTF-16 単位の終了位置
  readonly isUserDict: boolean
  readonly isFormalNoun: boolean
  readonly isLowInfo: boolean
  readonly isUnknown: boolean
  readonly isFromDictionary: boolean
  readonly score: number
}
```

### プロパティ

| プロパティ | 型 | 説明 | 例 |
|----------|------|-------------|---------|
| `surface` | `string` | テキスト中の表層形 | `"食べ"` |
| `pos` | `PosLabel` | [品詞](/ja/docs/glossary#pos)（英語） | `"VERB"` |
| `baseForm` | `string` | [原形](/ja/docs/glossary#lemma) | `"食べる"` |
| `posJa` | `string` | 品詞（日本語） | `"動詞"` |
| `conjType` | `string \| null` | [活用型](/ja/docs/glossary#conjugation-type) | `"一段"` |
| `conjForm` | `string \| null` | [活用形](/ja/docs/glossary#conjugation-form) | `"連用形"` |
| `extendedPos` | `string` | 安定した[拡張品詞](/ja/docs/glossary#extended-pos)コード | `"VERB_連用"` |
| `start` | `number` | 正規化後テキスト内の開始位置（Unicode コードポイント単位） | `0` |
| `end` | `number` | 正規化後テキスト内の終了位置（Unicode コードポイント単位） | `2` |
| `startUtf16` | `number` | 正規化後テキスト内の開始位置（JavaScript UTF-16 単位） | `0` |
| `endUtf16` | `number` | 正規化後テキスト内の終了位置（JavaScript UTF-16 単位） | `2` |
| `isUserDict` | `boolean` | ユーザー辞書に一致した場合 `true` | `false` |
| `isFormalNoun` | `boolean` | こと、もの等の[形式名詞](/ja/docs/glossary#formal-noun)なら `true` | `false` |
| `isLowInfo` | `boolean` | タグ生成で低情報語として扱われる場合 `true` | `false` |
| `isUnknown` | `boolean` | 未知語候補として生成された場合 `true` | `true` |
| `isFromDictionary` | `boolean` | いずれかの辞書に一致した場合 `true` | `false` |
| `score` | `number` | 解析器がトークンに付けたコスト。小さいほど尤もらしく、入力が異なる場合は比較できない | `-0.17` |

`conjType` と `conjForm` は、活用しないトークン（名詞、助詞など）では `null` です。活用するトークンでも `null` や一部のみの設定になることがあります。たとえば形容詞 `美しかっ` は `conjForm` が `連用形` ですが `conjType` は `null` で、`見ている` の助動詞 `いる`（`AUX_継続`）も `conjForm` は `終止形` ですが `conjType` は `null` です。`conjType` が `null` でも活用しないとは限らないため、形の判断には `pos`、`extendedPos`、`conjForm` を使ってください。

### 品詞一覧（pos）

`PosLabel` は大分類の `pos` 値のユニオン型で、`Morpheme.pos` と `Tag.pos` の型です。全バインディング共通の大分類と拡張品詞の一覧は[品詞ラベル](/ja/docs/pos-labels)にあります。

## エラーハンドリング

パッケージが投げるエラーはすべて `Error` を継承した `SuzumeError` です。安定した `code`、エラーを起こした呼び出しを示す `operation`、ほかのエラーをラップする場合は `cause` を持ちます。ネイティブ側の失敗ではライブラリ自身のメッセージをそのまま使い、パッケージが接頭辞を付け足すことはありません。

```typescript
const ErrorCode = {
  Success: 0,
  InvalidUtf8: 1,
  DictionaryLoadFailed: 2,
  FileNotFound: 3,
  Parse: 4,
  OutOfMemory: 5,
  InvalidInput: 6,
  Internal: 7,
  Unknown: 255,
} as const
type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]

class SuzumeError extends Error {
  readonly code: ErrorCode
  readonly operation?: SuzumeOperation
  readonly cause?: unknown
  constructor(
    message: string,
    code: number = ErrorCode.Internal,
    options?: { operation?: SuzumeOperation; cause?: unknown },
  )
}
```

`ErrorCode` は通常のオブジェクトとユニオン型であり、数値から名前への逆引きはできません。`error.code` を読み、名前付きの定数と比較してください。0 から 7 は C ABI に対応し、`Unknown`（255）はバインディング用に予約されています。コンストラクターに渡したそれ以外の数値は `Unknown` になります。

`operation` は、他のバインディングと共通の snake_case の `SuzumeOperation` トークンのいずれかです。`create`、`analyze`、`generate_tags`、`load_user_dictionary`、`load_binary_dictionary`、`clear_user_dictionaries`、`mode`、`version`、`dictionary_warnings`、`has_core_dictionary`、`wasm_memory_bytes` があります。セッターはゲッターと同じトークンを持つため、不正な `mode` を代入した場合は `mode` が報告されます。

```typescript
import { ErrorCode, Suzume, SuzumeError } from '@libraz/suzume'

let suzume: Suzume | undefined
try {
  suzume = await Suzume.create()
  suzume.analyze('\uD800') // 対になっていない UTF-16 サロゲート
} catch (error) {
  if (error instanceof SuzumeError && error.code === ErrorCode.InvalidInput) {
    console.error(error.operation, error.message)
    // analyze invalid text: contains an unpaired surrogate
  }
} finally {
  suzume?.destroy()
}
```

| 状況 | 結果 |
|------|------|
| 無効なオプションや引数: 未知の `mode` や品詞名、範囲外のサイズ、真偽値でないフラグ、不正な `scorerOptions`、文字列でないテキスト、文字列でも `Uint8Array` でもない辞書、対になっていない UTF-16 サロゲートを含むテキスト（辞書テキストや `scorerOptions` のキー・文字列値を含む） | `InvalidInput` の `SuzumeError` を投げる。メッセージにはオプション名と受け付ける値が含まれる。例: `invalid text: 123 (expected a string)` |
| `Suzume.create()`、`analyze()`、`analyzeWithNormalizedText()`、`generateTags()`、辞書メソッド、モード変更、`clearUserDictionaries()` でネイティブ側が失敗した | ネイティブ側のコードとメッセージを持つ `SuzumeError` を投げる |
| WASM モジュールを読み込めない | `Suzume.create()` または `version()` が `SuzumeError`（`Internal`、operation は `create` または `version`）で reject される。読み込み時のエラーは `cause` に入る |
| `destroy()` の後に、有効なハンドルを必要とするメソッドを呼んだ | `InvalidInput` で、メッセージが `Suzume instance has been released` の `SuzumeError` を投げる |

`instanceof SuzumeError` はオプションのエラーも捕捉するため、呼び出し側の誤りとネイティブ側の失敗は `code` で区別してください。

1 回の呼び出しに複数の問題がある場合、報告されるのは次の順で最初のものです。解放済みのインスタンス、テキスト、そして `SuzumeOptions` と `TagOptions` の表の行の順に並んだオプションです。

::: danger WebAssembly のメモリ不足
メモリ確保に失敗すると、通常の `OutOfMemory` を返さず WASM ランタイムが停止します。回復可能な `SuzumeError` の経路には入らず、停止したランタイムは再利用できません。既定では複数のインスタンスがランタイムを共有するため、同じランタイム上のほかのハンドルも使えなくなります。長い文書は分割して処理してください。障害をランタイム単位で分離する必要がある場合は `freshWasmModule: true` を使います。
:::

---

## メモリ管理

Suzume は JavaScript ヒープの外にある WebAssembly 線形メモリにメモリを確保します。GC からどちら側が見えるかは[共有 WASM ランタイム](#共有-wasm-ランタイム) の図を参照してください。Node.js では、WASM メモリは V8 のヒープ使用量に反映されません。`destroy()` を呼ばずに多くのハンドルを作成すると、GC が負荷を検知できず、`FinalizationRegistry` による解放も遅れるため、メモリ使用量が増える場合があります。解放の契約は `destroy()` であり、`FinalizationRegistry` は保険にすぎません。サーバーサイドのコードでは特に、`destroy()` を明示的に呼び出してください。

インスタンスへの呼び出しはすべて同期的に完了まで実行されるため、1 つの JavaScript スレッド内では 1 つのインスタンスを自由に共有できます。Worker ごとに専用のインスタンスが必要です。WebAssembly モジュールは、それを読み込んだスレッドに属するためです。

```typescript
// 使用後にクリーンアップ
const suzume = await Suzume.create()
try {
  const result = suzume.analyze(text)
  // 結果を処理...
} finally {
  suzume.destroy()
}

// 長時間実行するアプリではインスタンスを再利用
class MyApp {
  private suzume: Suzume | null = null

  async init() {
    this.suzume = await Suzume.create()
  }

  analyze(text: string) {
    return this.suzume?.analyze(text) ?? []
  }

  dispose() {
    this.suzume?.destroy()
    this.suzume = null
  }
}
```
