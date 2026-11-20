---
title: "Speed and Accuracy: Japanese Tokenizer Benchmarks"
description: "Reproducible WASM speed measurements under Node and word-boundary agreement on Suzume's own test data, with what each figure covers and what it leaves out."
---

# Speed and Accuracy

This page reports a reproducible Node/WASM speed run and a boundary-agreement measurement on Suzume's own test data. Each figure states what it covers so you can compare it with your own workload. The commands run from the root of a checkout of [github.com/libraz/suzume](https://github.com/libraz/suzume).

## WASM speed under Node

The script measures the public JavaScript API, including result decoding. It first creates shared-runtime handles, so the creation row is measured after the WASM module cache is warm; it does not measure a cold download or module startup.

| | Median |
|---|---|
| Create an instance in a loaded/shared WASM runtime | 2.263 ms |
| First analysis after creation | 0.439 ms |
| Steady-state analysis, per text | 0.29 ms |
| Steady-state throughput | about 3,440 texts/sec, 13,751 tokens/sec |

```bash
make build
make wasm
(cd bindings/wasm && yarn install --immutable && yarn build:js)
node scripts/measure_wasm_metrics.mjs --instances=3 --iterations=500 --samples=5 --warmup=1
```

This run was measured on November 8, 2026, using Suzume 0.9.15 (commit `5f9a8b50`) on an Apple M5 Max (arm64) with Node v24.22.1 and the script's three built-in short texts. Pass `--corpus=/path/to/corpus.txt` to measure another input set. These are Node measurements; they do not predict browser or phone timings.

The playground on [Getting Started](/docs/getting-started) and [How It Works](/docs/how-it-works) runs its own browser measurement on your device and prints the result below the output. The native CLI has a separate benchmark command:

```bash
suzume-cli test benchmark --iterations=500 --samples=5 --warmup=1
```

These checks use separate implementations and measurement conditions; compare results within the environment you are testing. The WASM binary is <WasmSize /> gzipped, loaded once and cached thereafter. This size includes the embedded dictionaries but excludes the JavaScript loader and API files.

## Boundary agreement on a fixture subset

The script scores cases under `tests/data/tokenization` whose expected surfaces reassemble to the raw single-line input. It invokes the native CLI with its default dictionary loading. The full `universal_tokenization_test` suite sets `skip_bundled_user_dictionary=true`, so the bundled `user.dic` is not loaded, while this script skips cases whose input would be normalized or contains a newline. Treat the result as a regression measure on the same test data used to fix the tokenizer, for this script's subset only, not as full-suite health.

Suzume is not measured by agreement with MeCab, since the two do not aim to produce interchangeable output — see [Differences from MeCab](/docs/mecab-comparison).

| | Score |
|---|---|
| Boundary F1 | 0.9998 |
| Boundary precision / recall | 0.9996 / 1.0000 |
| Token F1 | 0.9997 |
| Token precision / recall | 0.9995 / 0.9998 |
| Sentences segmented exactly | 0.9993 (7,102 / 7,107) |

Scored on November 20, 2026, using Suzume 0.10.0 (commit `68f18ada`), over 7,107 cases and 26,042 tokens.

```bash
make dict
python3 scripts/measure_segmentation_accuracy.py --per-category
```

::: warning Scope of this score
These cases are Suzume's own test suite, and the tokenizer is fixed until it passes them. The score does not estimate how Suzume handles text it has never seen, and the script's case filtering and dictionary configuration differ from the full native fixture suite.

Do not use it to compare Suzume against another tokenizer or as an expected accuracy for your own corpus. Run your own text through the [live demo](/) or the CLI instead.
:::

Boundary scores count agreement on interior boundaries between adjacent tokens; document edges are excluded. Token scores require both edges for each token, and sentence exactness requires the complete segmentation to match. Use the `--per-category` output to inspect the current fixture breakdown.

## What is not measured here

| Not measured | Why |
|---|---|
| Speed in Python, Go and native C/C++ | Only the Node/WASM path was timed on this page. For native, run `suzume-cli test benchmark` (above) on your machine |
| Comparative accuracy | Putting Suzume's F1 next to another tokenizer's fairly needs an annotation standard both tools target, and Suzume deliberately does not target MeCab's. See [Differences from MeCab](/docs/mecab-comparison) |
| Accuracy on unseen text | The reported cases are the same test data used to fix the tokenizer; an estimate on unseen text needs text that was never used to fix a bug |
| Memory under adversarial input | Allocation counts require an instrumented build; the released artifact does not report them |
