---
title: "Python Bindings: Tokenize Japanese in Python"
description: "Tokenize Japanese in Python with the suzume package from PyPI: constructor options, analysis results, Morpheme fields, tags, user dictionaries and errors."
---

# Python Bindings

The [`suzume`](https://pypi.org/project/suzume/) package is a ctypes binding to the native Suzume library. Its wheel contains the shared library and bundled dictionaries.

## Requirements and installation

Suzume requires Python 3.10 or later. PyPI publishes binary wheels for:

- Linux x86_64 (`manylinux2014` / `manylinux_2_17`)
- macOS arm64, macOS 11 or later

Windows, macOS x86_64, Linux arm64, and other platforms or architectures are not supported. There is no source distribution, so `pip install` succeeds only when a compatible wheel is available.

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

The wheel also installs a command named `suzume`. See [Python CLI](/docs/python-cli). This is separate from the developer-oriented native command, `suzume-cli`.

## Quick start

Use `Suzume` as a context manager so its native handle is released on exit:

```python
from suzume import Suzume

with Suzume() as analyzer:
    for morpheme in analyzer.analyze("東京都に住んでいます"):
        print(morpheme.surface, morpheme.pos, morpheme.base_form)
```

If a context manager is not practical, call `close()` when finished. `close()` is idempotent. Releasing the handle on garbage collection is best-effort (`weakref.finalize`); `with` or `close()` is the contract. Entering `with` on a closed instance does not raise; the first member call does.

Calls on the same `Suzume` instance are serialized and safe to make from multiple Python threads. To run native analyses in parallel, create a separate instance for each worker.

## Constructor options

All constructor arguments are keyword-only. Invalid options raise `ValueError`, not `SuzumeError`:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `mode` | `Mode \| str` | `Mode.NORMAL` | Segmentation mode: `normal`, `search`, or `split` |
| `preserve_vu` | `bool` | `True` | Keeps the ヴ series as written; `false` folds it to the バ row (`ヴァイオリン` → `バイオリン`) |
| `preserve_case` | `bool` | `True` | Preserve ASCII letter case |
| `preserve_symbols` | `bool` | `False` | Keep punctuation-like `SYMBOL` tokens; content symbols and emoji remain `OTHER` either way |
| `lemmatize` | `bool` | `True` | Replaces source base forms with corrected ones. When `False`, tokens keep their source base form; POS and conjugation annotations are computed either way ([details](/docs/analysis-modes#normalization-vs-lemma)) |
| `merge_compounds` | `bool` | `False` | Merge consecutive noun compounds |
| `skip_bundled_user_dictionary` | `bool` | `False` | Skip the bundled user dictionary |
| `skip_core_dictionary` | `bool` | `False` | Skip the bundled core dictionary |
| `skip_env_config` | `bool` | `False` | Ignore scorer configuration environment variables |
| `report_scorer_config` | `bool` | `False` | Add scorer configuration diagnostics to `dictionary_warnings` |
| `scorer_options` | `str \| dict \| None` | `None` | Scorer overrides as a JSON string or mapping; [keys](/docs/api#scorer-options) |

Boolean options accept only `True` or `False`; `Suzume(preserve_vu="false")` raises `ValueError: invalid preserve_vu: "false" (expected a boolean)`. `mode` accepts exactly `normal`, `search`, or `split` (a `Mode` member or its string value). An installed wheel always loads its bundled dictionaries from the package directory. There is no `data_directory` argument, and a wheel never consults `SUZUME_DATA_DIR` or `~/.suzume`. A source checkout that has no bundled `.dic` files falls back to the native library's search order. [Dictionary Layers](/docs/user-dictionary#dictionary-layers) compares where each binding reads its dictionaries from.

Content-bearing symbols such as currency, units, arrows, technical marks, and emoji remain `OTHER` by default. `preserve_symbols` controls punctuation-like `SYMBOL` tokens such as `。`.

```python
from suzume import Mode, Suzume

with Suzume(
    mode=Mode.NORMAL,
    merge_compounds=True,  # merges noun compounds without search mode
    skip_env_config=True,
    scorer_options={"unary": {"user_dict_bonus": -3.0}},
) as analyzer:
    morphemes = analyzer.analyze("東京スカイツリーの展望台")
```

`mode` is mutable. Changing it does not reload the dictionaries:

```python
with Suzume() as analyzer:
    analyzer.mode = "split"
    assert analyzer.mode is Mode.SPLIT
```

See [Analysis Modes](/docs/analysis-modes#modes) for the segmentation behavior of each mode.

## Analysis and normalized text

`analyze()` returns `tuple[Morpheme, ...]`. Each morpheme’s `start` and `end` are Unicode code-point offsets into the normalized text, which may differ from the input. See [Offsets](/docs/analysis-modes#offsets) for the concept.

Use `analyze_with_normalized_text()` when you need the exact string used for those offsets:

```python
with Suzume(preserve_case=False) as analyzer:
    result = analyzer.analyze_with_normalized_text("ABCを検索")
    print(result.normalized_text)
    print(result.morphemes)
```

The return value is an `AnalysisResult` dataclass (`frozen=True, slots=True, kw_only=True`) with `normalized_text: str` and `morphemes: tuple[Morpheme, ...]`. Result dataclasses are constructed with keyword arguments only and have no `__dict__`.

## Morpheme fields

`Morpheme` is a dataclass declared with `frozen=True, slots=True, kw_only=True`:

| Field | Type | Description |
|-------|------|-------------|
| `surface` | `str` | Surface form in the normalized text |
| `pos` | `str` | [Part of speech](/docs/glossary#pos) in English, such as `NOUN` |
| `base_form` | `str` | [Base form](/docs/glossary#lemma) |
| `pos_ja` | `str` | Part of speech in Japanese |
| `conj_type` | `str \| None` | [Conjugation type](/docs/glossary#conjugation-type), or `None` when none applies |
| `conj_form` | `str \| None` | [Conjugation form](/docs/glossary#conjugation-form), or `None` for a non-conjugating word |
| `extended_pos` | `str` | Stable [extended POS](/docs/glossary#extended-pos) code |
| `start` | `int` | Start Unicode code-point offset in normalized text |
| `end` | `int` | End Unicode code-point offset in normalized text |
| `is_user_dict` | `bool` | Whether the match came from a user dictionary |
| `is_formal_noun` | `bool` | Whether the word is a [formal noun](/docs/glossary#formal-noun) such as こと or もの |
| `is_low_info` | `bool` | Whether the word is marked as low information |
| `is_unknown` | `bool` | Whether the token is an unknown-word candidate |
| `is_from_dictionary` | `bool` | Whether the match came from any dictionary |
| `score` | `float` | Cost the analyzer assigned to the token; lower is more likely, and values are not comparable across inputs |

`conj_type` can be `None` even for a token that conjugates, such as the adjective `美しかっ`, which has `conj_form` `連用形`. Use `pos`, `extended_pos`, and `conj_form` to judge the form.

See [Part-of-Speech Labels](/docs/pos-labels) for the `pos` and `extended_pos` values.

## Tag generation

`generate_tags()` returns `tuple[Tag, ...]`. Each `Tag` has `tag` and `pos` fields.

```python
with Suzume() as analyzer:
    tags = analyzer.generate_tags(
        "東京都の天気予報を確認する",
        pos_filter=["NOUN", "VERB"],
        max_tags=10,
    )
```

`pos_filter` accepts one name as a `str`, or a `list`, `tuple`, `set`, or `frozenset` of names. The names are exactly `NOUN`, `VERB`, `ADJ`, `ADV`, `PARTICLE`, and `AUX`, and they are case-sensitive. `NOUN` also admits pronouns (`PRON`). The default is `None`; `None` or an empty container applies no filter and selects all filterable parts of speech: nouns (including pronouns), verbs, adjectives, adverbs, particles, and auxiliaries. Conjunctions, symbols, and other POS categories are excluded even then. Pronouns can still be removed by `exclude_low_info`.

Any other value raises `ValueError`: an integer (including `0`), a lowercase name, a generator, a `dict`, `bytes`, or a nested list. The message names the offending value and the accepted names:

```text
ValueError: invalid pos_filter: "adjective" (expected one of: NOUN, VERB, ADJ, ADV, PARTICLE, AUX)
```

Naming a part of speech in `pos_filter` admits it, so naming `PARTICLE` or `AUX` returns those tags without changing `exclude_particles` or `exclude_auxiliaries`:

```python
with Suzume() as analyzer:
    particles = analyzer.generate_tags(
        "本を読む",
        pos_filter="PARTICLE",
        min_length=1,
    )
```

The remaining options are:

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `exclude_basic` | `bool` | `False` | Exclude words whose base form contains only hiragana |
| `use_base_form` | `bool` | `True` | Use the base form instead of the surface form |
| `min_length` | `int` | `2` | Minimum tag length in characters (`0` to `4294967295`) |
| `max_tags` | `int` | `0` | Maximum result count (`0` means unlimited; `0` to `4294967295`) |
| `exclude_particles` | `bool` | `True` | Exclude particles |
| `exclude_auxiliaries` | `bool` | `True` | Exclude auxiliaries |
| `exclude_formal_nouns` | `bool` | `True` | Exclude formal nouns |
| `exclude_low_info` | `bool` | `True` | Exclude low-information words |
| `remove_duplicates` | `bool` | `True` | Remove duplicate tags |

`min_length` and `max_tags` accept integers and integral floats such as `2.0`. Fractions, `NaN`, booleans, negative values, and values above `4294967295` raise `ValueError`.

## User dictionaries

`load_user_dictionary()` loads tab-separated dictionary text. It accepts `str`, `bytes`, `bytearray`, or `memoryview`; bytes reach the library unchanged. It returns the number of installed entries after inflection forms have been expanded:

```python
from suzume import Suzume

dictionary = "食べ直す\tVERB\tGODAN_SA\n"

with Suzume() as analyzer:
    expanded_count = analyzer.load_user_dictionary(dictionary)
    print(expanded_count)
```

`load_user_dictionary()` and `load_binary_dictionary()` both return the installed entry count as an `int`, which is always at least 1. A source that installs nothing, or a layout that cannot be parsed (such as comma-separated rows), raises `SuzumeError`. A non-UTF-8 source raises `SuzumeError` with `ErrorCode.PARSE` and the message `Dictionary entry is not valid UTF-8 at line N`. Any other type raises `ValueError: invalid dictionary: 123 (expected a string or binary data)`. Use `load_binary_dictionary(bytes)` for a compiled `.dic` dictionary. `clear_user_dictionaries()` removes dictionaries loaded by the caller but retains the bundled user dictionary.

```python
from pathlib import Path
from suzume import Suzume

with Suzume() as analyzer:
    analyzer.load_binary_dictionary(Path("custom.dic").read_bytes())
    analyzer.clear_user_dictionaries()
```

`has_core_dictionary` reports whether the bundled core dictionary is loaded. `dictionary_warnings` returns a tuple of dictionary-loading, parsing, and scorer-configuration diagnostics, empty when there are none.

## Errors

Native failures raise `SuzumeError`, a `RuntimeError` subclass. Its `code` attribute is a stable `ErrorCode` value, so callers do not need to parse the message. Its `operation` attribute names the call that failed, as a value of the `Operation` literal alias (`"create"`, `"analyze"`, `"generate_tags"`, `"load_user_dictionary"`, `"load_binary_dictionary"`, `"clear_user_dictionaries"`, `"mode"`, `"dictionary_warnings"`, `"has_core_dictionary"`, and `"version"`). The message is the native library's own text. The constructor is `SuzumeError(message, code=ErrorCode.INTERNAL, *, operation=None)`:

```python
from suzume import ErrorCode, Suzume, SuzumeError

try:
    Suzume(scorer_options="{")
except SuzumeError as error:
    if error.code is ErrorCode.PARSE:
        print("invalid scorer configuration")
```

| `ErrorCode` | Value |
|-------------|------:|
| `SUCCESS` | `0` |
| `INVALID_UTF8` | `1` |
| `DICTIONARY_LOAD_FAILED` | `2` |
| `FILE_NOT_FOUND` | `3` |
| `PARSE` | `4` |
| `OUT_OF_MEMORY` | `5` |
| `INVALID_INPUT` | `6` |
| `INTERNAL` | `7` |
| `UNKNOWN` | `255` |

`UNKNOWN` is reserved for the binding: a native code outside `0` to `7` is reported as `UNKNOWN`.

| Situation | Raises |
|-----------|--------|
| Native failure | `SuzumeError` with the matching `ErrorCode` |
| Any use of a closed instance other than another `close()` | `SuzumeError` with `INVALID_INPUT` and the message `Suzume instance has been released`; the check runs before any option or argument is validated |
| Any invalid option or argument: `mode`, `pos_filter`, sizes, booleans, a wrong-type `text` (`invalid text: 123 (expected a string)`) or dictionary (`invalid dictionary: "x" (expected binary data)`), or an unpaired surrogate in text, dictionary data, or `scorer_options` (`invalid text: contains an unpaired surrogate`) | `ValueError` (not a `SuzumeError`) |

Validation runs in a fixed order: the closed-instance check, then `text`, then the options in the order of the native option struct. A `set` passed as `pos_filter` is checked in sorted order, so the same invalid set always reports the same offending name.

## API summary

| Member | Description |
|--------|-------------|
| `Suzume(*, ...)` | Create an analyzer |
| `analyze(text)` | Return `tuple[Morpheme, ...]` |
| `analyze_with_normalized_text(text)` | Return an `AnalysisResult` |
| `generate_tags(text, *, ...)` | Return filtered keyword tags as `tuple[Tag, ...]` |
| `mode` | Read or change the analysis mode |
| `load_user_dictionary(source)` | Load TSV text or bytes and return the expanded-entry count |
| `load_binary_dictionary(data)` | Load a compiled dictionary and return the entry count |
| `clear_user_dictionaries()` | Remove caller-loaded dictionaries |
| `dictionary_warnings` | Return dictionary and scorer diagnostics as a tuple |
| `has_core_dictionary` | Report whether the core dictionary is loaded |
| `close()` | Release the native handle |
| `suzume.version()` | Module-level function returning the native library version |
| `suzume.__version__` | Version of the installed Python package |

## See also

- [Python CLI](/docs/python-cli) for the `suzume` command installed by the wheel.
- [Native CLI Reference](/docs/cli) for the separate `suzume-cli` developer tool.
- [Getting Started](/docs/getting-started) for an introduction shared by all bindings.
