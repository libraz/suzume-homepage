import wasmUrl from '@libraz/suzume/wasm?url'

// The bundler emits the package's suzume.wasm as a hashed asset; every demo
// passes this URL as `wasmPath` so all instances share one compiled module.
export const SUZUME_WASM_URL = wasmUrl
