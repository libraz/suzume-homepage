---
title: "Go Bindings: Tokenize Japanese in Go"
description: "Tokenize Japanese in Go with github.com/libraz/go-suzume, a cgo binding with embedded dictionaries: setup, analysis modes, offsets, tags, user dictionaries."
---

# Go Bindings

The [`github.com/libraz/go-suzume`](https://github.com/libraz/go-suzume) module provides Go bindings for Suzume. Use it when you want the same Japanese tokenizer from Go services and command-line tools without going through the JavaScript/WASM package.

The bindings are a thin cgo layer over the native C++ core. The core and user dictionaries are embedded with `go:embed`, so a built binary needs no external dictionary files.

## Requirements

- Go 1.26 or later
- CGO enabled, with a C++17 compiler (GCC 9+, Clang 10+, Apple Clang 12+)
- CMake 3.15 or later (for the one-time static-library build)

Unlike the Python wheel, the module does not ship a precompiled binary: the Suzume static library is built once from source on your machine.

## Installation

The static library and the dictionaries are both produced from the C++ sources, and neither is published inside the Go module, so `go get` on its own is not enough.

<DiagramGoBuild />

Clone the repository and build the pinned Suzume source and its dictionaries:

```bash
git clone https://github.com/libraz/go-suzume.git
cd go-suzume
make lib    # Fetches the pinned Suzume source, builds libsuzume.a and both dictionaries
make test   # Optional: run the tests
```

Then point your module at the checkout:

```bash
go mod edit -replace github.com/libraz/go-suzume=/path/to/go-suzume
go get github.com/libraz/go-suzume
```

The build writes into the checkout, so keep it in a directory you can write to. The Go module cache is read-only and cannot host the build. On a shared machine, cap the build parallelism with `make JOBS=4 lib`.

The cgo flags are fixed in the package, so no `pkg-config` setup or `CGO_CFLAGS`/`CGO_LDFLAGS` are needed.

On a fresh checkout, `make lib` prepares the pinned Suzume source before building. It keeps using a local source selected with `make sync-local`. Run `make sync` to restore the pinned source. To build against changes in a local Suzume checkout, synchronize its tracked source files and dictionary inputs with:

```bash
./sync-upstream.sh --local /path/to/suzume
make lib
```

Synchronization replaces the cached core and dictionaries, so the next build uses the selected source. `make sync-local` uses the sibling `../suzume` checkout. The script also accepts another checkout path. Locally modified tracked files are copied; ignored files and generated dictionary binaries are not.

| Command | Source |
|---------|--------|
| `make sync` | Fetches the pinned upstream source (`./sync-upstream.sh`) |
| `make sync-local` | Copies tracked source and dictionary inputs from `../suzume` (`./sync-upstream.sh --local`) |

## Troubleshooting

At startup, the package compares the C ABI revision in its header with the revision in `libsuzume.a`. A mismatch panics with a message such as `suzume: C ABI mismatch: headers describe revision 2, libsuzume.a provides revision 1; run 'make lib' to rebuild`. If the library lacks a symbol required by the package, linking fails first. Run `make lib` in the binding checkout to rebuild the library.

After the core or `libsuzume.a` changes, rebuild the consuming application with `go build -a`. Go's build cache does not track changes to the static archive as a cgo input.

## Quick start

The package name is `suzume`. Create an analyzer with `New()`, defer `Close()` so the native handle is released, and iterate over the analyzed tokens:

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

Output:

```text
東京都	NOUN	東京都
に	PARTICLE	に
住ん	VERB	住む
で	PARTICLE	で
い	AUX	いる
ます	AUX	ます
```

`Analyze()` returns the `[]Morpheme` slice and an `error`; every method that can fail returns one (see [Errors](#errors)). `Close()` is safe to call multiple times, and a finalizer frees the handle as a fallback, but deferring `Close()` explicitly is the intended pattern.

An instance holds native mutable state and is not safe for concurrent calls. Use one instance per goroutine, or serialize access; separate instances may run concurrently, and creating one is inexpensive.

::: tip Embedded dictionaries
At package init, the embedded dictionaries are written to a content-addressed directory under the user cache directory, and each instance passes that directory to the core as its data directory. The package does not set `SUZUME_DATA_DIR`. If `SUZUME_DATA_DIR` is set when the package initializes, the package skips staging the embedded files. An instance created while the variable is set searches that directory before the core's native fallback paths and reports it in `DictionaryWarnings()`. If the variable is then unset, the package has no staged directory to pass to the core, so the core searches its native fallback paths.
:::

## Analysis modes

`NewWithOptions()` takes an `Options` value that controls segmentation, [lemma](/docs/glossary#lemma) correction, compound merging, and normalization. Start from `DefaultOptions()`, because the zero value of `Options` does not match the library defaults (see [Zero values](#zero-values)):

```go
opts := suzume.DefaultOptions()
opts.Mode = suzume.ModeSearch // Search-oriented segmentation; merges noun compounds

s, err := suzume.NewWithOptions(opts)
if err != nil {
	log.Fatal(err)
}
defer s.Close()
```

The available modes are `ModeNormal` (default), `ModeSearch`, and `ModeSplit`. See [Analysis Modes](/docs/analysis-modes) for what each mode does to segmentation.

`Options` has these fields and defaults:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `PreserveVu` | `bool` | `true` | Keeps the ヴ series as written; `false` folds it to the バ row (`ヴァイオリン` → `バイオリン`) |
| `PreserveCase` | `bool` | `true` | Preserve ASCII letter case |
| `PreserveSymbols` | `bool` | `false` | Keep punctuation-like `SYMBOL` tokens; content-bearing symbols and emoji remain `OTHER` either way |
| `Mode` | `AnalysisMode` | `ModeNormal` | Select `ModeNormal`, `ModeSearch`, or `ModeSplit` |
| `Lemmatize` | `bool` | `true` | Replaces source base forms with corrected ones. When `false`, tokens keep their source base form; POS and conjugation annotations are computed either way ([details](/docs/analysis-modes#normalization-vs-lemma)) |
| `MergeCompounds` | `bool` | `false` | Merge consecutive noun compounds |
| `SkipBundledUserDictionary` | `bool` | `false` | Skip automatic loading of the bundled user dictionary only; dictionaries you load with `LoadUserDictionary()` are unaffected |
| `SkipCoreDictionary` | `bool` | `false` | Skip automatic loading of the bundled core dictionary |
| `ReportScorerConfig` | `bool` | `false` | Add scorer configuration diagnostics to `DictionaryWarnings()` |
| `SkipEnvConfig` | `bool` | `false` | Ignore scorer configuration environment variables |
| `ScorerOptions` | `string` | empty | JSON text with scorer overrides, applied after environment configuration; [keys](/docs/api#scorer-options) |
| `DataDirectory` | `string` | empty | Load dictionaries only from this directory instead of the embedded ones |

`ScorerOptions` must contain valid JSON. An invalid value makes `NewWithOptions()` return a `*suzume.Error` with `ErrorCodeParse`. `SkipEnvConfig` disables environment configuration but does not disable `ScorerOptions`.

The core searches for each dictionary using the paths below. When the core uses its native search paths, it checks `SUZUME_DATA_DIR` first if set. It can find the two dictionaries in different directories. The other bindings are compared in [Dictionary Layers](/docs/user-dictionary#dictionary-layers).

| `DataDirectory` | `SUZUME_DATA_DIR` | Dictionary search paths |
|-----------------|-------------------|----------------------------|
| non-empty | any | Regular files named `core.dic` and `user.dic` in `DataDirectory` only |
| empty | set when the instance is created | `SUZUME_DATA_DIR` first, then the core's native fallback paths; the environment path is reported in `DictionaryWarnings()` |
| empty | unset, and unset at package init | The embedded copies, staged in the user cache directory at package init and passed as the only search directory |
| empty | unset, but set at package init | The core's native fallback search paths; no embedded copy was staged |

`Mode()` reports the current mode. `SetMode()` changes it without reloading dictionaries and returns a `*suzume.Error` with `ErrorCodeInvalidInput` for a mode outside the three above. After `Close()`, `Mode()` returns `ModeInvalid`.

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

### Zero values {#zero-values}

The option structs copy every field, so a struct literal with unset fields turns the library defaults off:

| Struct | Zero value effect | Start from |
|--------|-------------------|------------|
| `Options` | `PreserveVu`, `PreserveCase`, and `Lemmatize` are `false`: ASCII is lowercased, ヴ is folded, and base forms are not corrected | `DefaultOptions()` |
| `TagOptions` | Disables every exclusion filter, and `UseBaseForm` is `false` | `DefaultTagOptions()` |

For example, `NewWithOptions(suzume.Options{})` lowercases ASCII and folds ヴ:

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

`New()` and `NewWithOptions(suzume.DefaultOptions())` keep `GitHub` and `ヴァイオリン` as written.

`Options.Mode` is checked before the native call: a value other than the three mode constants makes `NewWithOptions()` fail with `ErrorCodeInvalidInput`, `Op` `create`, and the message `invalid mode: 99 (expected one of: normal, search, split)`.

## Normalized text and offsets

`AnalyzeWithNormalizedText()` returns an `AnalysisResult` with `NormalizedText` and `Morphemes`; each `Start` and `End` is an offset into `NormalizedText`. The offsets count Unicode code points and `End` is exclusive, so convert the normalized string to `[]rune` before slicing.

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

See [Analysis Modes](/docs/analysis-modes#offsets) for when the offsets also index your original input.

## Morpheme fields

`Analyze()` returns a slice of `Morpheme` structs. For the [part-of-speech](/docs/glossary#pos) terms used below, see the [Glossary](/docs/glossary).

| Field | Type | Description |
|-------|------|-------------|
| `Surface` | `string` | Token text from the normalized analysis; it can differ from the input after normalization |
| `POS` | `string` | Part of speech in English (UPPERCASE, e.g. `NOUN`) |
| `BaseForm` | `string` | [Base form](/docs/glossary#lemma) (dictionary form) |
| `POSJa` | `string` | Part of speech in Japanese (e.g. 名詞) |
| `ConjType` | `string` | [Conjugation type](/docs/glossary#conjugation-type); empty unless `IsConjugatable` is true, and may be empty even then |
| `ConjForm` | `string` | [Conjugation form](/docs/glossary#conjugation-form); empty unless `IsConjugatable` is true |
| `ExtendedPOS` | `string` | Stable [extended POS](/docs/glossary#extended-pos) code (e.g. `VERB_連用`) |
| `Start` | `int` | Start offset in Unicode code points into the normalized text |
| `End` | `int` | End offset in Unicode code points into the normalized text, exclusive |
| `IsUserDict` | `bool` | True when matched from a user dictionary |
| `IsFormalNoun` | `bool` | True for [formal nouns](/docs/glossary#formal-noun) such as こと and もの |
| `IsLowInfo` | `bool` | True when marked [low information](/docs/glossary#low-info) for tag generation |
| `IsUnknown` | `bool` | True when generated as an [unknown-word](/docs/glossary#unknown-word) candidate |
| `IsFromDictionary` | `bool` | True when matched from any dictionary |
| `IsConjugatable` | `bool` | True when the conjugation fields carry meaning |
| `Score` | `float32` | Cost the analyzer assigned to the token; lower is more likely, and values are not comparable across inputs |

`IsConjugatable` includes auxiliaries as well as verbs and adjectives. A conjugatable morpheme can still have an empty `ConjType` when no conjugation type applies.

See [Part-of-Speech Labels](/docs/pos-labels) for the full list of `POS` and `ExtendedPOS` values.

## Tag generation

`GenerateTags()` extracts keyword tags from text. By default it keeps content words (nouns, verbs, adjectives, adverbs) and filters out particles, auxiliaries, formal nouns, and low-information words:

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

Each result is a `Tag` struct with two fields: `Tag` (the keyword text) and `POS` (its part of speech).

`GenerateTagsWithOptions()` takes a `TagOptions` struct. Start from `DefaultTagOptions()`, because the zero value of `TagOptions` disables every exclusion filter, which differs from the library defaults. The `POSFilter` field is a `TagPOS` bitmask built from the `POSNoun` (1), `POSVerb` (2), `POSAdjective` (4), `POSAdverb` (8), `POSParticle` (16), and `POSAuxiliary` (32) constants. `POSNoun` also admits pronouns, `0` includes every filterable category, and other POS categories are always excluded. A POS you name is admitted even when its exclusion flag is set, so `POSParticle` keeps particles although `ExcludeParticles` defaults to `true`. Pronouns can still be removed by `ExcludeLowInfo`:

```go
opts := suzume.DefaultTagOptions()
opts.POSFilter = suzume.POSNoun | suzume.POSVerb // Nouns and verbs only
opts.MaxTags = 10                                // Keep the first 10 tags in encounter order

tags, err := s.GenerateTagsWithOptions("美味しいラーメンを食べた", opts)
```

This returns `[{ラーメン NOUN} {食べる VERB}]`. With `opts.POSFilter = suzume.POSParticle` and `opts.MinLength = 1`, `東京の天気を確認する` returns `[{の PARTICLE} {を PARTICLE}]`.

The remaining `TagOptions` fields and their library defaults are:

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `POSFilter` | `TagPOS` | `0` | POS bitmask to include; `0` selects all filterable categories, a named POS is admitted despite its exclusion flag, and `POSNoun` includes pronouns |
| `ExcludeBasic` | `bool` | `false` | Exclude words whose base form is hiragana-only |
| `UseBaseForm` | `bool` | `true` | Use the base form (dictionary form) instead of the surface form |
| `MinLength` | `int` | `2` | Minimum tag length in characters, from 0 to 4294967295 |
| `MaxTags` | `int` | `0` | Maximum number of tags (`0` = unlimited), from 0 to 4294967295 |
| `ExcludeParticles` | `bool` | `true` | Exclude particles unless `POSFilter` names `POSParticle` |
| `ExcludeAuxiliaries` | `bool` | `true` | Exclude auxiliaries unless `POSFilter` names `POSAuxiliary` |
| `ExcludeFormalNouns` | `bool` | `true` | Exclude formal nouns such as こと and もの |
| `ExcludeLowInfo` | `bool` | `true` | Exclude low-information words |
| `RemoveDuplicates` | `bool` | `true` | Remove duplicate tags |

The options are validated before the native call, and each failure is an `ErrorCodeInvalidInput` error whose `Op` is `generate_tags`. Out-of-range values are rejected, never clamped:

```text
invalid pos_filter: 64 (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)
invalid min_length: -1 (expected an integer from 0 to 4294967295)
invalid max_tags: -1 (expected an integer from 0 to 4294967295)
```

The `pos_filter` check covers the whole mask: one unknown bit fails the call.

## User dictionaries

Add custom words to the [user dictionary](/docs/glossary#user-dictionary) at runtime with `LoadUserDictionary()`. Rows are tab-separated: `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]`. Each installed entry, including forms expanded from a conjugation marker, can contain at most 255 UTF-8 bytes in its surface and base form. Surfaces cannot contain NUL. Other layouts, such as a cost column, comma-delimited rows, or the removed legacy TSV format, are rejected with an `ErrorCodeParse` error. The method returns the number of installed entries, after conjugated forms are expanded. When some rows are refused but others load, it returns the installed count and adds warnings to `DictionaryWarnings()`. If a non-empty source has no loadable entries, it returns `ErrorCodeParse` with `Dictionary source contains no loadable entries`.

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

Pre-compiled binary `.dic` dictionaries can be loaded from memory with `LoadBinaryDictionary()`, which also returns the installed entry count:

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

Both loaders return a non-nil `error` when loading fails, and the instance keeps the dictionaries it already had. Empty data is rejected: `LoadUserDictionary()` fails with `ErrorCodeInvalidInput` and `LoadBinaryDictionary()` with `ErrorCodeDictionaryLoadFailed`, both with the message `Empty dictionary data`. Loads accumulate until `ClearUserDictionaries()`.

`DictionaryWarnings()` returns warnings from automatic loading at instance creation and later source/binary dictionary loads, or `nil` when there are none; a default `New()` has none. A partially accepted source dictionary can therefore return no error while still adding a warning:

```go
for _, w := range s.DictionaryWarnings() {
	fmt.Println("warning:", w)
}
```

`ClearUserDictionaries()` removes dictionaries loaded by the caller and keeps the bundled user dictionary. `HasCoreDictionary()` reports whether the bundled core dictionary is loaded; it returns `false` after `Close()`, when `SkipCoreDictionary` is set, or when the dictionary was not found. Missing core data is reported through `DictionaryWarnings()` and does not prevent the analyzer from running.

## Errors

Every failure the package reports is a `*suzume.Error`. Use `errors.As` to inspect it instead of parsing the message. It has three fields:

| Field | Meaning |
|-------|---------|
| `Code` | One of the stable `ErrorCode` values below |
| `Op` | The failed operation: `create`, `analyze`, `generate_tags`, `load_user_dictionary`, `load_binary_dictionary`, `clear_user_dictionaries`, or `mode` (used by `SetMode()`) |
| `Message` | The native diagnostic, unchanged and without a prefix; exactly `<op> failed` (for example `load_user_dictionary failed`) when the library supplies no text |

`Error()` returns `Message`.

| Constant | Raised when |
|----------|-------------|
| `ErrorCodeSuccess` | Never returned in an error; value 0 |
| `ErrorCodeInvalidUTF8` | Input is not valid UTF-8 |
| `ErrorCodeDictionaryLoadFailed` | A dictionary could not be loaded |
| `ErrorCodeFileNotFound` | A required file is missing |
| `ErrorCodeParse` | Source or JSON input could not be parsed, such as an invalid `ScorerOptions` or a legacy dictionary row |
| `ErrorCodeOutOfMemory` | The native allocation failed |
| `ErrorCodeInvalidInput` | An argument is invalid, such as an unknown mode or an out-of-range tag option |
| `ErrorCodeInternal` | An unexpected internal failure |
| `ErrorCodeUnknown` | The library reported a code this binding does not know; the library itself never returns it (value 255) |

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

### Use after Close

After `Close()`, every error-returning method returns a `*suzume.Error` with `ErrorCodeInvalidInput`, the `Op` of that call, and the message `Suzume instance has been released`. `errors.Is(err, suzume.ErrClosed)` is true for any of them. The released check runs before option validation. The getters degrade quietly: `Mode()` returns `ModeInvalid`, `HasCoreDictionary()` returns `false`, and `DictionaryWarnings()` returns `nil`.

```go
s.Close()
_, err := s.Analyze("東京")
fmt.Println(errors.Is(err, suzume.ErrClosed)) // true
```

## API summary

Package-level functions:

| Function | Description |
|----------|-------------|
| `New() (*Suzume, error)` | Create an analyzer with default options |
| `NewWithOptions(opts Options) (*Suzume, error)` | Create with mode, normalization, lemmatization, compound merging, and dictionary options |
| `DefaultOptions() Options` | Library-default `Options` starting point |
| `DefaultTagOptions() TagOptions` | Library-default `TagOptions` starting point |
| `Version() string` | Native Suzume library version string |

Methods on `*Suzume`:

| Method | Description |
|--------|-------------|
| `Analyze(text string) ([]Morpheme, error)` | Analyze text (see [Morpheme fields](#morpheme-fields)) |
| `AnalyzeWithNormalizedText(text string) (AnalysisResult, error)` | Analyze text and return normalized text with code-point offsets |
| `GenerateTags(text string) ([]Tag, error)` | Extract keyword `Tag`s with the default filters |
| `GenerateTagsWithOptions(text string, opts TagOptions) ([]Tag, error)` | Extract keyword `Tag`s with custom filters and limits |
| `Mode() AnalysisMode` | Return the current mode; `ModeInvalid` after `Close()` |
| `SetMode(mode AnalysisMode) error` | Change mode without reloading dictionaries |
| `LoadUserDictionary(data []byte) (int, error)` | Load a tab-separated user dictionary and return the installed entry count |
| `LoadBinaryDictionary(data []byte) (int, error)` | Load a binary `.dic` dictionary and return the installed entry count |
| `ClearUserDictionaries() error` | Remove caller-loaded dictionaries and keep the bundled user dictionary |
| `HasCoreDictionary() bool` | Report whether the core dictionary is loaded |
| `DictionaryWarnings() []string` | Warnings from creation-time and runtime dictionary loading |
| `Close()` | Release the native handle (safe to call multiple times) |

## See also

- [Part-of-Speech Labels](/docs/pos-labels) for the POS and `ExtendedPOS` value tables.
- [Getting Started](/docs/getting-started) for an introduction to Suzume across all bindings.
- [go-suzume on GitHub](https://github.com/libraz/go-suzume) and the [pkg.go.dev reference](https://pkg.go.dev/github.com/libraz/go-suzume).
