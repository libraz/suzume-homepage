<script setup lang="ts">
import {
  type Morpheme,
  Suzume,
  SuzumeError,
  type Tag,
  type TagOptions,
  type TagPosLabel,
} from '@libraz/suzume'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from '@/composables/useI18n'
import { tagSampleTexts } from '@/data/demoSamples'
import { SUZUME_WASM_URL } from '@/wasm/runtime'
import TokenChip from '../tokens/TokenChip.vue'

const { isJa } = useI18n()

const posNames: TagPosLabel[] = ['NOUN', 'VERB', 'ADJ', 'ADV', 'PARTICLE', 'AUX']
const MAX_COUNT = 4294967295

const input = ref<string>(tagSampleTexts[0])
const posFilter = ref<TagPosLabel[]>([])
const excludeBasic = ref(false)
const useBaseForm = ref(true)
const excludeParticles = ref(true)
const excludeAuxiliaries = ref(true)
const excludeFormalNouns = ref(true)
const excludeLowInfo = ref(true)
const removeDuplicates = ref(true)
const minLengthText = ref('2')
const maxTagsText = ref('0')

const tags = ref<readonly Tag[]>([])
const skipped = ref<Skipped[]>([])
const loading = ref(true)
const error = ref('')

let suzume: Suzume | null = null
let debounce: ReturnType<typeof setTimeout> | undefined

/** An integer from 0 to 4294967295, or null when the text is not one. */
function parseCount(text: string): number | null {
  if (!text.trim()) return null
  const n = Number(text)
  return Number.isInteger(n) && n >= 0 && n <= MAX_COUNT ? n : null
}

const minLength = computed(() => parseCount(minLengthText.value))
const maxTags = computed(() => parseCount(maxTagsText.value))

// BEGIN explain
type Reason =
  | 'particle'
  | 'auxiliary'
  | 'formalNoun'
  | 'lowInfo'
  | 'pos'
  | 'posFilter'
  | 'basic'
  | 'minLength'
  | 'duplicate'
  | 'maxTags'
type Skipped = { morpheme: Morpheme; reason: Reason }
type Rules = Required<Omit<TagOptions, 'posFilter'>> & {
  posFilter: readonly TagPosLabel[]
}

const TAGGABLE = new Set(['NOUN', 'PRON', 'VERB', 'ADJ', 'ADV', 'PARTICLE', 'AUX'])

/** The first documented filter that drops a token, or null when it yields a tag text. */
function filterReason(m: Morpheme, r: Rules): Reason | null {
  const named = (pos: TagPosLabel) => r.posFilter.includes(pos)
  if (m.pos === 'PARTICLE' && r.excludeParticles && !named('PARTICLE')) return 'particle'
  if (m.pos === 'AUX' && r.excludeAuxiliaries && !named('AUX')) return 'auxiliary'
  if (m.isFormalNoun && r.excludeFormalNouns) return 'formalNoun'
  if (m.isLowInfo && r.excludeLowInfo) return 'lowInfo'
  if (!TAGGABLE.has(m.pos)) return 'pos'
  if (r.posFilter.length > 0 && !named(m.pos === 'PRON' ? 'NOUN' : (m.pos as TagPosLabel)))
    return 'posFilter'
  if (r.excludeBasic && /^[ぁ-ゟ]+$/.test(m.baseForm)) return 'basic'
  if ([...(r.useBaseForm ? m.baseForm : m.surface)].length < r.minLength) return 'minLength'
  return null
}

/**
 * Replays the documented filter order over the analyzed tokens. The replay is
 * only trusted when it reproduces the tag list the library returned; otherwise
 * nothing is reported.
 */
function explain(morphemes: readonly Morpheme[], r: Rules, tags: readonly Tag[]): Skipped[] {
  const seen = new Set<string>()
  const replay: string[] = []
  const out: Skipped[] = []
  for (const m of morphemes) {
    let reason = filterReason(m, r)
    if (!reason) {
      const text = r.useBaseForm ? m.baseForm : m.surface
      if (r.removeDuplicates && seen.has(text)) reason = 'duplicate'
      else if (r.maxTags > 0 && replay.length >= r.maxTags) reason = 'maxTags'
      else {
        seen.add(text)
        replay.push(text)
      }
    }
    if (reason) out.push({ morpheme: m, reason })
  }
  const trusted = replay.length === tags.length && replay.every((text, i) => text === tags[i].tag)
  return trusted ? out : []
}
// END explain

function analyze() {
  if (!suzume) return
  const text = input.value.trim()
  const min = minLength.value
  const max = maxTags.value
  if (!text || min === null || max === null) {
    tags.value = []
    skipped.value = []
    error.value = ''
    return
  }
  const rules: Rules = {
    posFilter: posFilter.value,
    excludeBasic: excludeBasic.value,
    useBaseForm: useBaseForm.value,
    minLength: min,
    maxTags: max,
    excludeParticles: excludeParticles.value,
    excludeAuxiliaries: excludeAuxiliaries.value,
    excludeFormalNouns: excludeFormalNouns.value,
    excludeLowInfo: excludeLowInfo.value,
    removeDuplicates: removeDuplicates.value,
  }
  try {
    const result = suzume.generateTags(text, rules)
    tags.value = result
    skipped.value = explain(suzume.analyze(text), rules, result)
    error.value = ''
  } catch (e) {
    tags.value = []
    skipped.value = []
    error.value =
      e instanceof SuzumeError
        ? e.message
        : isJa()
          ? 'タグの生成に失敗しました。'
          : 'Tag generation failed.'
  }
}

watch(
  [
    input,
    posFilter,
    excludeBasic,
    useBaseForm,
    excludeParticles,
    excludeAuxiliaries,
    excludeFormalNouns,
    excludeLowInfo,
    removeDuplicates,
    minLengthText,
    maxTagsText,
  ],
  () => {
    clearTimeout(debounce)
    debounce = setTimeout(analyze, 120)
  },
  { deep: true }
)

onMounted(async () => {
  try {
    suzume = await Suzume.create({ wasmPath: SUZUME_WASM_URL })
    loading.value = false
    analyze()
  } catch {
    loading.value = false
    error.value = isJa() ? 'Suzume WASM の読み込みに失敗しました。' : 'Failed to load Suzume WASM.'
  }
})

onUnmounted(() => {
  clearTimeout(debounce)
  suzume?.destroy()
  suzume = null
})

const reasonText = (reason: Reason): string => {
  const ja: Record<Reason, string> = {
    particle: '助詞を除外（excludeParticles）',
    auxiliary: '助動詞を除外（excludeAuxiliaries）',
    formalNoun: '形式名詞を除外（excludeFormalNouns）',
    lowInfo: '情報量の低い語を除外（excludeLowInfo）',
    pos: 'タグにならない品詞',
    posFilter: 'posFilter に含まれない品詞',
    basic: '原形がひらがなのみ（excludeBasic）',
    minLength: 'minLength より短い',
    duplicate: '同じタグが既にある（removeDuplicates）',
    maxTags: 'maxTags の上限に達した',
  }
  const en: Record<Reason, string> = {
    particle: 'particle (excludeParticles)',
    auxiliary: 'auxiliary (excludeAuxiliaries)',
    formalNoun: 'formal noun (excludeFormalNouns)',
    lowInfo: 'low-information word (excludeLowInfo)',
    pos: 'part of speech never becomes a tag',
    posFilter: 'not in posFilter',
    basic: 'base form is hiragana only (excludeBasic)',
    minLength: 'shorter than minLength',
    duplicate: 'tag already present (removeDuplicates)',
    maxTags: 'maxTags reached',
  }
  return (isJa() ? ja : en)[reason]
}

const label = computed(() => ({
  samples: isJa() ? 'サンプル' : 'Samples',
  sample: (n: number) => (isJa() ? `サンプル ${n}` : `Sample ${n}`),
  input: isJa() ? '入力' : 'Input',
  posFilter: isJa()
    ? '品詞（posFilter）。未選択なら全品詞'
    : 'posFilter. None selected keeps every part of speech',
  excludeBasic: isJa()
    ? '原形がひらがなのみの語を除く（excludeBasic）'
    : 'Drop hiragana-only base forms (excludeBasic)',
  useBaseForm: isJa() ? '原形を使う（useBaseForm）' : 'Use base form (useBaseForm)',
  excludeParticles: isJa()
    ? '助詞を除く（excludeParticles）'
    : 'Exclude particles (excludeParticles)',
  excludeAuxiliaries: isJa()
    ? '助動詞を除く（excludeAuxiliaries）'
    : 'Exclude auxiliaries (excludeAuxiliaries)',
  excludeFormalNouns: isJa()
    ? '形式名詞を除く（excludeFormalNouns）'
    : 'Exclude formal nouns (excludeFormalNouns)',
  excludeLowInfo: isJa()
    ? '情報量の低い語を除く（excludeLowInfo）'
    : 'Exclude low-information words (excludeLowInfo)',
  removeDuplicates: isJa()
    ? '重複を除く（removeDuplicates）'
    : 'Remove duplicates (removeDuplicates)',
  minLength: isJa() ? '最小の長さ（minLength）' : 'Minimum length (minLength)',
  maxTags: isJa() ? '最大件数（maxTags、0 は無制限）' : 'Maximum tags (maxTags, 0 is unlimited)',
  badCount: isJa()
    ? '0 から 4294967295 の整数を入力してください。'
    : 'Enter an integer from 0 to 4294967295.',
  loading: isJa() ? 'WASM を読み込み中...' : 'Loading WASM...',
  tags: isJa() ? 'タグ' : 'Tags',
  none: isJa() ? 'タグはありません。' : 'No tags.',
  skipped: isJa() ? 'タグにならなかったトークン' : 'Tokens that did not become tags',
}))
</script>

<template>
  <section class="tag-demo sz-panel sz-demo">
    <div class="sz-pills samples" role="group" :aria-label="label.samples">
      <button
        v-for="(text, i) in tagSampleTexts"
        :key="text"
        type="button"
        class="sz-pill"
        :aria-pressed="input === text"
        @click="input = text"
      >
        {{ label.sample(i + 1) }}
      </button>
    </div>

    <label class="input-field">
      <span class="sz-label">{{ label.input }}</span>
      <textarea v-model="input" class="sz-input" rows="3" spellcheck="false" />
    </label>

    <fieldset class="group">
      <legend class="sz-label">{{ label.posFilter }}</legend>
      <label v-for="name in posNames" :key="name" class="sz-check mono">
        <input v-model="posFilter" type="checkbox" :value="name" /><span>{{ name }}</span>
      </label>
    </fieldset>

    <div class="group">
      <label class="sz-check"><input v-model="excludeBasic" type="checkbox" /><span>{{ label.excludeBasic }}</span></label>
      <label class="sz-check"><input v-model="useBaseForm" type="checkbox" /><span>{{ label.useBaseForm }}</span></label>
      <label class="sz-check"><input v-model="excludeParticles" type="checkbox" /><span>{{ label.excludeParticles }}</span></label>
      <label class="sz-check"><input v-model="excludeAuxiliaries" type="checkbox" /><span>{{ label.excludeAuxiliaries }}</span></label>
      <label class="sz-check"><input v-model="excludeFormalNouns" type="checkbox" /><span>{{ label.excludeFormalNouns }}</span></label>
      <label class="sz-check"><input v-model="excludeLowInfo" type="checkbox" /><span>{{ label.excludeLowInfo }}</span></label>
      <label class="sz-check"><input v-model="removeDuplicates" type="checkbox" /><span>{{ label.removeDuplicates }}</span></label>
    </div>

    <div class="group numbers">
      <label class="number-field">
        <span class="sz-label">{{ label.minLength }}</span>
        <input
          v-model="minLengthText"
          class="sz-input"
          type="number"
          inputmode="numeric"
          min="0"
          step="1"
          :aria-invalid="minLength === null"
          aria-describedby="tag-demo-min-error"
        />
        <small v-if="minLength === null" id="tag-demo-min-error" role="alert">{{ label.badCount }}</small>
      </label>
      <label class="number-field">
        <span class="sz-label">{{ label.maxTags }}</span>
        <input
          v-model="maxTagsText"
          class="sz-input"
          type="number"
          inputmode="numeric"
          min="0"
          step="1"
          :aria-invalid="maxTags === null"
          aria-describedby="tag-demo-max-error"
        />
        <small v-if="maxTags === null" id="tag-demo-max-error" role="alert">{{ label.badCount }}</small>
      </label>
    </div>

    <div class="results" aria-live="polite">
      <div v-if="loading" class="sz-status">{{ label.loading }}</div>
      <div v-else-if="error" class="sz-status" data-kind="error" role="alert">{{ error }}</div>

      <template v-else>
        <div class="sz-label">{{ label.tags }}</div>
        <ul class="tags">
          <li v-for="(tag, i) in tags" :key="`${tag.tag}-${i}`">#{{ tag.tag }}<span class="pos">{{ tag.pos.toLowerCase() }}</span></li>
          <li v-if="!tags.length" class="empty">{{ label.none }}</li>
        </ul>

        <details v-if="skipped.length" class="skipped">
          <summary>{{ label.skipped }} ({{ skipped.length }})</summary>
          <ul>
            <li v-for="(s, i) in skipped" :key="`${s.morpheme.start}-${i}`">
              <TokenChip :morpheme="s.morpheme" :show-origin="false" />
              <span class="reason">{{ reasonText(s.reason) }}</span>
            </li>
          </ul>
        </details>
      </template>
    </div>
  </section>
</template>

<style scoped>
.tag-demo {
  margin: 1.5rem 0 2rem;
}

.samples {
  margin-bottom: 1rem;
}

.input-field {
  display: block;
}

.group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1.25rem;
  min-width: 0;
  margin: 0.85rem 0 0;
  padding: 0;
  border: 0;
}

.group legend {
  width: 100%;
  margin-bottom: 0;
}

.mono {
  font-family: var(--vp-font-family-mono);
}

.numbers {
  gap: 0.75rem 1.5rem;
}

.number-field {
  display: grid;
  align-content: start;
  gap: 0.25rem;
}

.number-field .sz-input {
  width: 8rem;
}

.number-field small {
  color: var(--vp-c-danger-1);
  font-size: 0.72rem;
}

.results {
  min-height: 8rem;
  margin-top: 1.25rem;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tags li {
  margin: 0;
  padding: 0.2rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--vp-c-brand-1) 28%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--vp-c-brand-1) 10%, var(--vp-c-bg));
  color: var(--vp-c-brand-1);
  font-size: 0.8rem;
}

.tags li.empty {
  border-color: transparent;
  background: transparent;
  color: var(--vp-c-text-3);
}

.pos {
  margin-left: 0.4rem;
  color: var(--vp-c-text-3);
  font-size: 0.68rem;
}

.skipped {
  margin-top: 1.25rem;
}

.skipped summary {
  cursor: pointer;
  color: var(--vp-c-text-2);
  font-size: 0.8rem;
}

.skipped ul {
  margin: 0.6rem 0 0;
  padding: 0;
  list-style: none;
}

.skipped li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  margin: 0 0 0.4rem;
}

.reason {
  color: var(--vp-c-text-3);
  font-size: 0.75rem;
}
</style>
