<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'

const { isJa } = useI18n()

// Measured with the bundled WASM: analyze() of 食べない, 食べます, 食べた,
// 食べて and 食べれば. conjForm is the stem token's value, pos the next token's.
const ROW_Y = [72, 136, 200, 264, 328]
const rows = [
  {
    stem: 0,
    next: 'ない',
    pos: 'AUX',
    form: '未然形',
    en: 'negative',
    ja: '否定',
  },
  {
    stem: 0,
    next: 'ます',
    pos: 'AUX',
    form: '連用形',
    en: 'polite',
    ja: '丁寧',
  },
  { stem: 0, next: 'た', pos: 'AUX', form: '連用形', en: 'past', ja: '過去' },
  {
    stem: 0,
    next: 'て',
    pos: 'PARTICLE',
    form: '連用形',
    en: 'te-form',
    ja: 'て形',
  },
  {
    stem: 1,
    next: 'ば',
    pos: 'PARTICLE',
    form: '仮定形',
    en: 'conditional',
    ja: '仮定',
  },
]
const stems = [
  { text: '食べ', y: 156 },
  { text: '食べれ', y: 316 },
]
const cyRow = (i: number) => ROW_Y[i] + 24

const m = computed(() =>
  isJa()
    ? {
        head: '1 つの語幹から後続トークンごとに活用形が決まる',
        title:
          '食べる から 食べ と 食べれ の 2 つの語幹が分かれ、食べ は ない・ます・た・て の前で、食べれ は ば の前で現れる図。語幹の活用形は 未然形、連用形、仮定形。',
        cols: ['基本形', '語幹トークン', '後続トークン', '語幹の活用形'],
        root: '一段動詞',
        gloss: (r: (typeof rows)[number]) => r.ja,
        caption:
          '語幹の conjForm は後ろに続くトークンで決まります。ない の前は 未然形、ます・た・て の前は 連用形、ば の前は 食べれ という別の語幹の 仮定形です。',
      }
    : {
        head: 'One verb, two stems; the next token fixes the form',
        title:
          'The verb 食べる splits into the stems 食べ and 食べれ. 食べ precedes ない, ます, た and て, and 食べれ precedes ば; the stem conjForm values are irrealis, continuative and conditional.',
        cols: ['Base form', 'Stem token', 'Next token', 'Stem form'],
        root: 'ichidan verb',
        gloss: (r: (typeof rows)[number]) => r.en,
        caption:
          'The stem’s conjForm depends on the token that follows. Before ない it is 未然形; before ます, た and て it is 連用形; before ば the stem is the separate form 食べれ, in 仮定形.',
      }
)
</script>

<template>
  <figure class="fig">
    <div class="fig-head">{{ m.head }}</div>
    <svg class="fig-svg" role="img" aria-labelledby="fig-conj-fanout-title" viewBox="0 0 960 416" xmlns="http://www.w3.org/2000/svg">
      <title id="fig-conj-fanout-title">{{ m.title }}</title>
      <!-- column headers -->
      <text class="fg-lbl" x="32" y="48">{{ m.cols[0] }}</text>
      <text class="fg-lbl" x="288" y="48">{{ m.cols[1] }}</text>
      <text class="fg-lbl" x="592" y="48">{{ m.cols[2] }}</text>
      <text class="fg-lbl" x="768" y="48">{{ m.cols[3] }}</text>
      <!-- base form to stems -->
      <path class="fg-edge" d="M192 224H240V192H288" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M240 224V352H288" marker-end="url(#fg-a)" />
      <rect class="fg-box fg-box--accent" x="32" y="188" width="160" height="72" rx="8" />
      <text class="fg-t fg-accent" x="48" y="216">食べる</text>
      <text class="fg-xs" x="48" y="240">{{ m.root }}</text>
      <!-- stems to next tokens -->
      <path class="fg-edge" d="M448 192H520V96H592" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M520 192V160H592" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M520 192V224H592" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M520 192V288H592" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M448 352H592" marker-end="url(#fg-a)" />
      <rect v-for="s in stems" :key="s.text" class="fg-box" x="288" :y="s.y" width="160" height="72" rx="8" />
      <template v-for="s in stems" :key="'t' + s.text">
        <text class="fg-t" x="304" :y="s.y + 28">{{ s.text }}</text>
        <text class="fg-mxs" x="304" :y="s.y + 54">VERB</text>
      </template>
      <!-- next tokens and the stem form they imply -->
      <template v-for="(r, i) in rows" :key="r.next">
        <rect class="fg-box" x="592" :y="ROW_Y[i]" width="160" height="48" rx="8" />
        <text class="fg-t2" x="608" :y="ROW_Y[i] + 30">{{ r.next }}</text>
        <text class="fg-mxs" x="736" :y="ROW_Y[i] + 29" text-anchor="end">{{ r.pos }}</text>
        <text class="fg-t2 fg-accent" x="768" :y="cyRow(i) + 6">{{ r.form }}</text>
        <text class="fg-xs" x="848" :y="cyRow(i) + 5">{{ m.gloss(r) }}</text>
      </template>
    </svg>
    <figcaption class="fig-note">{{ m.caption }}</figcaption>
  </figure>
</template>
