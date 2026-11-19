---
title: "C / C++ Library: Embed a Japanese Tokenizer"
description: "Link Suzume's C++17 wrapper or C ABI into native code: install, CMake and pkg-config, analysis results, modes, tags, errors, ownership and ABI compatibility."
---

# C / C++ Library

Suzume ships a native static library, an optional shared library, and two public headers:

| Header | Language | API |
|--------|----------|-----|
| `suzume/suzume.hpp` | C++17 | Header-only RAII wrapper (`suzume::Tokenizer`) |
| `suzume/suzume_c.h` | C | C ABI (`suzume_*` functions) |

The C++ wrapper owns the C handle and copies results into `std::string` and `std::vector`. Failures are returned as `suzume::Expected<T>`, which holds either a value or a `suzume::Error` (`code`, `message`, and the failed `operation`). The wrapper throws no exceptions, and calling `value()` or `operator*` on an error calls `std::abort()`. Its own standard-library allocations can still throw `std::bad_alloc`.

## Requirements

- C++17 compiler (GCC 9+, Clang 10+, Apple Clang 12+, MSVC 2019+)
- CMake 3.15 or later

The core has no third-party runtime dependency such as ICU or Boost. Native programs still need a C++ runtime and a heap.

## Install

Build and install the libraries, headers, CMake package config, pkg-config file, CLI, and compiled dictionaries:

```bash
git clone https://github.com/libraz/suzume.git
cd suzume
make install                 # /usr/local; override with PREFIX=/opt/suzume
```

`make install` builds both `suzume::suzume` (static) and `suzume::suzume_shared` (shared). Without dictionary embedding, `core.dic` and `user.dic` are installed under `<prefix>/share/suzume`.

## C++ Usage

`analyzeWithNormalizedText()` returns the normalized text used for offsets together with the morphemes:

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

Output:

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

`Tokenizer::create(const Options& = {})` is the only way to build a `Tokenizer`; it returns `Expected<Tokenizer>`. Before constructing the handle it compares the library's ABI revision with the header's (see [ABI Compatibility](#abi-compatibility)) and fails with `ErrorCode::Internal` on a mismatch. `analyze()` returns `Expected<std::vector<Morpheme>>` and `analyzeWithNormalizedText()` returns `Expected<AnalysisResult>`. Both accept `std::string_view`, so a substring does not need a temporary NUL-terminated copy. `Tokenizer` is move-only and calls `suzume_destroy()` from its destructor.

A moved-from `Tokenizer` returns `Error{ErrorCode::InvalidInput, "Suzume instance has been released", ...}` from every member that returns `Expected`. Its `noexcept` getters are safe to call: `mode()` returns `Mode::Normal`, `hasCoreDictionary()` returns `false`, and `dictionaryWarnings()` returns an empty vector.

## C Usage

The explicit-range functions accept a pointer and byte count. They preserve an embedded U+0000 in the input:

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

Output:

```text
東京都	NOUN	東京都
に	PARTICLE	に
住ん	VERB	住む
で	PARTICLE	で
い	AUX	いる
ます	AUX	ます
```

The convenience functions `suzume_analyze()`, `suzume_generate_tags()`, and `suzume_generate_tags_with_options()` read NUL-terminated input. Their `_n` variants take an explicit byte range. `text` must not be NULL even when `size` is 0; pass `""` for empty input:

- `suzume_analyze_n(handle, text, size)`
- `suzume_generate_tags_n(handle, text, size)`
- `suzume_generate_tags_with_options_n(handle, text, size, options)`

A NULL `options` in either `_with_options` function selects the defaults that `suzume_init_tag_options()` writes.

Empty input is valid and returns a non-NULL result with `count == 0`. Invalid UTF-8 returns NULL and sets the last error.

## Analysis Results

`Tokenizer::analyzeWithNormalizedText()` returns `suzume::AnalysisResult`. The C counterpart is `suzume_result_t`:

| C++ | C | Description |
|-----|---|-------------|
| `normalized_text` | `normalized_text`, `normalized_text_size` | Normalized UTF-8 and its byte length |
| `morphemes` | `morphemes`, `count` | Morpheme array and element count |

`start` and `end` are offsets in code points (characters) into the normalized text, with `end` exclusive. They are not UTF-8 byte offsets.

| C++ `Morpheme` | C `suzume_morpheme_t` | Description |
|----------------|-------------------------|-------------|
| `surface` | `surface`, `surface_size` | Surface UTF-8 view and byte length |
| `base_form` | `base_form`, `base_form_size` | Dictionary/base form and byte length |
| `pos` / `pos_ja` | `pos` | English/Japanese labels in C++; stable `SUZUME_POS_*` code in C, labeled by `suzume_pos_label()` (English) and `suzume_pos_label_ja()` (Japanese) |
| `conj_type` | `conjugation_type` | `std::optional<std::string>` Japanese label in C++, `std::nullopt` when not applicable; stable numeric code in C |
| `conj_form` | `conjugation_form` | `std::optional<std::string>` Japanese label in C++, `std::nullopt` when not applicable; stable numeric code in C |
| `extended_pos` | `extended_pos` | Stable label in C++; stable numeric code in C |
| `start`, `end` | `start`, `end` | Character range in normalized text |
| `score` | `score` | Morpheme cost: lower is more likely, and scores are not comparable across inputs |
| Boolean fields | `flags` | Decoded in C++; bit field in C |

The C strings and arrays are borrowed from the containing result. Use the explicit sizes rather than `strlen()` for `normalized_text`, `surface`, and `base_form`; each may contain U+0000.

The `flags` bits are:

| Bit | C++ field / meaning |
|-----|---------------------|
| `SUZUME_MORPHEME_USER_DICT` | `is_user_dict` |
| `SUZUME_MORPHEME_FORMAL_NOUN` | `is_formal_noun` |
| `SUZUME_MORPHEME_LOW_INFO` | `is_low_info` |
| `SUZUME_MORPHEME_UNKNOWN` | `is_unknown` |
| `SUZUME_MORPHEME_FROM_DICTIONARY` | `is_from_dictionary` |
| `SUZUME_MORPHEME_CONJUGATABLE` | Conjugation fields are meaningful |

## Modes and Options

The modes are `Mode::Normal`, `Mode::Search`, and `Mode::Split` in C++, with matching `SUZUME_MODE_NORMAL`, `SUZUME_MODE_SEARCH`, and `SUZUME_MODE_SPLIT` codes in C.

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

`setMode()` returns `Expected<void>` and changes the mode without reloading dictionaries. `mode()` and `hasCoreDictionary()` are `noexcept` getters.

The C accessors are `suzume_set_mode()` and `suzume_mode()`, and the mode type is `suzume_mode_t`. Its values are frozen: `SUZUME_MODE_NORMAL` is 0, `SUZUME_MODE_SEARCH` is 1, `SUZUME_MODE_SPLIT` is 2, and `SUZUME_MODE_INVALID` is 255. `suzume_mode()` returns `SUZUME_MODE_INVALID` only for a NULL handle, which the C++ wrapper does not expose.

| C++ `Options` / C field | Default | Meaning |
|-------------------------|---------|---------|
| `preserve_vu` | `true` | Keeps the ヴ series as written; `false` folds it to the バ row (`ヴァイオリン` → `バイオリン`) |
| `preserve_case` | `true` | Preserve ASCII case |
| `preserve_symbols` | `false` | Keep punctuation-like `SYMBOL` tokens; content symbols and emoji remain `OTHER` either way |
| `mode` | Normal | Analysis mode |
| `lemmatize` | `true` | Replaces source base forms with corrected ones. When `false`, tokens keep their source base form; POS and conjugation annotations are computed either way ([details](/docs/analysis-modes#normalization-vs-lemma)) |
| `merge_compounds` | `false` | Merge consecutive noun compounds |
| `skip_bundled_user_dictionary` | `false` | Skip automatic bundled user-dictionary loading |
| `skip_core_dictionary` | `false` | Skip automatic core-dictionary loading |
| `skip_env_config` | `false` | Ignore native scorer environment variables |
| `report_scorer_config` | `false` | Add scorer configuration to dictionary warnings |
| `scorer_options` (C: `scorer_options_json`) | empty / NULL | JSON scorer overrides ([keys](/docs/api#scorer-options)). The C++ field is a `std::string`; text after an embedded NUL is ignored, because the C field is a NUL-terminated string |
| `data_directory` | empty / NULL | Exclusive dictionary directory; empty uses normal search paths. Not every binding offers it: the Python package fixes it to its bundled data directory and the WASM package has none; see [Dictionary Layers](/docs/user-dictionary#dictionary-layers) |

Content-bearing symbols such as currency, units, arrows, technical marks, and emoji remain `OTHER` with the default options. `preserve_symbols` controls punctuation-like `SYMBOL` tokens such as `。`.

In C, initialize the struct before changing fields:

```c
suzume_options_t options;
suzume_init_options(&options);
options.mode = SUZUME_MODE_SEARCH;
suzume_t handle = suzume_create_with_options(&options);
```

The initializer matters because several defaults are true: zero-initialization is valid but is not the default, and turns off `preserve_vu`, `preserve_case`, and `lemmatize`. String pointers in `suzume_options_t` are borrowed only for `suzume_create_with_options()`. Passing NULL to it selects all defaults, like `suzume_create()`.

## Tag Generation

`Tag` contains `tag` and its English `pos` label. C returns parallel `tags` and numeric `pos` arrays in `suzume_tags_t`.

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

Output:

```text
東京都	NOUN
の	PARTICLE
天気予報	NOUN
を	PARTICLE
確認	NOUN
```

`generateTags(text, options = {})` returns `Expected<std::vector<Tag>>`. `min_length = 1` is needed here because the default of 2 drops the one-character particles.

| `TagOptions` / C field | Default | Meaning |
|------------------------|---------|---------|
| `pos_filter` | empty / `0` | C++: `std::vector<TagPos>` (`Noun`, `Verb`, `Adj`, `Adv`, `Particle`, `Aux`); duplicates are ignored. C: `suzume_tag_pos_t` bitmask of `SUZUME_TAG_POS_*`. Empty or 0 includes every filterable POS (nouns including pronouns, verbs, adjectives, adverbs, particles, and auxiliaries) |
| `exclude_basic` | `false` | Exclude hiragana-only base forms |
| `use_base_form` | `true` | Generate from the base form instead of the surface |
| `min_length` | `2` | Minimum characters |
| `max_tags` | `0` | Maximum tags; 0 is unlimited |
| `exclude_particles` | `true` | Exclude particles unless `pos_filter` names them |
| `exclude_auxiliaries` | `true` | Exclude auxiliary verbs unless `pos_filter` names them |
| `exclude_formal_nouns` | `true` | Exclude formal nouns |
| `exclude_low_info` | `true` | Exclude low-information words |
| `remove_duplicates` | `true` | Remove duplicate tags |

The filter bits are `SUZUME_TAG_POS_NOUN`, `SUZUME_TAG_POS_VERB`, `SUZUME_TAG_POS_ADJECTIVE`, `SUZUME_TAG_POS_ADVERB`, `SUZUME_TAG_POS_PARTICLE`, and `SUZUME_TAG_POS_AUXILIARY`; the noun bit also includes pronouns. Other POS categories are always excluded. Pronouns can still be removed by `exclude_low_info`. In C, bit n of `pos_filter` selects `SUZUME_POS_*` code n+1. A non-zero `pos_filter` is a whitelist, and a bit outside the set above selects nothing, so a mask made only of such bits yields no tags.

Naming a POS admits it: `exclude_particles` and `exclude_auxiliaries` apply only to parts of speech that a non-zero `pos_filter` does not name. Because the option struct cannot tell a default from an explicit value, `pos_filter = {TagPos::Particle}` returns particles even with an explicit `exclude_particles = true`. `exclude_formal_nouns`, `exclude_low_info`, `exclude_basic`, and `min_length` still apply.

C callers must run `suzume_init_tag_options()` before overriding fields, then call `suzume_generate_tags_with_options()` or its `_n` variant. A NULL `options` is accepted and means the same defaults.

## Labels, Errors, and Dictionaries

The C ABI uses stable numeric codes. These helpers return static labels; do not free them. They never return NULL: an unknown or out-of-range code gives `"OTHER"` from `suzume_pos_label()`, `"その他"` from `suzume_pos_label_ja()`, `"UNKNOWN"` from `suzume_extended_pos_label()`, and `""` from the two conjugation helpers.

- `suzume_pos_label()`
- `suzume_pos_label_ja()`
- `suzume_extended_pos_label()`
- `suzume_conjugation_type_label()`
- `suzume_conjugation_form_label()`

Every other entry point reports failure as NULL, 0, or a false-like code. Read `suzume_last_error()` and `suzume_last_error_code()` immediately. The message is thread-local, borrowed, and invalidated when a later C API call clears or replaces it. A successful read-only query (`suzume_mode()`, `suzume_has_core_dictionary()`, or the dictionary-warning accessors) leaves the earlier diagnostic in place. Stable codes range from `SUZUME_ERROR_SUCCESS` (0) through invalid UTF-8, dictionary, file, parse, out-of-memory, invalid-input, and internal errors (7). The value 255 is reserved for bindings and is never returned by the library.

In C++ the same values are `suzume::ErrorCode` (`Success`, `InvalidUtf8`, `DictionaryLoadFailed`, `FileNotFound`, `Parse`, `OutOfMemory`, `InvalidInput`, `Internal`) plus `Unknown = 255`; `errorCodeFromNative(int)` maps any value outside 0 to 7 to `Unknown`. `Error::message` is the native text, or `<operation> failed` when the library supplied none. `Error::operation` is one of `create`, `analyze`, `generate_tags`, `load_user_dictionary`, `load_binary_dictionary`, `clear_user_dictionaries`, or `mode`.

User-dictionary APIs are additive:

| C++ | C | Purpose |
|-----|---|---------|
| `Expected<std::size_t> loadUserDictionary(std::string_view)` | `size_t suzume_load_user_dictionary(handle, data, size)` | Load UTF-8 TSV source and return the installed entry count |
| `Expected<std::size_t> loadBinaryDictionary(std::string_view bytes)` | `size_t suzume_load_binary_dictionary(handle, data, size)` | Load a compiled `.dic` from memory and return the installed entry count |
| `Expected<void> clearUserDictionaries()` | `int suzume_clear_user_dictionaries(handle)` | Remove caller-loaded dictionaries; keep the bundled user dictionary |
| `hasCoreDictionary()` | `suzume_has_core_dictionary()` | Test whether the core dictionary ([L2](/docs/user-dictionary#dictionary-layers)) is loaded |
| `dictionaryWarnings()` | `suzume_dictionary_warning_count()`, `suzume_dictionary_warning()` | Read loading, parsing, and scorer diagnostics; `dictionaryWarnings()` returns a `std::vector<std::string>` of copies |

Current TSV rows use `surface<TAB>POS[<TAB>conj_type][<TAB>base_form]`:

```cpp
const auto loaded =
    tokenizer->loadUserDictionary("東京スカイツリー\tNOUN\n");
if (!loaded) {
  std::fprintf(stderr, "%s\n", loaded.error().message.c_str());
  return 1;
}
std::printf("%zu\n", *loaded);  // 1
```

In C++ a failed load is the returned `Error`; an empty source fails with `InvalidInput` and a source with no loadable entries with `Parse`. In C both loaders return the installed count, and 0 means failure with `suzume_last_error()` and `suzume_last_error_code()` set, so read them immediately. A failed load preserves the dictionaries already attached to the handle. `suzume_dictionary_warning()` returns a thread-local copy owned by Suzume, valid until the next warning lookup on that thread or until the handle is destroyed, whichever comes first; copy it to keep it.

The linked library version is available as `suzume::version()` in C++ and `suzume_version()` in C. Both return the library's semantic-version string.

## Ownership and Allocation Failure

Every non-NULL `suzume_result_t*` must be freed exactly once with `suzume_result_free()`. Its arrays and strings become invalid together. The same rule applies to `suzume_tags_t*` and `suzume_tags_free()`. Destroy each handle with `suzume_destroy()`. All three free/destroy functions accept NULL.

No C++ exception crosses the C ABI. In a native build with exceptions enabled, allocation failure becomes the documented failure return plus `SUZUME_ERROR_OUT_OF_MEMORY`. Builds made with `-fno-exceptions`, including the WASM package, cannot recover from allocation failure and terminate instead. The C++ wrapper copies successful C results into owning standard-library containers, whose allocations may throw `std::bad_alloc`.

## ABI Compatibility

The current C ABI revision is 2:

```c
if (suzume_abi_version() != SUZUME_ABI_VERSION) {
  /* Recompile or deploy a matching header and library before continuing. */
  return 1;
}
```

`Tokenizer::create()` performs this check for C++ users. C callers run it before using any struct returned by the library whenever headers and the linked or dynamically loaded library are obtained separately. A mismatch means sizes or field offsets may differ. Recompile the consumer against the deployed library's header, or deploy the matching library. Removing or changing a symbol also fails at link/load time.

The `suzume_sizeof_*()` and `suzume_offsetof_*()` functions are layout oracles for binding generators and ABI tests. They report the library's struct layout; they do not replace the ABI-version comparison.

The installed CMake package and pkg-config metadata normally keep headers and the library under one prefix:

```cmake
find_package(suzume CONFIG REQUIRED)

target_link_libraries(myapp PRIVATE suzume::suzume)          # static
# target_link_libraries(myapp PRIVATE suzume::suzume_shared) # shared, if built
```

A C executable linked to the static archive needs the C++ linker driver:

```cmake
set_target_properties(myapp PROPERTIES LINKER_LANGUAGE CXX)
```

For pkg-config:

```bash
cc -c myapp.c $(pkg-config --cflags suzume) -o myapp.o
c++ myapp.o $(pkg-config --libs suzume) -o myapp
```

Runnable C and C++ programs and a standalone `find_package` consumer are in [`examples/`](https://github.com/libraz/suzume/tree/main/examples).

## Embedded Dictionaries

Configure with `-DSUZUME_EMBED_DICT=ON`, or use the convenience target:

```bash
make embedded
```

This bakes `core.dic` and `user.dic` into the static library and disables dictionary-file discovery. Scorer configuration can still read `SUZUME_SCORER_CONFIG`; set `Options::skip_env_config = true` (or the C option field with the same name) when the process must not consult environment-based files. The library supports hosted embedded or RTOS targets with a C++ runtime and heap, not a freestanding bare-metal target.

## Symbol Visibility

`suzume_c.h` decorates every entry point with `SUZUME_EXPORT`. The macros that select its expansion are:

| Macro | Defined by | Effect |
|-------|------------|--------|
| `SUZUME_EXPORTS` | The build, while compiling the shared library | Export symbols (`dllexport` on Windows, default visibility elsewhere) |
| `SUZUME_STATIC` | The `suzume::suzume` CMake target, to its consumers | No decoration |
| neither | Consumers of the shared library | Import (`dllimport` on Windows) |

Linking through the installed CMake targets or pkg-config sets these correctly. Define `SUZUME_STATIC` yourself only when you link the static archive on Windows without the CMake target. Without it the header declares the functions `dllimport` and the link fails. Never define `SUZUME_EXPORTS` in a consumer.

## Thread Safety

A handle contains mutable analyzer state. Do not run analysis or tag generation concurrently on one handle. Use one `Tokenizer` or `suzume_t` per thread, or serialize access. Distinct handles can be used concurrently.

## See Also

- [Part-of-Speech Labels](/docs/pos-labels) for POS and extended POS values.
- [Native Build & CLI](/docs/native-build) for source-build options.
- [Getting Started](/docs/getting-started) for the other bindings.
