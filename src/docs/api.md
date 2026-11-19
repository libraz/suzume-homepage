---
title: "JavaScript / WASM API Reference"
description: "Reference for @libraz/suzume in browsers, Node.js, Deno and Bun: Suzume.create options, analyze, generateTags, user dictionaries, Morpheme fields and errors."
---

# API Reference

This page documents the JavaScript / WASM binding of Suzume, published to npm as [`@libraz/suzume`](/docs/installation). Python, Go, C/C++, and the two command-line interfaces have separate guides.

## Suzume Class

The main class for Japanese tokenization.

### `Suzume.create(options?)`

Creates a new Suzume instance.

```typescript
static async create(options?: SuzumeOptions & RuntimeOptions): Promise<Suzume>
```

**`RuntimeOptions`:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `wasmPath` | `string` | `undefined` | URL or path of `suzume.wasm`, for bundlers that move it |
| `freshWasmModule` | `boolean` | `false` | Instantiate an isolated WASM runtime instead of using the shared cached runtime |

**`SuzumeOptions`:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `preserveVu` | `boolean` | `true` | Preserve ヴ (don't normalize to ビ etc.) |
| `preserveCase` | `boolean` | `true` | Preserve case (don't lowercase ASCII) |
| `preserveSymbols` | `boolean` | `false` | Preserve punctuation-like `SYMBOL` tokens; emoji and content-bearing symbols remain `OTHER` regardless of this option |
| `mode` | `'normal' \| 'search' \| 'split'` | `'normal'` | Analysis mode. Use `search` or `split` for search-oriented segmentation |
| `lemmatize` | `boolean` | `true` | Correct base forms after analysis; POS and conjugation annotations are computed either way |
| `mergeCompounds` | `boolean` | `false` | Merge consecutive noun compounds where possible |
| `skipBundledUserDictionary` | `boolean` | `false` | Skip automatic loading of the bundled user dictionary |
| `skipCoreDictionary` | `boolean` | `false` | Skip automatic loading of the bundled L2 core dictionary |
| `reportScorerConfig` | `boolean` | `false` | Add scorer configuration diagnostics to `dictionaryWarnings` |
| `skipEnvConfig` | `boolean` | `false` | Ignore native scorer configuration environment variables; has no effect in the WASM build |
| `scorerOptions` | `string \| Record<string, unknown> \| null` | `undefined` | Final-priority scorer overrides, supplied as JSON text or an object serialized to JSON; `null` means none |

Boolean options are validated, not coerced: `preserveVu: 'false'` throws `invalid preserve_vu: "false" (expected a boolean)`. A `null` or unrecognized `mode` is invalid as well. Unknown option keys are ignored at runtime, while TypeScript rejects them at compile time. Every invalid option rejects `Suzume.create()` with a `SuzumeError` (see [Error Handling](#error-handling)).

Currency and unit signs, arrows, mathematical or technical marks, and emoji carry text content, so the default analysis keeps them as `OTHER`. Set `preserveSymbols: true` only when punctuation-like tokens such as `。` must also appear in the result.

**Returns:** `Promise<Suzume>`

**Example:**
```typescript
// Default usage
const defaultSuzume = await Suzume.create()
defaultSuzume.destroy()

// Custom WASM path
const customWasmSuzume = await Suzume.create({ wasmPath: '/path/to/suzume.wasm' })
customWasmSuzume.destroy()

// With options
const searchSuzume = await Suzume.create({
  preserveSymbols: true,
  preserveVu: false,
  mode: 'search',
  mergeCompounds: true,
  scorerOptions: {
    unary: { noun_prior: 0.25 },
  },
})
searchSuzume.destroy()
```

**Analysis modes:**

The `mode` option controls how text is segmented:

| Mode | Segmentation |
|------|--------------|
| `normal` | Balanced segmentation for general use (default) |
| `search` | Search-oriented output that merges consecutive noun compounds into larger searchable units |
| `split` | The most aggressive segmentation, breaking compounds into their smallest meaningful units |

In `normal` mode, `mergeCompounds` controls noun-compound merging. `search` enables merging, while `split` disables it.

`scorerOptions` is validated during construction. Malformed JSON text rejects `Suzume.create()` with a `SuzumeError` (`Parse`, operation `create`), and an object that cannot be serialized, including one holding `NaN`, `Infinity`, `-Infinity` or `undefined` at any depth, fails with `invalid scorer_options: not serializable as JSON`. `reportScorerConfig: true` records the active configuration in `dictionaryWarnings`. The WASM build does not read the native scorer environment layer, so `skipEnvConfig` has no effect in this binding. The WASM binding has no `dataDirectory` option; the bundled dictionaries are always the ones inside the WASM module.

#### Shared WASM runtime

By default, calls with the same `wasmPath` share one cached WASM runtime. Each `Suzume` object gets its own analyzer handle and options inside that runtime's linear memory.

<DiagramWasmRuntime />

Set `freshWasmModule: true` when an instance must have an isolated runtime. The standalone `version()` function uses the same cache unless it also receives `freshWasmModule: true`.

---

### `mode`

Reads or changes the analysis mode without reloading dictionaries. Mode names are case-sensitive and lowercase; any other value throws a `SuzumeError` (`InvalidInput`) such as `invalid mode: "fast" (expected one of: normal, search, split)`.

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

Analyzes Japanese text and returns an array of tokens.

```typescript
analyze(text: string): readonly Morpheme[]
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `text` | `string` | Japanese text to analyze |

**Returns:** `readonly Morpheme[]`

**Example:**
```typescript
const result = suzume.analyze('東京に行きました')

// Result:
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

Analyzes text and returns both the morphemes and the exact normalized string their offsets refer to.

```typescript
interface AnalysisResult {
  readonly normalizedText: string
  readonly morphemes: readonly Morpheme[]
}

analyzeWithNormalizedText(text: string): AnalysisResult
```

Use the UTF-16 offsets when slicing a JavaScript string:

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

`start` and `end` are Unicode code-point offsets into `normalizedText`. `startUtf16` and `endUtf16` are JavaScript UTF-16 code-unit offsets and can be passed directly to `String.prototype.slice()`. The two sets differ before or across characters outside the Basic Multilingual Plane, including many emoji and rare kanji.

Offsets refer to the [normalized](/docs/glossary#normalization) text, which may differ from the input; see [Offsets](/docs/analysis-modes#offsets) for the concept. Content-bearing symbols and emoji stay in the default output as `OTHER`, so their ranges remain represented even when `preserveSymbols` is `false`.

---

### `generateTags(text, options?)`

Generates tags for search indexing, classification, and content analysis. By default it returns content words (nouns, verbs, adjectives, and adverbs) while filtering out particles, auxiliaries, formal nouns, and low-information words.

```typescript
generateTags(text: string, options?: TagOptions): readonly Tag[]
```

**`Tag`:**

| Property | Type | Description |
|----------|------|-------------|
| `tag` | `string` | Tag text (surface or base form depending on `useBaseForm`) |
| `pos` | `PosLabel` | [Part of speech](/docs/glossary#pos) (`NOUN`, `VERB`, `ADJ`, `ADV`, etc.) |

| Parameter | Type | Description |
|-----------|------|-------------|
| `text` | `string` | Japanese text to extract tags from |
| `options` | `TagOptions` | Optional tag generation settings |

**`TagOptions`:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `posFilter` | `TagPosLabel \| readonly TagPosLabel[]` | `undefined` (all) | POS categories to include, as one name or an array; `undefined`, `null` and an empty array include every filterable category |
| `excludeBasic` | `boolean` | `false` | Exclude basic verbs/words with hiragana-only base form |
| `useBaseForm` | `boolean` | `true` | Use the [base form](/docs/glossary#lemma) instead of the surface form |
| `minLength` | `number` | `2` | Minimum tag length in characters; an integer from `0` to `4294967295` |
| `maxTags` | `number` | `0` | Maximum number of tags (0 = unlimited); an integer from `0` to `4294967295` |
| `excludeParticles` | `boolean` | `true` | Exclude particles; applies only when `PARTICLE` is not named in `posFilter` |
| `excludeAuxiliaries` | `boolean` | `true` | Exclude auxiliaries; applies only when `AUX` is not named in `posFilter` |
| `excludeFormalNouns` | `boolean` | `true` | Exclude formal nouns such as こと and もの |
| `excludeLowInfo` | `boolean` | `true` | Exclude low-information words |
| `removeDuplicates` | `boolean` | `true` | Remove duplicate tags |

`TagPosLabel` is `'NOUN' | 'VERB' | 'ADJ' | 'ADV' | 'PARTICLE' | 'AUX'`, exported from the package entry (`import type { TagPosLabel } from '@libraz/suzume'`). Names are exact and case-sensitive, and a `NOUN` filter also admits `PRON`. The generator always considers nouns (including pronouns), verbs, adjectives, adverbs, particles, and auxiliaries; conjunctions, symbols, and other POS categories are excluded even when the filter is empty. A non-empty `posFilter` adds a whitelist over those filterable categories. Pronouns can still be removed by `excludeLowInfo`. Naming `PARTICLE` or `AUX` returns those tags even though `excludeParticles` and `excludeAuxiliaries` default to `true`.

Invalid values fail the whole call with a `SuzumeError` (`InvalidInput`) that lists the accepted names, for example `invalid pos_filter: "adjective" (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)`. Invalid `minLength` or `maxTags` values (fractions, `NaN`, negatives) throw `invalid min_length: 2.5 (expected an integer from 0 to 4294967295)`.

**Returns:** `readonly Tag[]`

**Examples:**

```typescript
// Basic usage
const tags = suzume.generateTags('東京スカイツリーに行きました')
// [{ tag: '東京', pos: 'NOUN' },
//  { tag: 'スカイツリー', pos: 'NOUN' },
//  { tag: '行く', pos: 'VERB' }]

// Nouns only
const nouns = suzume.generateTags('美しい花が静かに咲いている', {
  posFilter: ['NOUN'],
  minLength: 1,
})
// [{ tag: '花', pos: 'NOUN' }]

// Particles and auxiliaries
const functionWords = suzume.generateTags('花が咲きます', {
  posFilter: ['PARTICLE', 'AUX'],
  minLength: 1,
})
// [{ tag: 'が', pos: 'PARTICLE' },
//  { tag: 'ます', pos: 'AUX' }]

// Exclude basic verbs (hiragana-only base form like する, いる, ある, なる...)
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
// 'する' is excluded (base form is hiragana-only)

// Limit results
const top3 = suzume.generateTags('東京タワーと東京スカイツリーを見学しました', {
  maxTags: 3
})
// [{ tag: '東京', pos: 'NOUN' },
//  { tag: 'タワー', pos: 'NOUN' },
//  { tag: 'スカイツリー', pos: 'NOUN' }]
```

::: tip excludeBasic
`excludeBasic: true` filters out words whose base form is written entirely in hiragana. It removes entries such as する, いる, ある, なる, いく, and くる while keeping kanji-containing entries such as 開始, 管理, and 確認.
:::

<details>
<summary>Filter pipeline</summary>

The tag generator applies these filters in order:

| Step | Filter | Behavior |
|-----:|--------|----------|
| 1 | Particles | Excluded when `excludeParticles` is `true` (default), unless `PARTICLE` is named in a non-empty `posFilter` |
| 2 | Auxiliaries | Excluded when `excludeAuxiliaries` is `true` (default), unless `AUX` is named in a non-empty `posFilter` |
| 3 | Formal nouns | Excluded when `excludeFormalNouns` is `true` (default) |
| 4 | Low-info words | Excluded when `excludeLowInfo` is `true` (default) |
| 5 | Conjunctions | Always excluded |
| 6 | Symbols | Always excluded |
| 7 | POS filter | If `posFilter` is non-empty, only matching categories pass, and a named POS lifts its own particle or auxiliary exclusion; an empty or undefined filter still admits only nouns (including pronouns), verbs, adjectives, adverbs, particles, and auxiliaries |
| 8 | Basic words | If `excludeBasic: true`, words with hiragana-only base form are excluded |
| 9 | Tag text | The base form or surface is selected according to `useBaseForm` |
| 10 | Min length | Tags shorter than `minLength` Unicode characters are excluded |
| 11 | Deduplication | Duplicate tags are removed when `removeDuplicates` is `true` |
| 12 | Result limit | Generation stops at `maxTags`; `0` is unlimited |

</details>

---

### `loadUserDictionary(data)`

Adds source [user dictionary](/docs/glossary#user-dictionary) entries to the analyzer. Loads are cumulative until `clearUserDictionaries()` is called, and a failed load leaves earlier dictionaries installed.

```typescript
loadUserDictionary(data: string | Uint8Array): number
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `data` | `string \| Uint8Array` | Dictionary entries in the TSV format, as text or as its UTF-8 bytes |

**Returns:** `number` — the count of expanded entries installed, always at least 1. One source row can install multiple entries when Suzume expands conjugated forms, so the count can exceed the number of rows.

**Throws:** `SuzumeError` with the native code and text, operation `load_user_dictionary`, when the source cannot be loaded, including empty or entry-less text. Bytes that are not valid UTF-8 fail with `Parse` and `Dictionary entry is not valid UTF-8 at line N`. Any other argument type throws `InvalidInput`, for example `invalid dictionary: 123 (expected a string or binary data)`. Nonfatal skipped-row and expansion diagnostics are appended to `dictionaryWarnings`.

**Format:** `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]`. The conjugation type is optional; specify it when inflected forms should be expanded. A third field that is not a recognized conjugation type is treated as the base form. A numeric third field is an error; to use a numeric base form, write it in column 4 and leave column 3 empty. Comma-delimited rows and rows in the old four-column layout fail with a `Parse` error. See [User Dictionaries](/docs/user-dictionary) for the complete format.

**Example:**
```typescript
// Single entry
suzume.loadUserDictionary('ChatGPT\tNOUN\n') // 1

// Multiple entries
suzume.loadUserDictionary(`
ChatGPT	NOUN
スカイツリー	NOUN
DeepL	NOUN
`) // 3

// Conjugating entry: the count includes the expanded forms
suzume.loadUserDictionary('検査する\tVERB\tSURU\n') // 7

// UTF-8 bytes, for example read from a file
suzume.loadUserDictionary(new TextEncoder().encode('ChatGPT\tNOUN\n')) // 1
```

---

### `loadBinaryDictionary(data)`

Adds a compiled binary dictionary (`.dic`) at runtime. Binary and source dictionary loads are cumulative.

```typescript
loadBinaryDictionary(data: Uint8Array): number
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `data` | `Uint8Array` | Binary dictionary data (.dic format) |

**Returns:** `number` — the count of entries installed, always at least 1.

**Throws:** `SuzumeError` with code `DictionaryLoadFailed` and the native text (for example `Dictionary file too small`) when the bytes cannot be loaded.

**Example:**
```typescript
// Load from file (Node.js)
import { readFile } from 'fs/promises'
const dictData = new Uint8Array(await readFile('custom.dic'))
suzume.loadBinaryDictionary(dictData)

// Load from URL (Browser)
const response = await fetch('/dictionaries/custom.dic')
const browserDictData = new Uint8Array(await response.arrayBuffer())
suzume.loadBinaryDictionary(browserDictData)
```

::: tip Binary vs source dictionaries
Binary dictionaries (`.dic`) load faster than source TSV. Use `suzume-cli dict compile` to compile a TSV dictionary.
:::

---

### `clearUserDictionaries()`

Removes dictionaries loaded by the caller and clears their runtime warnings. The automatically loaded bundled user dictionary, if present, remains installed. Throws `SuzumeError` (operation `clear_user_dictionaries`) after `destroy()`.

```typescript
clearUserDictionaries(): void
```

---

### `hasCoreDictionary`

Reports whether the bundled L2 core dictionary is loaded.

```typescript
get hasCoreDictionary(): boolean
```

This is `false` when the analyzer was created with `skipCoreDictionary: true` or when automatic core-dictionary loading failed.

---

### `version(options?)`

Returns the version without creating an analyzer handle.

```typescript
import { version } from '@libraz/suzume'

const current = await version()
console.log(current) // semantic-version string
```

```typescript
function version(options?: RuntimeOptions): Promise<string>
```

The function is asynchronous because it must instantiate or retrieve the WASM runtime. If the module cannot be loaded, it rejects with a `SuzumeError` (`Internal`, operation `version`).

---

### `dictionaryWarnings`

Returns nonfatal diagnostics recorded for this analyzer, or an empty array when there are none.

```typescript
get dictionaryWarnings(): readonly string[]
```

The array contains constructor-time dictionary-loading diagnostics, optional scorer-configuration diagnostics, and warnings from successful source dictionary loads, such as skipped records or duplicate expanded entries. `clearUserDictionaries()` removes warnings from caller-loaded source dictionaries while retaining construction diagnostics. A fatal load failure is always reported as a `SuzumeError` thrown by the loading method.

---

### `wasmMemoryBytes()`

Returns the current size of this runtime's WebAssembly linear memory in bytes.

```typescript
wasmMemoryBytes(): number
```

Instances on the shared runtime report the same underlying memory size. Throws `SuzumeError` after `destroy()`.

---

### `destroy()`

Releases this analyzer handle and its allocations. The shared WASM runtime remains cached for other and future instances.

```typescript
destroy(): void
```

After `destroy()`, every member that needs the handle (`analyze`, `analyzeWithNormalizedText`, `generateTags`, the dictionary methods, `mode`, `dictionaryWarnings`, `hasCoreDictionary`, `wasmMemoryBytes`) throws a `SuzumeError` with code `InvalidInput` and the message `Suzume instance has been released`. `destroy()` itself is idempotent. Call it explicitly when you are done with an instance. See [Memory Management](#memory-management) for what happens if you do not.

**Example:**
```typescript
const suzume = await Suzume.create()
// ... use suzume ...
suzume.destroy() // Free resources immediately
```

---

## Morpheme Interface

Represents a single linguistic token.

```typescript
interface Morpheme {
  readonly surface: string      // Surface form (as appears in text)
  readonly pos: PosLabel        // Part of speech (English)
  readonly baseForm: string     // Base form
  readonly posJa: string        // Part of speech (Japanese)
  readonly conjType: string | null  // Conjugation type; null if none applies
  readonly conjForm: string | null  // Conjugation form; null if not conjugatable
  readonly extendedPos: string  // Stable extended POS code (e.g. "VERB_連用")
  readonly start: number        // Start Unicode code-point offset in normalized text
  readonly end: number          // End Unicode code-point offset in normalized text
  readonly startUtf16: number   // Start JavaScript UTF-16 offset
  readonly endUtf16: number     // End JavaScript UTF-16 offset
  readonly isUserDict: boolean
  readonly isFormalNoun: boolean
  readonly isLowInfo: boolean
  readonly isUnknown: boolean
  readonly isFromDictionary: boolean
  readonly score: number
}
```

### Properties

| Property | Type | Description | Example |
|----------|------|-------------|---------|
| `surface` | `string` | Surface form as it appears in text | `"食べ"` |
| `pos` | `PosLabel` | [Part of speech](/docs/glossary#pos) in English | `"VERB"` |
| `baseForm` | `string` | [Base form](/docs/glossary#lemma) | `"食べる"` |
| `posJa` | `string` | Part of speech in Japanese | `"動詞"` |
| `conjType` | `string \| null` | [Conjugation type](/docs/glossary#conjugation-type) | `"一段"` |
| `conjForm` | `string \| null` | [Conjugation form](/docs/glossary#conjugation-form) | `"連用形"` |
| `extendedPos` | `string` | Stable [extended POS](/docs/glossary#extended-pos) code | `"VERB_連用"` |
| `start` | `number` | Start Unicode code-point offset in normalized text | `0` |
| `end` | `number` | End Unicode code-point offset in normalized text | `2` |
| `startUtf16` | `number` | Start JavaScript UTF-16 offset in normalized text | `0` |
| `endUtf16` | `number` | End JavaScript UTF-16 offset in normalized text | `2` |
| `isUserDict` | `boolean` | True when matched from a user dictionary | `false` |
| `isFormalNoun` | `boolean` | True for [formal nouns](/docs/glossary#formal-noun) such as こと and もの | `false` |
| `isLowInfo` | `boolean` | True when marked as low information for tag generation | `false` |
| `isUnknown` | `boolean` | True when generated as an unknown-word candidate | `true` |
| `isFromDictionary` | `boolean` | True when matched from any dictionary | `false` |
| `score` | `number` | Candidate score/cost used by the analyzer | `-0.17` |

`conjType` and `conjForm` are `null` for tokens that do not conjugate (nouns, particles). They can also be `null` or partly filled for tokens that do: `conjForm` may be set while `conjType` is `null`, as for the adjective `美しかっ` (`conjForm` `連用形`) or the auxiliary `いる` in `見ている` (`AUX_継続`, `conjForm` `終止形`). Treat a `null` `conjType` as "no conjugation type available", not as "does not conjugate"; use `pos`, `extendedPos`, and `conjForm` to judge the form.

### Part of Speech Values

`PosLabel` is the union of the `pos` values below, and is the type of both `Morpheme.pos` and `Tag.pos`.

| `pos` | `posJa` | Description |
|-------|---------|-------------|
| `NOUN` | 名詞 | Nouns |
| `VERB` | 動詞 | Verbs |
| `ADJ` | 形容詞 | Adjectives |
| `ADV` | 副詞 | Adverbs |
| `PARTICLE` | 助詞 | Particles |
| `AUX` | 助動詞 | Auxiliary verbs |
| `PRON` | 代名詞 | Pronouns |
| `DET` | 連体詞 | Adnominal adjectives |
| `CONJ` | 接続詞 | Conjunctions |
| `INTJ` | 感動詞 | Interjections |
| `PREFIX` | 接頭辞 | Prefixes |
| `SUFFIX` | 接尾辞 | Suffixes |
| `SYMBOL` | 記号 | Symbols |
| `OTHER` | その他 | Other/Unknown |

### Extended POS Values

The `extendedPos` property provides fine-grained subcategories beyond the basic `pos` tag. This is useful when you need to distinguish conjugation forms, particle roles, auxiliary functions, or noun subtypes.

**Verb forms:**

| Value | Description | Example |
|-------|-------------|---------|
| `VERB_終止` | 終止形: dictionary form | 食べる, 書く |
| `VERB_連用` | 連用形: continuative form | 食べ, 書き |
| `VERB_未然` | 未然形: irrealis form | 食べ-, 書か- |
| `VERB_音便` | 音便形: euphonic change | 書い-, 泳い- |
| `VERB_て形` | て形 | 食べて, 書いて |
| `VERB_仮定` | 仮定形: conditional | 食べれば, 書けば |
| `VERB_仮定縮約` | Colloquial conditional with fused ば | 行きゃ, 食べりゃ, すりゃ |
| `VERB_命令` | 命令形: imperative | 食べろ, 書け |
| `VERB_連体` | 連体形: attributive | (same as shuushi in modern Japanese) |
| `VERB_た形` | た形: past | 食べた, 書いた |
| `VERB_たら形` | たら形: conditional past | 食べたら, 書いたら |

**Adjective forms:**

| Value | Description | Example |
|-------|-------------|---------|
| `ADJ_終止` | 終止形: basic form | 美しい, 高い |
| `ADJ_連用` | 連用形(く): adverbial | 美しく, 高く |
| `ADJ_語幹` | 語幹: stem (ガル接続) | 美し-, 高- |
| `ADJ_かっ` | かっ形: past stem | 美しかっ-, 高かっ- |
| `ADJ_け形` | け形: conditional stem | 美しけれ- |
| `ADJ_未然` | 未然形 | 美しかろ- |
| `ADJ_NA` | ナ形容詞: na-adjective stem | 静か, 綺麗 |

**Auxiliaries:**

| Value | Description | Example |
|-------|-------------|---------|
| `AUX_過去` | 過去: past tense | た, だ |
| `AUX_丁寧` | 丁寧: polite | ます, まし, ませ |
| `AUX_否定` | 否定 | ない, なかっ |
| `AUX_否定古` | 否定(古語) | ぬ, ん |
| `AUX_打消推量` | 打消推量 | まい |
| `AUX_文語断定` | 文語の断定 | なり |
| `AUX_文語過去` | 文語の過去 | けり |
| `AUX_文語断定連体` | 文語の断定・連体 | たる |
| `AUX_文語完了` | 文語の完了 | つ, ぬ |
| `AUX_文語過去キ` | Classical past auxiliary き and its inflections | き, し, しか |
| `AUX_文語当為` | 文語の当為 | べし |
| `AUX_不可能` | 不可能 | かねる |
| `AUX_授受` | 授受 | あげる, くれる, もらう |
| `AUX_願望` | 願望 | たい, たかっ |
| `AUX_意志` | 意志/推量 | う, よう |
| `AUX_受身` | 受身 | れる, られる |
| `AUX_使役` | 使役 | せる, させる |
| `AUX_可能` | 可能 | れる, られる |
| `AUX_継続` | 継続 | いる, い, おる |
| `AUX_卑罵` | Pejorative auxiliary | やがる (`来やがった`) |
| `AUX_完了` | 完了 | しまう, ちゃう |
| `AUX_準備` | 準備 | おく, とく |
| `AUX_試行` | 試行 | みる |
| `AUX_進行` | 進行方向 | いく |
| `AUX_接近` | 接近 | くる |
| `AUX_開始` | 開始 | はじめる |
| `AUX_様態` | 様態 | そう |
| `AUX_推定` | 推定 | らしい |
| `AUX_推定語幹` | Stem of the conjectural auxiliary | らし (`本らしさ`) |
| `AUX_現在推量` | Classical present conjecture | らむ (`行くらむ`) |
| `AUX_みたい` | 推定 | みたい |
| `AUX_断定` | 断定 | だ, で, な, なら |
| `AUX_丁寧断定` | 丁寧断定 | です, でし |
| `AUX_尊敬` | 尊敬 | れる, られる |
| `AUX_丁重` | 丁重 | ござる |
| `AUX_過度` | 過度 | すぎる |
| `AUX_ガル` | ガル接続 | がる |
| `AUX_よう` | 様態・比況 | よう |
| `AUX_KURUWA_POLITE` | Polite ending in historical kuruwa speech | なんし, なんした |

**Particles:**

| Value | Description | Example |
|-------|-------------|---------|
| `PART_格` | 格助詞 | が, を, に, で, へ, と, から, まで, より |
| `PART_係` | 係助詞 | は, も |
| `PART_終` | 終助詞 | ね, よ, わ, な, か |
| `PART_接続` | 接続助詞 | て, で, ば, ながら, たり, けど |
| `PART_接続終止` | Conjunctive particle attached to a finite predicate | が |
| `PART_選択` | Choice/listing particle | か (`雨か雪`) |
| `PART_引用` | 引用助詞 | と（引用） |
| `PART_副` | 副助詞 | ばかり, だけ, ほど, しか, など |
| `PART_準体` | 準体助詞 | の |
| `PART_係結` | 係結び | こそ, さえ, すら |

**Nouns:**

| Value | Description | Example |
|-------|-------------|---------|
| `NOUN` | 普通名詞 | 東京, 天気 |
| `NOUN_非日本語` | Noun candidate written in Latin letters or digits | ABC, 123 |
| `NOUN_形式` | 形式名詞 | こと, もの, ところ, わけ |
| `NOUN_転成` | 連用形転成名詞 | 読み, 書き |
| `NOUN_固有` | 固有名詞 | — |
| `NOUN_姓` | 固有名詞(姓) | 田中, 鈴木 |
| `NOUN_名` | 固有名詞(名) | 太郎 |
| `NOUN_数` | 数詞 | 一, 100 |

**Other:**

| Value | Description |
|-------|-------------|
| `PRON` | 代名詞 |
| `PRON_疑問` | 疑問詞 (何, 誰, どこ) |
| `ADV` | 副詞 |
| `ADV_引用` | 引用副詞 (そう, こう) |
| `ADV_疑問` | Interrogative adverbs: なぜ, なんで, どうして |
| `CONJ` | 接続詞 |
| `DET` | 連体詞 |
| `PREFIX` | 接頭辞 |
| `SUFFIX` | 接尾辞 |
| `SUFFIX_直後` | 直後を表す接尾辞 |
| `SUFFIX_傾向` | 傾向を表す接尾辞 |
| `SUFFIX_気配` | Trace/indication suffix: っけ (`飾りっけ`) |
| `DET_引用` | 引用を伴う連体詞 |
| `SYMBOL` | 記号 |
| `INTJ` | 感動詞 |
| `INTJ_挨拶` | Greeting interjections: ありがとう, ごめん, すみません |
| `OTHER` | その他 |
| `UNKNOWN` | 不明 |

---

## Error Handling

Every error the package throws is a `SuzumeError`, which extends `Error`. It carries a stable `code`, the `operation` that raised it, and, when it wraps another error, a `cause`. Native failures keep the library's own message text; the package adds no prefix.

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

`ErrorCode` is a plain object plus a union type, so there is no reverse lookup from number to name; read `error.code` and compare it with the named constants. Values 0 to 7 mirror the C ABI; `Unknown` (255) is reserved for the binding, and any other number passed to the constructor becomes `Unknown`.

`operation` is one of the snake_case `SuzumeOperation` tokens shared with the other bindings: `create`, `analyze`, `generate_tags`, `load_user_dictionary`, `load_binary_dictionary`, `clear_user_dictionaries`, `mode`, `version`, `dictionary_warnings`, `has_core_dictionary` and `wasm_memory_bytes`. A setter carries its getter's token, so assigning an invalid `mode` reports `mode`.

```typescript
import { ErrorCode, Suzume, SuzumeError } from '@libraz/suzume'

let suzume: Suzume | undefined
try {
  suzume = await Suzume.create()
  suzume.analyze('\uD800') // unpaired UTF-16 surrogate
} catch (error) {
  if (error instanceof SuzumeError && error.code === ErrorCode.InvalidInput) {
    console.error(error.operation, error.message)
    // analyze invalid text: contains an unpaired surrogate
  }
} finally {
  suzume?.destroy()
}
```

| Situation | Result |
|-----------|--------|
| Invalid option or argument: unknown `mode` or POS name, a size outside its range, a non-boolean flag, bad `scorerOptions`, a non-string text, a dictionary that is neither a string nor a `Uint8Array`, or text with an unpaired UTF-16 surrogate (dictionary text and the keys and string values of `scorerOptions` included) | Throws `SuzumeError` with `InvalidInput`; the message names the option and the accepted values, for example `invalid text: 123 (expected a string)` |
| Native failure in `Suzume.create()`, `analyze()`, `analyzeWithNormalizedText()`, `generateTags()`, the dictionary methods, mode changes, or `clearUserDictionaries()` | Throws `SuzumeError` with the native code and text |
| WASM module fails to load | `Suzume.create()` or `version()` rejects with `SuzumeError` (`Internal`, operation `create` or `version`); the loader error is the `cause` |
| Method that needs a live handle, called after `destroy()` | Throws `SuzumeError` with `InvalidInput` and the message `Suzume instance has been released` |

`instanceof SuzumeError` also catches option errors, so check `code` to tell a caller mistake from a native failure.

When a call has more than one problem, the error reported is the first in this order: a released instance, then the text, then the options in the row order of the `SuzumeOptions` and `TagOptions` tables.

::: danger WebAssembly out-of-memory behavior
An allocation failure aborts the WASM runtime instead of returning a normal `OutOfMemory` result. It does not follow the catchable `SuzumeError` path, and the affected runtime cannot be reused. Because instances share a runtime by default, an abort also invalidates the other handles on that runtime. Process long documents in chunks, and use `freshWasmModule: true` when failure isolation is required.
:::

---

## Memory Management

Suzume allocates its memory in WebAssembly linear memory, outside the JavaScript heap; the figure under [Shared WASM runtime](#shared-wasm-runtime) shows which side the GC sees. In Node.js, V8 does not count that memory toward heap usage, so many undestroyed handles can grow memory use while the GC sees no pressure and the `FinalizationRegistry` cleanup is delayed. `destroy()` is the contract for releasing a handle; the `FinalizationRegistry` is only a backstop. Call it explicitly, especially in server-side code.

Every call on an instance is synchronous and runs to completion, so one instance can be shared freely within a JavaScript thread. A worker needs its own instance, since a WebAssembly module belongs to the thread that loaded it.

```typescript
// Good: Clean up when done
const suzume = await Suzume.create()
try {
  const result = suzume.analyze(text)
  // process result...
} finally {
  suzume.destroy()
}

// For long-running apps: reuse the instance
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
