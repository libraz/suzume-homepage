<script setup lang="ts">
import { type AnalysisResult, Suzume, SuzumeError } from '@libraz/suzume'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from '@/composables/useI18n'
import { SUZUME_WASM_URL } from '@/wasm/runtime'
import TokenChip from '../tokens/TokenChip.vue'

const { isJa } = useI18n()

type Flags = {
  preserveCase?: boolean
  preserveVu?: boolean
  preserveSymbols?: boolean
}

// Each sample is a row of the page's normalization tables; a sample that needs
// an option off sets it when chosen.
const samples = computed<{ label: string; text: string; flags?: Flags }[]>(() => [
  {
    label: isJa() ? '全角・半角・𠮷' : 'Width and 𠮷',
    text: 'ＧｉｔＨｕｂでｶﾞｲﾄﾞ𠮷野家',
  },
  {
    label: isJa() ? '半角の濁点' : 'Half-width voicing mark',
    text: 'ｶﾞｲﾄﾞを読む',
  },
  {
    label: isJa() ? '結合濁点' : 'Combining voicing mark',
    text: 'カ\u3099を読む',
  },
  {
    label: isJa() ? 'ゼロ幅スペース' : 'Zero-width space',
    text: '東京\u200Bタワー',
  },
  { label: isJa() ? '長音の連続' : 'Repeated ー', text: '長いーー音' },
  {
    label: isJa() ? 'ヴ（preserveVu オフ）' : 'ヴ (preserveVu off)',
    text: 'ヴァイオリンを弾く',
    flags: { preserveVu: false },
  },
  {
    label: isJa() ? '大文字（preserveCase オフ）' : 'Uppercase (preserveCase off)',
    text: 'ＧｉｔＨｕｂ',
    flags: { preserveCase: false },
  },
])

const input = ref(samples.value[0].text)
const preserveCase = ref(true)
const preserveVu = ref(true)
const preserveSymbols = ref(false)
const result = ref<AnalysisResult | null>(null)
const loading = ref(true)
const error = ref('')

let suzume: Suzume | null = null
let debounce: ReturnType<typeof setTimeout> | undefined
// Guards against an older re-creation finishing after a newer one.
let generation = 0

const cpLength = (s: string) => [...s].length

function analyze() {
  if (!suzume) return
  if (!input.value) {
    result.value = null
    error.value = ''
    return
  }
  try {
    result.value = suzume.analyzeWithNormalizedText(input.value)
    error.value = ''
  } catch (e) {
    result.value = null
    error.value =
      e instanceof SuzumeError ? e.message : isJa() ? '解析に失敗しました。' : 'Analysis failed.'
  }
}

// The three options are fixed at creation, so a change builds a new instance.
async function recreate() {
  const current = ++generation
  try {
    const next = await Suzume.create({
      wasmPath: SUZUME_WASM_URL,
      preserveCase: preserveCase.value,
      preserveVu: preserveVu.value,
      preserveSymbols: preserveSymbols.value,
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
}

function pick(sample: { text: string; flags?: Flags }) {
  input.value = sample.text
  if (sample.flags?.preserveCase !== undefined) preserveCase.value = sample.flags.preserveCase
  if (sample.flags?.preserveVu !== undefined) preserveVu.value = sample.flags.preserveVu
  if (sample.flags?.preserveSymbols !== undefined)
    preserveSymbols.value = sample.flags.preserveSymbols
}

watch(input, () => {
  clearTimeout(debounce)
  debounce = setTimeout(analyze, 120)
})

watch([preserveCase, preserveVu, preserveSymbols], () => {
  if (suzume) recreate()
})

onMounted(async () => {
  await recreate()
  loading.value = false
})

onUnmounted(() => {
  clearTimeout(debounce)
  generation += 1
  suzume?.destroy()
  suzume = null
})

const aligned = computed(
  () => !!result.value && cpLength(result.value.normalizedText) === cpLength(input.value)
)

const label = computed(() => ({
  samples: isJa() ? 'サンプル' : 'Samples',
  input: isJa() ? '入力' : 'Input',
  options: isJa() ? '正規化のオプション' : 'Normalization options',
  preserveCase: isJa() ? 'ASCII の大文字を保つ（preserveCase）' : 'Keep ASCII case (preserveCase)',
  preserveVu: isJa() ? 'ヴを保つ（preserveVu）' : 'Keep ヴ (preserveVu)',
  preserveSymbols: isJa()
    ? '記号トークンを残す（preserveSymbols）'
    : 'Keep symbol tokens (preserveSymbols)',
  loading: isJa() ? 'WASM を読み込み中...' : 'Loading WASM...',
  normalized: isJa() ? '正規化後のテキスト' : 'Normalized text',
  counts: (a: number, b: number) =>
    isJa()
      ? `入力 ${a} 文字 → 正規化後 ${b} 文字（コードポイント）`
      : `${a} code points in → ${b} out`,
  aligned: isJa() ? '入力と位置が一致' : 'Offsets index the input',
  shifted: isJa() ? '入力と位置がずれる' : 'Offsets do not index the input',
  token: isJa() ? 'トークン' : 'Token',
  cp: isJa() ? 'start–end（コードポイント）' : 'start–end (code points)',
  utf16: 'startUtf16–endUtf16',
  tokens: isJa() ? 'トークンの位置' : 'Token offsets',
}))
</script>

<template>
  <section class="normalize-demo sz-panel sz-demo">
    <div class="sz-pills samples" role="group" :aria-label="label.samples">
      <button
        v-for="sample in samples"
        :key="sample.text"
        type="button"
        class="sz-pill"
        :aria-pressed="input === sample.text"
        @click="pick(sample)"
      >
        {{ sample.label }}
      </button>
    </div>

    <label class="input-field">
      <span class="sz-label">{{ label.input }}</span>
      <textarea v-model="input" class="sz-input" rows="2" spellcheck="false" />
    </label>

    <div class="options-row" role="group" :aria-label="label.options">
      <label class="sz-check"><input v-model="preserveCase" type="checkbox" /><span>{{ label.preserveCase }}</span></label>
      <label class="sz-check"><input v-model="preserveVu" type="checkbox" /><span>{{ label.preserveVu }}</span></label>
      <label class="sz-check"><input v-model="preserveSymbols" type="checkbox" /><span>{{ label.preserveSymbols }}</span></label>
    </div>

    <div class="results" aria-live="polite">
      <div v-if="loading" class="sz-status">{{ label.loading }}</div>
      <div v-else-if="error" class="sz-status" data-kind="error" role="alert">{{ error }}</div>

      <template v-else-if="result">
        <div class="sz-label">{{ label.normalized }}</div>
        <div class="normalized">
          <code class="normalized-text">{{ result.normalizedText }}</code>
          <span class="badge" :data-aligned="aligned">{{ aligned ? label.aligned : label.shifted }}</span>
        </div>
        <p class="counts sz-num">{{ label.counts(cpLength(input), cpLength(result.normalizedText)) }}</p>

        <div class="table-wrap">
          <table>
            <caption class="sr-only">{{ label.tokens }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ label.token }}</th>
                <th scope="col">{{ label.cp }}</th>
                <th scope="col">{{ label.utf16 }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(m, i) in result.morphemes" :key="`${m.start}-${i}`">
                <td><TokenChip :morpheme="m" :show-origin="false" /></td>
                <td class="sz-num">{{ m.start }}–{{ m.end }}</td>
                <td class="sz-num">{{ m.startUtf16 }}–{{ m.endUtf16 }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.normalize-demo {
  margin: 1.5rem 0 2rem;
}

.samples {
  margin-bottom: 1rem;
}

.input-field {
  display: block;
}

.options-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1.25rem;
  margin-top: 0.85rem;
}

.results {
  min-height: 12rem;
  margin-top: 1.25rem;
}

.normalized {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.9rem;
}

.normalized-text {
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: var(--sz-radius-control);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 0.95rem;
  overflow-wrap: anywhere;
}

.badge {
  padding: 0.15rem 0.6rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  color: var(--vp-c-text-2);
  font-size: 0.75rem;
}

.badge[data-aligned='true'] {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.badge[data-aligned='false'] {
  border-color: var(--vp-c-warning-1);
  color: var(--vp-c-warning-1);
}

.counts {
  margin: 0.5rem 0 1rem;
  color: var(--vp-c-text-3);
  font-size: 0.75rem;
}

.table-wrap {
  overflow-x: auto;
}

table {
  display: table;
  width: 100%;
  margin: 0;
  border-collapse: collapse;
  font-size: 0.82rem;
}

th,
td {
  padding: 0.35rem 0.6rem;
  border: 0;
  border-bottom: 1px solid var(--vp-c-divider);
  background: transparent;
  text-align: left;
}

th {
  color: var(--vp-c-text-2);
  font-size: 0.72rem;
  font-weight: 600;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
