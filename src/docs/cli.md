---
title: "suzume-cli: Native Developer CLI Reference"
description: "Reference for suzume-cli, the native developer command: analyze text in several output formats, compile and validate dictionaries, run tests and benchmarks."
---

# Native Developer CLI Reference

`suzume-cli` is the native developer command for Suzume. It provides analysis as well as dictionary compilation, validation, tests, and benchmarks.

Installing the Python wheel provides a separate, analysis-focused command named `suzume`. See [Python CLI](/docs/python-cli) for that command.

This page covers how to *use* the command. To build the binary from source, see the [Native Build](/docs/native-build) guide.

## CLI Overview

`suzume-cli` has three subcommands — `analyze`, `dict`, and `test` — plus the `version` and `help` utility commands. `suzume-cli --version` prints a single line, `suzume-cli <version>`. `suzume-cli --help` prints:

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

Tokenize Japanese text. This is the default command — you can omit `analyze`.

```bash
# Basic usage
suzume-cli "東京スカイツリーに行きました"

# Explicit command
suzume-cli analyze "東京スカイツリーに行きました"

# Read from stdin
echo "東京スカイツリーに行きました" | suzume-cli
```

When positional arguments are supplied, the CLI joins them with single spaces. With no arguments, non-interactive standard input is read as one document. Before analysis it removes one leading UTF-8 BOM and one trailing LF (or the CRLF pair), while preserving interior line breaks. With no operand and an interactive terminal on standard input, the command prints `suzume-cli: error: no input text provided` and exits `2`. An explicit empty string (`""`) and empty or newline-only standard input are valid: nothing is printed and the exit status is `0`.

### Output Formats

The `-f, --format` flag selects the output shape. The default is `tsv`. TAB formats escape backslash, TAB, CR, and LF in fields as `\\`, `\t`, `\r`, and `\n`.

| Format | Description |
|--------|-------------|
| `tags` | Content-word `tag` TAB `POS` pairs (see [Tag Extraction](#tag-extraction)) |
| `json` | Structured JSON with analysis and debugging fields |
| `tsv` | Default. `surface` TAB `POS` TAB `base_form` TAB `start` TAB `end` |
| `chasen` | ChaSen-like format (Japanese POS names + conjugation info; the conjugation type and form columns hold a value only when the token has one, which only `VERB`, `ADJ` and `AUX` tokens can (`美しい` has a form but no type), and are `*` otherwise) |

```bash
# Default (tsv): surface TAB pos TAB base_form TAB start TAB end
# (columns are tab-separated; padded with spaces here for readability)
suzume-cli "食べている"
# 食べ    VERB        食べる    0    2
# て      PARTICLE    て        2    3
# いる    AUX         いる      3    5

# JSON
suzume-cli -f json "食べている"

# Tags only
suzume-cli -f tags "東京スカイツリーに行きました"
# 東京            NOUN
# スカイツリー    NOUN
# 行く            VERB

# TSV, spelled out (surface, pos, base_form, start, end)
suzume-cli -f tsv "食べている"

# ChaSen-like format (Japanese POS, conjugation info)
suzume-cli -f chasen "食べている"
```

JSON output is an object with the top-level fields `input`, `normalized_text`, and `morphemes`. Each morpheme contains `surface`, `pos`, `base_form`, `pos_ja`, `conj_type`, `conj_form`, `extended_pos`, `start`, `end`, `is_user_dict`, `is_formal_noun`, `is_low_info`, `is_unknown`, `is_from_dictionary`, and `score`, in that order; `conj_type` and `conj_form` are `null` when absent. `start` and `end` are Unicode code-point offsets into `normalized_text`.

### Analysis Modes

```bash
# Normal mode (default)
suzume-cli -m normal "API開発と高層ビル群"
# API開発 / と / 高層 / ビル / 群

# Search mode (keeps noun compounds)
suzume-cli -m search "API開発と高層ビル群"
# API開発 / と / 高層ビル群

# Split mode (fine-grained segmentation)
suzume-cli -m split "API開発と高層ビル群"
# API / 開発 / と / 高層 / ビル / 群
```

### Options

| Option | Description |
|--------|-------------|
| `-f, --format FMT` | Output format: `tsv` (default), `json`, `chasen`, `tags` |
| `-m, --mode MODE` | Analysis mode: `normal`, `search`, `split` |
| `-d, --dictionary PATH` | Load user dictionary (can specify multiple) |
| `--no-lemmatize` | Keep source base forms instead of correcting them after analysis; POS and conjugation annotations are unchanged ([details](/docs/analysis-modes#normalization-vs-lemma)) |
| `--merge-compounds` | Merge consecutive noun compounds (off by default) |
| `--no-preserve-vu` | Fold the ヴ series to the バ row (`ヴァイオリン` → `バイオリン`); the default keeps it |
| `--no-preserve-case` | Convert ASCII to lowercase (default: preserve) |
| `--preserve-symbols` | Keep punctuation-like `SYMBOL` tokens (default: remove); content symbols and emoji remain `OTHER` either way |
| `--skip-bundled-user-dictionary` | Skip the bundled `user.dic`; dictionaries passed with `-d` still load |
| `--skip-core-dictionary` | Skip the auto-loaded `core.dic` |
| `--skip-env-config` | Ignore scorer configuration environment variables |
| `--compare` | Compare with/without user dictionary (diagnostics go to stderr; output format is unchanged) |
| `--debug` | Show lattice candidates and scores (written to stderr; output format is unchanged) |
| `-V, --verbose` | Verbose output |
| `-VV, --very-verbose` | Very verbose (includes lattice dump) |

The global `-v, --version` and `-h, --help` flags are also available. An unsupported `--format` or `--mode` value is a usage error (exit `2`), for example `suzume-cli: error: invalid mode: fast (expected one of: normal, search, split)`. Long options that take a value also accept the `--option=value` form, for example `--mode=search` or `--tag-min-length=1`.

An option that takes a value never consumes a following argument that starts with `-` and is longer than one character. It stops with `suzume-cli: error: missing value for <option as typed>` and exit `2`, for example `missing value for --tag-max-tags` for `--tag-max-tags -1`. A bare `-` is a value. To pass a value that starts with `-`, write it with the long option as `--option=value`.

### Environment Variables

| Variable | Effect |
|----------|--------|
| `SUZUME_DATA_DIR` | Data root. `analyze` looks for `core.dic` and `user.dic` here first, then in `~/.suzume`, the install data directory (`<prefix>/share/suzume`), `/usr/local/share/suzume`, `/usr/share/suzume`, and `./data`, and loads each file from the first directory that has it (on Windows, `%USERPROFILE%\.suzume` and `%ProgramData%\suzume` replace the home and system paths). `dict lookup` reads `core/*.tsv` and `user/*.tsv` under this root instead of `./data`. [Dictionary Layers](/docs/user-dictionary#dictionary-layers) compares the other bindings |
| `SUZUME_DEBUG` | Debug log level written to stderr: `1` basic, `2` detailed, `3` trace. `--debug` sets level `1`. Effective only in builds with `ENABLE_DEBUG_LOG` (on by default for native builds) |
| `SUZUME_SCORER_CONFIG` | Path to a JSON file of scorer-option overrides |
| `SUZUME_SCORER_{SECTION}_{KEY}` | Overrides one scorer option. `SECTION` is `JOIN`, `SPLIT`, `UNARY`, `BIGRAM`, `VERB`, or `INFL`; `KEY` is the option field name; the [keys](/docs/api#scorer-options) are shared with the other bindings |

<DiagramScorerConfig />

Unknown sections or keys in the JSON file are rejected rather than ignored.

### Tag Extraction

With `-f tags`, Suzume extracts content-word tags and drops low-information tokens by default. The following flags tune what the tag set keeps. Every `--tag-*` flag is valid only together with `-f tags`; with any other format, `analyze` prints `suzume-cli: error: --tag-* options require -f tags` and exits `2`.

| Option | Default | Description |
|--------|---------|-------------|
| `--tag-no-exclude-particles` | off | Keep particles in the tag set |
| `--tag-no-exclude-auxiliaries` | off | Keep auxiliary verbs in the tag set |
| `--tag-no-exclude-formal-nouns` | off | Keep formal nouns (こと, もの, etc.) |
| `--tag-no-exclude-low-info` | off | Keep low-information tokens |
| `--tag-no-remove-duplicates` | off | Keep duplicate tags instead of deduplicating |
| `--tag-no-use-base-form` | off | Use surface forms instead of base forms |
| `--tag-pos-filter NAME` | all | Keep one POS (`NOUN`, `VERB`, `ADJ`, `ADV`, `PARTICLE`, or `AUX`); repeat to keep more. Naming `PARTICLE` or `AUX` keeps those tokens without a further flag |
| `--tag-exclude-basic` | off | Exclude tags whose base form contains only hiragana |
| `--tag-min-length N` | `2` | Minimum tag length in characters (`0` to `4294967295`) |
| `--tag-max-tags N` | `0` | Maximum number of tags (`0` = unlimited; `0` to `4294967295`) |

An unknown name gives `suzume-cli: error: invalid --tag-pos-filter value: noun (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)` and exit `2`. A length or count above `4294967295` is also a usage error, for example `suzume-cli: error: invalid --tag-min-length value: 4294967296`, with exit `2`.

```bash
# Keep particles and auxiliaries, allow single-character tags
suzume-cli -f tags --tag-no-exclude-particles --tag-no-exclude-auxiliaries --tag-min-length 1 "本を読む"
# 本    NOUN
# を    PARTICLE
# 読む  VERB

# Keep only particles and auxiliaries
suzume-cli -f tags --tag-pos-filter PARTICLE --tag-pos-filter AUX --tag-min-length 1 "本を読む"
# を    PARTICLE

# Keep the first 5 tags and use surface forms
suzume-cli -f tags --tag-no-use-base-form --tag-max-tags 5 "東京スカイツリーに行きました"
# 東京            NOUN
# スカイツリー    NOUN
# 行き            VERB
```

### User dictionaries

`-d, --dictionary PATH` loads a source (`.tsv`) or binary (`.dic`) dictionary and may be repeated. Warnings from each load are printed to stderr right after that load, for example `warning: Skipped 6 duplicate expanded dictionary entries`. With `-V`, a successful load also prints `info: loaded dictionary: PATH`. A file that cannot be loaded stops the command with exit status `1`:

```text
suzume-cli: error: failed to load dictionary: /nonexistent.dic: Failed to open binary dictionary file: /nonexistent.dic
```

### Examples

```bash
# With user dictionary
suzume-cli -d user.dic "ChatGPTを使う"

# Compare with/without user dictionary
suzume-cli --compare -d user.dic "ChatGPTを使う"

# Skip the bundled user dictionary or the core dictionary
suzume-cli --skip-bundled-user-dictionary "ChatGPTを使う"
suzume-cli --skip-core-dictionary "ChatGPTを使う"

# Merge noun compounds
suzume-cli --merge-compounds "東京都新宿区"

# Analyze without base-form correction
suzume-cli --no-lemmatize "蠢いている"
# 蠢い    VERB    蠢い    0    2   (first token; with correction the base form is 蠢く)

# Normalize ヴ
suzume-cli --no-preserve-vu "ヴァイオリン"
# バイオリン    NOUN    バイオリン    0    5
```

## dict

Dictionary management: create, edit, compile, and validate dictionaries.

### Subcommands

```bash
# Create new dictionary file
suzume-cli dict new user.tsv

# Compile TSV to binary (.dic)
suzume-cli dict compile user.tsv           # → user.dic; refuses to overwrite
suzume-cli dict compile user.tsv user.dic  # explicitly replace user.dic
suzume-cli dict compile user.tsv out.dic   # custom output
suzume-cli dict compile a.tsv b.tsv out.dic   # merge several inputs into one file
suzume-cli dict compile --filter-trivial user.tsv   # omit 3+ character pure-kanji/katakana entries

# Decompile binary to TSV (refuses to overwrite without --force)
suzume-cli dict decompile user.dic         # → user.dump.tsv

# Validate dictionary (prints "OK: N entries, no errors")
suzume-cli dict validate user.tsv

# Show dictionary info
suzume-cli dict info user.tsv

# Look up a word in the built-in entries, core/user TSV sources, and optional paths
suzume-cli dict lookup すぎる

# Search entries by pattern
suzume-cli dict search user.tsv "パターン"

# List entries (non-interactive)
suzume-cli dict list user.tsv --pos=NOUN --pattern="東京*" --limit=20
```

`--filter-trivial` shrinks the compiled file: the tokenizer already rebuilds a run of three or more kanji, or of three or more katakana, from character type alone, so such rows are dropped and `dict compile` reports `filtered N trivial entries (kept M)`. The risk is that a dropped row no longer sets its POS, base form or boundary. With rows `東京`, `都庁`, `前` and `都庁前`, `東京都庁前` analyzes as `東京` / `都庁前` from the full `.dic` but as `東京` / `都庁` / `前` from the filtered one. Rows with two characters, mixed scripts or hiragana are kept. Leave the flag off for a dictionary whose rows exist to override the analysis.

`dict list` also accepts the space form, for example `--pos NOUN --limit 20`. A value that starts with `-` must be written as `--pattern=-x`; `--pattern -x` stops with `missing value for --pattern`.

Usage errors in `dict` exit `2`: an unknown subcommand (`suzume-cli: error: unknown dict subcommand: bogus`, followed by the `dict` help), a missing operand (`suzume-cli: error: usage: suzume-cli dict validate <file.tsv>`), an unknown option, and a bad value (`suzume-cli: error: invalid --pos value: BAD`, `invalid --limit value: abc`). I/O failures, parse errors, and refusals to overwrite an existing output exit `1`.

`dict new` writes a commented header, including `# Format: surface<TAB>pos<TAB>conj_type<TAB>base_form`, that you can replace with your own entries.

`dict validate` and `dict compile` stop at the first row that uses a layout the loader does not accept, and exit `1`. The error names the line:

```text
suzume-cli: error: parse error: Removed legacy TSV layout at line 1: column 4 is a numeric cost; rows are surface, POS[, conj_type][, base_form]
suzume-cli: error: parse error: Removed cost column at line 1: column 3 is numeric; rows are surface, POS[, conj_type][, base_form]
suzume-cli: error: parse error: Removed legacy CSV layout at line 1; use tab-separated rows
suzume-cli: error: parse error: Invalid quoting at line 1: unterminated quoted field
```

`dict compile` prints the same text after `compile error: Failed to parse <file>: `.

After parsing, both commands check the entries produced by conjugation expansion. A surface or base form over 255 UTF-8 bytes, or a surface containing a NUL byte, produces a diagnostic such as `Invalid entry at line 1: Dictionary base form exceeds 255 bytes: …`. Both commands exit with status 1. `dict validate` prints an issue count, and `dict compile` exits before writing a binary dictionary.

`dict lookup` searches the built-in entries ([L1](/docs/user-dictionary#dictionary-layers)), every `*.tsv` under `core/` and `user/` beneath `SUZUME_DATA_DIR` (or the default `data` root), and any additional TSV or `.dic` paths supplied after the word.

### Interactive Mode

Launch an interactive REPL for dictionary editing:

```bash
suzume-cli dict -i user.tsv
```

`suzume-cli dict --interactive user.tsv` is the long form of `-i`.

Interactive commands:

| Command | Description |
|---------|-------------|
| `add <surface> <pos> [conj_type]` | Add entry; verbs and adjectives require a conjugation type |
| `remove <surface> [pos]` | Remove entry |
| `update <surface> <pos> [conj_type]` | Update an existing entry |
| `list [--pos=POS] [--pattern=PATTERN] [--limit=N]` | List entries |
| `search <pattern>` | Search entries |
| `find <surface>` | Look up in all layers |
| `layer [N]` | Show or set the working layer (2 = `core.dic`, 3 = `user.dic`) |
| `import <file.tsv> [--skip-duplicates]` | Import entries from a TSV file |
| `analyze <text>` | Analyze text with current dictionary |
| `validate` | Report validation issues and stay in the session |
| `compile <output.dic>` | Compile to binary |
| `save` | Save changes |
| `stats` | Show statistics |
| `quit` | Exit |

### Dictionary Layers

The `layer` and `find` commands refer to the four layers, L1 to L4, and `layer` accepts 2 (`core.dic`) and 3 (`user.dic`). See [Dictionary Layers](/docs/user-dictionary#dictionary-layers) for what each layer holds and how they combine.

### TSV Format

Dictionary source files use TSV format:

```tsv
東京	NOUN
食べる	VERB	ICHIDAN
読み直し	NOUN	読み直す
```

Rows use `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]`. The conjugation type is optional; provide it when the loader should expand inflected forms. A third field that is not a recognized conjugation type is treated as the base form. Numeric cost columns and comma-delimited rows are rejected with the errors shown under [Subcommands](#subcommands). See [User Dictionaries](/docs/user-dictionary) for the complete format.

**POS values:** the runtime labels `NOUN`, `VERB`, `ADJ`, `ADV`, `PARTICLE`, `AUX`, `CONJ`, `DET`, `PRON`, `PREFIX`, `SUFFIX`, `INTJ`, `SYMBOL`, `OTHER`; the long aliases `ADJECTIVE`, `ADVERB`, `AUXILIARY`, `CONJUNCTION`, `DETERMINER`, `ADNOMINAL`, `PRONOUN`, `INTERJECTION`, `SYM`; `PROPN` and `PROPER_NOUN` for proper nouns; `PHRASE`, stored as `OTHER`; and the Japanese names such as `名詞` and `動詞`. Values are case-sensitive. See [Part-of-speech Values](/docs/user-dictionary#part-of-speech-values) for the full table.

**Conjugation types:** `ICHIDAN`, `GODAN_KA`, `GODAN_GA`, `GODAN_SA`, `GODAN_TA`, `GODAN_NA`, `GODAN_BA`, `GODAN_MA`, `GODAN_RA`, `GODAN_WA`, `SURU`, `KURU`, `I_ADJ`, `NA_ADJ` for verbs and adjectives, plus the markers `INTJ` (interjection) and `FAMILY` / `GIVEN` (family and given names). Each value also has a PascalCase spelling (`Ichidan`, `GodanKa`, …, `Suru`, `Kuru`, `IAdjective`, `NaAdjective`, `Interjection`, `ProperFamily`, `ProperGiven`), and the markers also accept `INTERJECTION`, `PROPER_FAMILY`, and `PROPER_GIVEN`. `NONE` means no conjugation type. Values are case-sensitive; see [Conjugation Types](/docs/user-dictionary#conjugation-types).

### Binary Format

`dict compile` writes the `.dic` binary format, currently version 4. Suzume rejects other format versions, so keep the TSV source and recompile it with the current CLI. The file has a 16-byte `SZMD` header, a front-coded surface table, a grammar palette, an adaptive entry array, and an optional deduplicated base-form table. Repeated surfaces can retain distinct grammatical entries. Binary loads are additive and keep the existing dictionaries on failure; see [Binary Dictionaries](/docs/user-dictionary#binary-dictionaries) for loading from code.

## test

Run verification tests and benchmarks. Analysis, normalization, dictionary, and `--tag-*` options match `analyze`; `test` consumes the tag options without `-f tags`, because it compares tag sets.

```bash
# Test single input
suzume-cli test "テスト文" --expect "テスト"

# Run tests from file
suzume-cli test --file tests.tsv

# Run with user dictionary
suzume-cli test --file tests.tsv -d user.dic

# Reproducible benchmark (median of five samples after one warmup pass)
suzume-cli test benchmark --iterations=1000 --samples=5 --warmup=1
```

A single `--expect` test compares the comma-separated expected tags with the generated tag set. On success it prints nothing and exits `0`. On failure it prints `FAIL:` followed by the expected, actual, missing, and extra tags, and exits `1`. File mode runs every line and ends with a `Results:` summary line, exiting `1` if any test failed.

The benchmark reports median initialization, first-analysis, and steady-state timing, steady throughput and per-text latency, and peak RSS. Use `--file corpus.txt` to replace the built-in corpus:

```bash
suzume-cli test benchmark --file corpus.txt
```

Usage errors in `test` exit `2`: a missing `--expect` (`suzume-cli: error: no expected tags provided (use --expect)`), an unknown option, and a bad value (`suzume-cli: error: invalid --iterations value: abc`; `--samples` and `--warmup` are reported the same way). `--iterations`, `--samples`, and `--warmup` accept both `--samples 5` and `--samples=5`. A value that starts with `-` must use the `=` form, as in `--expect=-a`. A test file that cannot be opened exits `1`.

Here `-f` is the output format, not a file option; `test --file` and `test benchmark --file` are the only file flags.

### Test File Format

TSV with input and expected tags:

```tsv
東京スカイツリーに行きました	東京,スカイツリー,行く
美しい花が咲いている	美しい,咲く
```

## See also

- [Native Build](/docs/native-build) — how to build the `suzume-cli` binary and dictionaries from source
- [API Reference](/docs/api) — the JavaScript / WASM API surface that these flags mirror
