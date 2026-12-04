import meta from './meta.json'

// Single source of truth for every WASM build fact shown on the site. All of
// these are pulled from `meta.json`, which `yarn update:wasm-meta` generates
// from the installed @libraz/suzume package, so nothing here needs hand-editing
// per release — bump the dependency, regenerate, and the numbers follow.

// Sizes: round bytes upward so the displayed integer is never smaller than the
// artifact. Derived from the byte counts so a single rounding rule governs
// every label.
export const WASM_SIZE_BYTES = meta.size
export const WASM_GZIP_BYTES = meta.gzipSize
export const WASM_SIZE_KB = Math.ceil(meta.size / 1024)
export const WASM_GZIP_KB = Math.ceil(meta.gzipSize / 1024)
export const WASM_SIZE = `${WASM_SIZE_KB}KiB`
export const WASM_GZIP_SIZE = `${WASM_GZIP_KB}KiB`

// Release provenance: the published package version, which is also its git tag.
export const SUZUME_VERSION = meta.version
export const WASM_RELEASE_TAG = `v${meta.version}`
