<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'

const { isJa } = useI18n()

// Measured with the bundled WASM and default options. tokens is analyze() of
// the sentence; drop is the step that removes a token (0 = kept). Each step
// was confirmed by toggling its option; DET (step 7) and CONJ (step 5) have no
// option that admits them. Default analysis emits no symbol tokens.
const sentence = 'その本を読んだことがある。しかし、東京で東京の本を買ったので、読んでみた。'
const tokens = [
  { s: 'その', drop: 7 },
  { s: '本', drop: 10 },
  { s: 'を', drop: 1 },
  { s: '読ん', drop: 0 },
  { s: 'だ', drop: 2 },
  { s: 'こと', drop: 3 },
  { s: 'が', drop: 1 },
  { s: 'ある', drop: 0 },
  { s: 'しかし', drop: 5 },
  { s: '東京', drop: 0 },
  { s: 'で', drop: 1 },
  { s: '東京', drop: 11 },
  { s: 'の', drop: 1 },
  { s: '本', drop: 10 },
  { s: 'を', drop: 1 },
  { s: '買っ', drop: 0 },
  { s: 'た', drop: 2 },
  { s: 'ので', drop: 1 },
  { s: '読ん', drop: 11 },
  { s: 'で', drop: 1 },
  { s: 'み', drop: 2 },
  { s: 'た', drop: 2 },
]
const steps = [
  { n: 1, opt: 'excludeParticles' },
  { n: 2, opt: 'excludeAuxiliaries' },
  { n: 3, opt: 'excludeFormalNouns' },
  { n: 4, opt: 'excludeLowInfo' },
  { n: 5, opt: '' },
  { n: 6, opt: '' },
  { n: 7, opt: 'posFilter' },
  { n: 9, opt: 'useBaseForm' },
  { n: 10, opt: 'minLength' },
  { n: 11, opt: 'removeDuplicates' },
]
const tags = ['読む', 'ある', '東京', '買う']

const chipW = (s: string, per: number, pad: number) => per * [...s].length + pad
const ROW0 = 108
const PITCH = 40

// Token strip: x positions in sentence order.
const strip = computed(() => {
  let x = 32
  return tokens.map((t) => {
    const w = chipW(t.s, 14, 14)
    const c = { ...t, x, w }
    x += w + 4
    return c
  })
})

const rows = computed(() => {
  let left = tokens.length
  return steps.map((st, i) => {
    const dropped = tokens.filter((t) => t.drop === st.n)
    let x = 400
    const chips = dropped.map((t) => {
      const w = chipW(t.s, 15, 16)
      const c = { s: t.s, x, w }
      x += w + 8
      return c
    })
    left -= dropped.length
    return { ...st, y: ROW0 + PITCH * i, chips, left }
  })
})

const m = computed(() =>
  isJa()
    ? {
        head: 'フィルターの段階ごとに落ちるトークンが違う',
        title:
          '例文のトークン 22 個が generateTags の各段階で除かれ、タグ 読む、ある、東京、買う が残る図。助詞、助動詞、形式名詞、接続詞、限定詞、短い語、重複が段階ごとに落ちます。',
        analyze: 'analyze() のトークン 22 個',
        tagsLbl: 'generateTags() の結果',
        names: [
          '助詞',
          '助動詞',
          '形式名詞',
          '低情報語',
          '接続詞',
          '記号',
          '品詞フィルター',
          'タグ文字列',
          '最小文字数',
          '重複除去',
        ],
        always: '常に除外',
        none: ['', '', '', 'こと は段階 3 で除外済み', '', '既定ではトークンに記号がない'],
        base: '読ん → 読む　買っ → 買う',
        left: (n: number) => `残り ${n}`,
        caption:
          '既定のオプションで測定しました。段階 1 の助詞は 1 文字が多く、除外を外しても 最小文字数 で落ちるため、タグに現れるのは ので だけです。こと は形式名詞でも低情報語でもあるため、両方のオプションを外さないと残りません。段階 8 と 12（excludeBasic、maxTags）は既定では働きません。',
      }
    : {
        head: 'Each filter step removes its own kind of token',
        title:
          'The 22 tokens of the sample sentence pass through the generateTags steps and leave the tags 読む, ある, 東京 and 買う. Particles, auxiliaries, a formal noun, a conjunction, a determiner, short words and duplicates drop at their own steps.',
        analyze: 'analyze(): 22 tokens',
        tagsLbl: 'generateTags() result',
        names: [
          'Particles',
          'Auxiliaries',
          'Formal nouns',
          'Low-info words',
          'Conjunctions',
          'Symbols',
          'POS filter',
          'Tag text',
          'Min length',
          'Deduplication',
        ],
        always: 'always',
        none: ['', '', '', 'こと is already gone at step 3', '', 'no symbol tokens by default'],
        base: '読ん → 読む    買っ → 買う',
        left: (n: number) => `${n} left`,
        caption:
          'Measured with default options. Most particles are one character, so lifting the exclusion alone still leaves them to the min-length step; only ので shows up in the tags. こと is both a formal noun and a low-info word, so both options must be lifted to keep it. Steps 8 and 12 (excludeBasic, maxTags) are inactive by default.',
      }
)
</script>

<template>
  <figure class="fig">
    <div class="fig-head">{{ m.head }}</div>
    <svg class="fig-svg" role="img" aria-labelledby="fig-tag-filters-title" viewBox="0 0 960 624" xmlns="http://www.w3.org/2000/svg">
      <title id="fig-tag-filters-title">{{ m.title }}</title>
      <!-- input -->
      <text class="fg-lbl" x="32" y="44">{{ m.analyze }}</text>
      <template v-for="(c, i) in strip" :key="'s' + i">
        <rect :class="['fg-pill', c.drop === 0 ? 'fg-pill--accent' : '']" :x="c.x" y="56" :width="c.w" height="28" rx="14" />
        <text :class="['fg-xs', c.drop === 0 ? 'fg-accent' : '']" :x="c.x + c.w / 2" y="75" text-anchor="middle">{{ c.s }}</text>
      </template>
      <!-- steps -->
      <template v-for="(r, i) in rows" :key="r.n">
        <line v-if="i > 0" class="fg-rule" x1="32" :y1="r.y" x2="928" :y2="r.y" />
        <circle class="fg-badge" cx="44" :cy="r.y + PITCH / 2" r="12" />
        <text class="fg-badge-t" x="44" :y="r.y + PITCH / 2 + 5" text-anchor="middle">{{ r.n }}</text>
        <text class="fg-s fg-ink" x="68" :y="r.y + PITCH / 2 + 5">{{ m.names[i] }}</text>
        <text class="fg-mxs" x="224" :y="r.y + PITCH / 2 + 5">{{ r.opt || m.always }}</text>
        <template v-for="c in r.chips" :key="r.n + c.s + c.x">
          <rect class="fg-pill" :x="c.x" :y="r.y + 6" :width="c.w" height="28" rx="14" />
          <text class="fg-s fg-ink" :x="c.x + c.w / 2" :y="r.y + 26" text-anchor="middle">{{ c.s }}</text>
        </template>
        <text v-if="!r.chips.length && !(r.n === 9)" class="fg-xs" x="400" :y="r.y + PITCH / 2 + 5">{{ m.none[i] || '' }}</text>
        <text v-if="r.n === 9" class="fg-s fg-accent" x="400" :y="r.y + PITCH / 2 + 5">{{ m.base }}</text>
        <text class="fg-num" x="928" :y="r.y + PITCH / 2 + 5" text-anchor="end">{{ m.left(r.left) }}</text>
      </template>
      <!-- result -->
      <line class="fg-rule fg-rule--strong" x1="32" :y1="ROW0 + PITCH * rows.length + 8" x2="928" :y2="ROW0 + PITCH * rows.length + 8" />
      <text class="fg-lbl" x="32" :y="ROW0 + PITCH * rows.length + 40">{{ m.tagsLbl }}</text>
      <template v-for="(t, i) in tags" :key="t">
        <rect class="fg-pill fg-pill--accent" :x="32 + i * 104" :y="ROW0 + PITCH * rows.length + 56" width="96" height="32" rx="16" />
        <text class="fg-t2 fg-accent" :x="32 + i * 104 + 48" :y="ROW0 + PITCH * rows.length + 77" text-anchor="middle">{{ t }}</text>
      </template>
    </svg>
    <figcaption class="fig-note">{{ m.caption }}</figcaption>
  </figure>
</template>
