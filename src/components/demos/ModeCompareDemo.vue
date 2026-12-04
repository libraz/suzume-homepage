<script setup lang="ts">
import { type AnalysisMode, type Morpheme, Suzume, SuzumeError } from '@libraz/suzume'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from '@/composables/useI18n'
import { modeSampleText } from '@/data/demoSamples'
import { SUZUME_WASM_URL } from '@/wasm/runtime'
import TokenChip from '../tokens/TokenChip.vue'

const { isJa } = useI18n()

const modes: AnalysisMode[] = ['normal', 'search', 'split']

type Row = {
  mode: AnalysisMode
  tokens: Morpheme[]
  differs: boolean[]
  added: number
  removed: number
}

const input = ref(modeSampleText)
const mergeCompounds = ref(false)
const rows = ref<Row[]>([])
const loading = ref(true)
const error = ref('')

let suzume: Suzume | null = null
let debounce: ReturnType<typeof setTimeout> | undefined
// Guards against an older re-creation finishing after a newer one.
let generation = 0

const span = (m: Morpheme) => `${m.start}:${m.end}`
const boundaries = (tokens: readonly Morpheme[]) => new Set(tokens.map((m) => m.end))

// One instance serves all three rows: the mode switches without a reload.
function analyze() {
  const instance = suzume
  if (!instance) return
  const text = input.value.trim()
  if (!text) {
    rows.value = []
    error.value = ''
    return
  }
  try {
    const results = modes.map((mode) => {
      instance.mode = mode
      return [...instance.analyze(text)]
    })
    const base = results[0]
    const baseSpans = new Set(base.map(span))
    const baseEnds = boundaries(base)
    rows.value = modes.map((mode, i) => {
      const ends = boundaries(results[i])
      return {
        mode,
        tokens: results[i],
        differs: results[i].map((m) => !baseSpans.has(span(m))),
        added: [...ends].filter((e) => !baseEnds.has(e)).length,
        removed: [...baseEnds].filter((e) => !ends.has(e)).length,
      }
    })
    error.value = ''
  } catch (e) {
    error.value =
      e instanceof SuzumeError ? e.message : isJa() ? '解析に失敗しました。' : 'Analysis failed.'
  }
}

watch(input, () => {
  clearTimeout(debounce)
  debounce = setTimeout(analyze, 120)
})

// mergeCompounds is fixed at creation, so toggling it builds a new instance.
watch(mergeCompounds, async (value) => {
  if (!suzume) return
  const current = ++generation
  try {
    const next = await Suzume.create({
      wasmPath: SUZUME_WASM_URL,
      mergeCompounds: value,
    })
    if (current !== generation) {
      next.destroy()
      return
    }
    suzume?.destroy()
    suzume = next
    analyze()
  } catch (e) {
    error.value =
      e instanceof SuzumeError
        ? e.message
        : isJa()
          ? 'Suzume WASM の読み込みに失敗しました。'
          : 'Failed to load Suzume WASM.'
  }
})

onMounted(async () => {
  try {
    suzume = await Suzume.create({
      wasmPath: SUZUME_WASM_URL,
      mergeCompounds: mergeCompounds.value,
    })
    loading.value = false
    analyze()
  } catch {
    loading.value = false
    error.value = isJa() ? 'Suzume WASM の読み込みに失敗しました。' : 'Failed to load Suzume WASM.'
  }
})

onUnmounted(() => {
  clearTimeout(debounce)
  generation += 1
  suzume?.destroy()
  suzume = null
})

const label = computed(() => ({
  input: isJa() ? '入力' : 'Input',
  merge: isJa() ? '連続する名詞を結合（mergeCompounds）' : 'Merge noun compounds (mergeCompounds)',
  loading: isJa() ? 'WASM を読み込み中...' : 'Loading WASM...',
  results: isJa() ? '3 つのモードの結果' : 'Result in each mode',
  base: isJa() ? '基準' : 'baseline',
  same: isJa() ? 'normal と同じ境界' : 'same boundaries as normal',
  diff: (added: number, removed: number) =>
    isJa()
      ? `normal との差: 境界 +${added} / −${removed}`
      : `vs normal: ${added} ${added === 1 ? 'boundary' : 'boundaries'} added, ${removed} removed`,
  legend: isJa()
    ? '破線の枠は、normal には無い区切りのトークンです。'
    : 'A dashed outline marks a token whose span is not a token in normal.',
}))
</script>

<template>
  <section class="mode-compare sz-panel sz-demo">
    <label class="input-field">
      <span class="sz-label">{{ label.input }}</span>
      <textarea v-model="input" class="sz-input" rows="2" spellcheck="false" />
    </label>

    <div class="options-row">
      <label class="sz-check">
        <input v-model="mergeCompounds" type="checkbox" />
        <span>{{ label.merge }}</span>
      </label>
    </div>

    <div class="results" role="group" :aria-label="label.results" aria-live="polite">
      <div v-if="loading" class="sz-status">{{ label.loading }}</div>
      <div v-else-if="error" class="sz-status" data-kind="error" role="alert">{{ error }}</div>

      <template v-else>
        <div v-for="row in rows" :key="row.mode" class="mode-row">
          <div class="mode-name">{{ row.mode }}</div>
          <div class="sz-tokens">
            <TokenChip
              v-for="(m, i) in row.tokens"
              :key="`${row.mode}-${m.start}-${i}`"
              :morpheme="m"
              :show-origin="false"
              :class="{ differs: row.differs[i] }"
            />
          </div>
          <div class="mode-note">
            <template v-if="row.mode === 'normal'">{{ label.base }}</template>
            <template v-else-if="row.added === 0 && row.removed === 0">{{ label.same }}</template>
            <template v-else>{{ label.diff(row.added, row.removed) }}</template>
          </div>
        </div>
        <p v-if="rows.length" class="legend">{{ label.legend }}</p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.mode-compare {
  margin: 1.5rem 0 2rem;
}

.input-field {
  display: block;
}

.options-row {
  margin-top: 0.85rem;
}

.results {
  min-height: 14rem;
  margin-top: 1.25rem;
}

.mode-row + .mode-row {
  margin-top: 1rem;
}

.mode-name {
  margin-bottom: 0.4rem;
  color: var(--vp-c-text-1);
  font-family: var(--vp-font-family-mono);
  font-size: 0.8rem;
  font-weight: 600;
}

.mode-note {
  margin-top: 0.4rem;
  color: var(--vp-c-text-3);
  font-size: 0.75rem;
}

.legend {
  margin: 1rem 0 0;
  color: var(--vp-c-text-3);
  font-size: 0.75rem;
}

.differs {
  outline: 1.5px dashed var(--vp-c-brand-1);
  outline-offset: 3px;
}
</style>
