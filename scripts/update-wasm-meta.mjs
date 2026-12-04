// Regenerates src/wasm/meta.json from the installed @libraz/suzume package, so
// every size and version label on the site describes the published artifact.
// Run after changing the dependency version; the documented-samples test fails
// while meta.json and node_modules disagree.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const { version } = require('@libraz/suzume/package.json')
const bytes = readFileSync(require.resolve('@libraz/suzume/wasm'))

// Node's zlib rather than the system gzip, whose output differs by platform;
// libraz.net measures the same artifact the same way so both sites agree.
const meta = {
  version,
  size: bytes.length,
  gzipSize: gzipSync(bytes).length,
  md5: createHash('md5').update(bytes).digest('hex'),
}

const out = new URL('../src/wasm/meta.json', import.meta.url)
writeFileSync(out, `${JSON.stringify(meta, null, 2)}\n`)
console.log(`meta.json: ${version}, ${meta.size} B (${meta.gzipSize} B gzipped)`)
