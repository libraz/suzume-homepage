---
title: "Token Modes, Character Offsets, and Normalization"
description: "Choose normal, search or split mode, merge compounds, map token offsets back to the original string in each binding, and control character normalization."
---

# Modes, Offsets, and Normalization

This page covers three settings that change what a token is and where it points: the segmentation mode, compound merging, and character normalization. It also explains how to map token offsets back to text in each binding.

## Choosing a Mode {#modes}

Every instance runs in one of three modes. The mode controls which [compound](/docs/glossary#compound) candidates Suzume considers and whether it merges consecutive nouns after selecting the best path. It uses the same dictionaries in all three modes.

<DiagramModes />

<ModeCompareDemo />

| Mode | What it does | Typical use |
|------|--------------|-------------|
| `normal` (default) | Applies the [join rules](/docs/glossary#join-rules) | Display, highlighting, general text processing |
| `search` | Applies the join rules and merges runs of consecutive nouns, except formal nouns | Search-index keys, tag extraction |
| `split` | Skips the join rules and the optional noun-merging step | Partial matching, recall-oriented indexing |

The join rules offer longer tokens as candidates before Suzume selects the best path. For example, `split` returns `Web` / `開発` and `飛び` / `込む`. The chosen path can also affect the [POS](/docs/glossary#pos) tags. In `normal` and `search`, `東京行き` is one `NOUN`. In `split`, Suzume returns `東京` (`NOUN`) and `行き` (`VERB`). All three modes return the honorific prefix and noun in `お水` as `お` / `水`.

Both the dictionary entry `取り扱い` and the unmatched kanji run `高層建築群` can form a single token in every mode. `高層ビル群` splits into `高層` / `ビル` / `群` in `normal` and `split` because the script changes from kanji to katakana and back. In `search`, the noun-merging step combines those three into `高層ビル群`.

`split` still runs merges that apply in every mode, such as joining `作業途中` and folding numeric expressions such as `3億5000万円` into one token. `東京都庁前` also stays one token in all three modes because the candidates leave the kanji run whole. To split it, [register its parts in a user dictionary](/docs/user-dictionary#splitting-a-compound).

Try the modes on your own text:

<TokenizerPlayground />

## Compound Merging {#merge-compounds}

`mergeCompounds` enables the same noun-merging step as `search` mode, with [formal nouns](/docs/glossary#formal-noun) excluded. It is off by default.

| Mode | `mergeCompounds: false` | `mergeCompounds: true` |
|------|-------------------------|------------------------|
| `normal` | `取り扱い` / `説明書` / `を` / `読む` | `取り扱い説明書` / `を` / `読む` |
| `search` | `取り扱い説明書` / `を` / `読む` | `取り扱い説明書` / `を` / `読む` |
| `split` | `取り扱い` / `説明書` / `を` / `読む` | `取り扱い` / `説明書` / `を` / `読む` (ignored) |

`normal` with `mergeCompounds` and plain `search` give the same result. In `split` mode the option has no effect.

## Setting the Mode {#setting-the-mode}

The mode is set at creation and can be changed later without reloading the dictionaries. `mergeCompounds` can only be set at creation.

| Binding | Mode at creation | Change later | Compound merging |
|---------|------------------|--------------|------------------|
| JavaScript | `Suzume.create({ mode })` | `suzume.mode = ...` | `mergeCompounds` |
| Python | `Suzume(mode=...)` | `analyzer.mode = ...` | `merge_compounds` |
| Go | `Options.Mode` | `SetMode()` | `Options.MergeCompounds` |
| C++ | `Options::mode` | `setMode()` | `Options::merge_compounds` |
| CLI | `--mode` | — | `--merge-compounds` |

::: code-group

```ts [JavaScript]
import { Suzume } from '@libraz/suzume'

const suzume = await Suzume.create({ mode: 'search' })
suzume.mode = 'split'

const merged = await Suzume.create({ mergeCompounds: true })
```

```python [Python]
from suzume import Mode, Suzume

with Suzume(mode=Mode.SEARCH) as analyzer:
    analyzer.mode = "split"

with Suzume(merge_compounds=True) as analyzer:
    print([m.surface for m in analyzer.analyze("取り扱い説明書を読む")])
```

```go [Go]
opts := suzume.DefaultOptions()
opts.Mode = suzume.ModeSearch

s, err := suzume.NewWithOptions(opts)
if err != nil {
	log.Fatal(err)
}
defer s.Close()

if err := s.SetMode(suzume.ModeSplit); err != nil {
	log.Fatal(err)
}
```

```cpp [C++]
suzume::Options options;
options.mode = suzume::Mode::Search;
auto tokenizer = suzume::Tokenizer::create(options);
if (!tokenizer) {
  std::fprintf(stderr, "%s\n", tokenizer.error().message.c_str());
  return 1;
}

if (auto split = tokenizer->setMode(suzume::Mode::Split); !split) {
  std::fprintf(stderr, "%s\n", split.error().message.c_str());
  return 1;
}
```

```bash [CLI]
# Python package CLI
suzume --mode search "API開発と高層ビル群"
suzume --merge-compounds "取り扱い説明書を読む"

# Native developer CLI
suzume-cli --mode split "API開発と高層ビル群"
```

:::

In Go, start from `DefaultOptions()`: the zero value of `Options` turns off lemma correction and case/ヴ preservation.

## Offsets {#offsets}

Every token carries `start` and `end`. In all bindings they count Unicode code points, and they index the normalized text, not the string you passed in. Each binding has a call that returns the normalized text together with the tokens.

| Binding | Call that returns the normalized text | Offset unit | How to slice |
|---------|---------------------------------------|-------------|--------------|
| JavaScript | `analyzeWithNormalizedText()` → `normalizedText` | `start`/`end`: code points; `startUtf16`/`endUtf16`: UTF-16 code units | `normalizedText.slice(startUtf16, endUtf16)` |
| Python | `analyze_with_normalized_text()` → `normalized_text` | Code points | `normalized_text[start:end]` |
| Go | `AnalyzeWithNormalizedText()` → `NormalizedText` | Code points | `[]rune(NormalizedText)[Start:End]` |
| C++ | `analyzeWithNormalizedText()` → `normalized_text` (UTF-8) | Code points | Convert to byte offsets first |
| C | `suzume_analyze_n()` → `normalized_text`, `normalized_text_size` | Code points | Convert to byte offsets first |
| CLI | `--format json` → `normalized_text` | Code points | — |

<DiagramOffsets />

Code points and UTF-16 units differ for characters outside the Basic Multilingual Plane, such as `𠮷`. Passing `start`/`end` to `String.prototype.slice()` cuts such a token short.

::: code-group

```ts [JavaScript]
const text = '𠮷野家で食べた'
const { normalizedText, morphemes } = suzume.analyzeWithNormalizedText(text)

for (const m of morphemes) {
  console.log(normalizedText.slice(m.startUtf16, m.endUtf16))
}

// Offsets also index `text` only if normalization kept every character.
const aligned = [...normalizedText].length === [...text].length
```

```python [Python]
text = "𠮷野家で食べた"
result = analyzer.analyze_with_normalized_text(text)

for m in result.morphemes:
    print(result.normalized_text[m.start:m.end])

# Offsets also index `text` only if normalization kept every character.
aligned = len(result.normalized_text) == len(text)
```

```go [Go]
text := "𠮷野家で食べた"
result, err := s.AnalyzeWithNormalizedText(text)
if err != nil {
	log.Fatal(err)
}
runes := []rune(result.NormalizedText)

for _, m := range result.Morphemes {
	fmt.Println(string(runes[m.Start:m.End]))
}

// Offsets also index text only if normalization kept every character.
aligned := len(runes) == utf8.RuneCountInString(text)
```

```cpp [C++]
// Byte position of code point `index` in UTF-8 text.
std::size_t byteOffset(std::string_view text, std::size_t index) {
  std::size_t pos = 0;
  while (pos < text.size() && index > 0) {
    ++pos;
    while (pos < text.size() &&
           (static_cast<unsigned char>(text[pos]) & 0xC0) == 0x80) {
      ++pos;
    }
    --index;
  }
  return pos;
}

const auto result = tokenizer->analyzeWithNormalizedText("𠮷野家で食べた");
if (!result) {
  std::fprintf(stderr, "%s\n", result.error().message.c_str());
  return 1;
}
for (const suzume::Morpheme& m : result->morphemes) {
  const std::size_t begin = byteOffset(result->normalized_text, m.start);
  const std::size_t end = byteOffset(result->normalized_text, m.end);
  std::printf("%s\n", result->normalized_text.substr(begin, end - begin).c_str());
}
```

:::

### Mapping Offsets Back to Your Input {#mapping-to-input}

Normalization either rewrites a character one-for-one or removes it; it never inserts characters. So if the normalized text has as many code points as your input, the offsets index your input as well. Width folding (`ＡＰＩ` → `API`, `ｶﾀｶﾅ` → `カタカナ`) keeps the count. The cases below shorten the text, and after them the offsets no longer line up with the input.

| Input | Normalized | Why |
|-------|------------|-----|
| `ｶﾞｲﾄﾞを読む` | `ガイドを読む` | A half-width voicing mark is merged into the preceding kana |
| `カ` + U+3099 | `ガ` | A combining voicing mark is merged into the preceding kana |
| `東京` + U+200B + `タワー` | `東京タワー` | Zero-width spaces are removed |
| `長いーー音` | `長いー音` | Repeated `ー` before a kanji collapses to one |
| `ヴァイオリン` with `preserveVu: false` | `バイオリン` | `ヴァ` becomes one character |

When the counts differ, slice the normalized text, or keep your own mapping from input positions to normalized positions.

## Normalization {#normalization}

Before tokenizing, Suzume rewrites the input into one canonical character form, so dictionary lookups and pattern rules see a single spelling for text that can be typed several ways. Token surfaces and offsets come from this normalized text.

| Step | Example | When |
|------|---------|------|
| Full-width ASCII (U+FF01–U+FF5E) to ASCII | `ＡＰＩ１２３` → `API123` | Always |
| Half-width katakana to full-width | `ｶﾀｶﾅ` → `カタカナ` | Always |
| Half-width and combining voicing marks merged into the kana | `ｶﾞｲﾄﾞ` → `ガイド` | Always |
| Zero-width space (U+200B) removed | `東京` + U+200B + `タワー` → `東京タワー` | Always |
| Repeated `ー` before a kanji collapsed | `長いーー音` → `長いー音` | Always |
| ASCII uppercase to lowercase | `ＧｉｔＨｕｂ` → `github` | Only with `preserveCase: false` |
| ヴ-series to the バ row | `ヴァイオリン` → `バイオリン` | Only with `preserveVu: false` |

<NormalizeDemo />

Hiragana and katakana are not folded into each other, and the ideographic space U+3000 is kept as is.

The two options mean the same thing in every binding:

| Binding | Lowercase ASCII | Fold ヴ |
|---------|-----------------|---------|
| JavaScript | `preserveCase: false` | `preserveVu: false` |
| Python | `preserve_case=False` | `preserve_vu=False` |
| Go | `PreserveCase: false` | `PreserveVu: false` |
| C++ | `preserve_case = false` | `preserve_vu = false` |
| CLI | `--no-preserve-case` | `--no-preserve-vu` |

`preserveSymbols` is not a normalization step. It decides whether punctuation-like `SYMBOL` tokens appear in the output; the normalized text keeps them either way.

### Normalization Is Not Lemmatization {#normalization-vs-lemma}

Both make text more uniform, but they act on different things.

| | Normalization | [Lemmatization](/docs/glossary#lemma) |
|---|---|---|
| Works on | Characters, before tokenizing | Tokens, after tokenizing |
| Changes the surface and offsets | Yes | No |
| Example | `ＧｉｔＨｕｂ` → `GitHub` | `食べ` → base form `食べる` |
| Result appears in | `surface`, normalized text | `baseForm` (`base_form`, `BaseForm`) |
| Controlled by | `preserveCase`, `preserveVu` | `lemmatize` (post-analysis base-form correction) |

`lemmatize` (default `true`) replaces each token's source base form with the corrected one. With `lemmatize` off, tokens keep the base form from their dictionary entry or candidate, and POS and conjugation annotations are computed either way. Most base forms are identical either way: `食べている` gives `食べる` for `食べ` in both cases. `蠢いている` differs: the token `蠢い` has the base form `蠢く` with `lemmatize` on and `蠢い` with it off.

See the [glossary](/docs/glossary#normalization) for a one-line definition and the [JavaScript API reference](/docs/api) for the full option list.
