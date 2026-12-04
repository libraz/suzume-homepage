<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'

const { isJa } = useI18n()

// Candidates and word costs are the native CLI's lattice dump for
// 東京に行く (suzume-cli --debug); the chosen path matches the bundled WASM
// (東京 / に / 行く, 行く from the dictionary). Edges join every pair of
// candidates that touch; per-edge connection costs are not exposed, so none
// are drawn. Total cost is the CLI's Viterbi line.
const X0 = 116
const CELL = 144
const PAD = 20
const ROW_Y = [64, 160, 256]
const H = 72
const chars = [...'東京に行く']

type Node = {
  id: string
  s: number
  e: number
  row: number
  origin: 'dict' | 'unk'
  cost: string
  on?: boolean
}
const nodes: Node[] = [
  { id: 'tokyo', s: 0, e: 2, row: 0, origin: 'unk', cost: '1', on: true },
  { id: 'to', s: 0, e: 1, row: 1, origin: 'unk', cost: '1.4' },
  { id: 'kyo', s: 1, e: 2, row: 1, origin: 'unk', cost: '1.4' },
  { id: 'ni', s: 2, e: 3, row: 0, origin: 'dict', cost: '0.2', on: true },
  { id: 'ikuD', s: 3, e: 5, row: 0, origin: 'dict', cost: '0.5', on: true },
  { id: 'ikuU', s: 3, e: 5, row: 1, origin: 'unk', cost: '0.178' },
  { id: 'iku1', s: 3, e: 4, row: 2, origin: 'unk', cost: '1.4' },
  { id: 'ku', s: 4, e: 5, row: 2, origin: 'unk', cost: '2' },
]
const label = (n: Node) => chars.slice(n.s, n.e).join('')
const left = (n: Node) => X0 + CELL * n.s + PAD
const right = (n: Node) => X0 + CELL * n.e - PAD
const cy = (n: Node) => ROW_Y[n.row] + H / 2

// BOS and EOS sit on the middle row, outside the character grid.
const bos = { x: 32, y: ROW_Y[1] + 20, w: 56 }
const eos = { x: 872, y: ROW_Y[1] + 20, w: 56 }
const byId = (id: string) => nodes.find((n) => n.id === id)!

type Edge = { x1: number; y1: number; x2: number; y2: number; on: boolean }
const link = (a: { x: number; y: number }, b: { x: number; y: number }, on: boolean): Edge => ({
  x1: a.x,
  y1: a.y,
  x2: b.x,
  y2: b.y,
  on,
})
const out = (n: Node) => ({ x: right(n), y: cy(n) })
const into = (n: Node) => ({ x: left(n), y: cy(n) })
const bosOut = { x: bos.x + bos.w, y: bos.y + 16 }
const eosIn = { x: eos.x, y: eos.y + 16 }

const pairs: [string, string][] = [
  ['to', 'kyo'],
  ['tokyo', 'ni'],
  ['kyo', 'ni'],
  ['ni', 'ikuD'],
  ['ni', 'ikuU'],
  ['ni', 'iku1'],
  ['iku1', 'ku'],
]
const edges: Edge[] = [
  link(bosOut, into(byId('tokyo')), true),
  link(bosOut, into(byId('to')), false),
  ...pairs.map(([a, b]) =>
    link(out(byId(a)), into(byId(b)), a === 'tokyo' || (a === 'ni' && b === 'ikuD'))
  ),
  link(out(byId('ikuD')), eosIn, true),
  link(out(byId('ikuU')), eosIn, false),
  link(out(byId('ku')), eosIn, false),
]
const d = (e: Edge) => {
  if (e.y1 === e.y2) return `M${e.x1} ${e.y1}H${e.x2}`
  const mid = (e.x1 + e.x2) / 2
  return `M${e.x1} ${e.y1}H${mid}V${e.y2}H${e.x2}`
}
const quiet = edges.filter((e) => !e.on)
const chosen = edges.filter((e) => e.on)

const m = computed(() =>
  isJa()
    ? {
        head: 'ラティスは区切り候補を全部持ち、最小コストの経路を選ぶ',
        title:
          '「東京に行く」のラティス。辞書候補とパターン候補が各位置に並び、東京、に、行く を通る経路が最小コストで選ばれます。',
        dict: '辞書',
        unk: '未知',
        legendOn: '選ばれた経路',
        legendOff: 'ほかの候補',
        legendKey: '辞書 = 辞書の項目、未知 = パターン生成の候補。数値は単語コスト',
        total: '経路の総コスト 1.103',
        caption:
          '接する候補どうしが線で結ばれ、単語コストと接続コストの合計が最小になる経路を Viterbi が残します。行く のパターン候補は単語コストが 0.178 と低いのに、辞書の 行く（0.5）を通る経路が勝ちます。',
      }
    : {
        head: 'The lattice holds every candidate; Viterbi keeps the cheapest path',
        title:
          'Lattice for 東京に行く. Dictionary and pattern candidates sit at each position, and the path through 東京, に and 行く has the lowest cost.',
        dict: 'dict',
        unk: 'unk',
        legendOn: 'lowest-cost path',
        legendOff: 'other candidate',
        legendKey: 'dict = dictionary entry, unk = pattern-generated; numbers are word costs',
        total: 'path cost 1.103',
        caption:
          'Candidates that touch are joined by an edge, and Viterbi keeps the path with the smallest sum of word and connection costs. The pattern candidate for 行く has the lower word cost (0.178), yet the path through the dictionary 行く (0.5) wins.',
      }
)
const cell = (i: number) => X0 + CELL * i + CELL / 2
</script>

<template>
  <figure class="fig">
    <div class="fig-head">{{ m.head }}</div>
    <svg class="fig-svg" role="img" aria-labelledby="fig-lattice-title" viewBox="0 0 960 408" xmlns="http://www.w3.org/2000/svg">
      <title id="fig-lattice-title">{{ m.title }}</title>
      <!-- character ruler -->
      <text v-for="(c, i) in chars" :key="'c' + i" class="fg-xs" :x="cell(i)" y="40" text-anchor="middle">{{ c }}</text>
      <!-- candidate edges, then the chosen path on top -->
      <path v-for="(e, i) in quiet" :key="'q' + i" class="fg-edge fg-edge--thin" :d="d(e)" />
      <path v-for="(e, i) in chosen" :key="'a' + i" class="fg-edge fg-edge--accent" :d="d(e)" />
      <!-- BOS / EOS -->
      <rect class="fg-pill fg-pill--accent" :x="bos.x" :y="bos.y" :width="bos.w" height="32" rx="16" />
      <text class="fg-mxs fg-accent" :x="bos.x + bos.w / 2" :y="bos.y + 21" text-anchor="middle">BOS</text>
      <rect class="fg-pill fg-pill--accent" :x="eos.x" :y="eos.y" :width="eos.w" height="32" rx="16" />
      <text class="fg-mxs fg-accent" :x="eos.x + eos.w / 2" :y="eos.y + 21" text-anchor="middle">EOS</text>
      <!-- candidate nodes -->
      <template v-for="n in nodes" :key="n.id">
        <rect :class="['fg-box', n.on ? 'fg-box--accent' : 'fg-box--muted']" :x="left(n)" :y="ROW_Y[n.row]" :width="right(n) - left(n)" :height="H" rx="8" />
        <text :class="['fg-t2', n.on ? 'fg-accent' : '']" :x="left(n) + 16" :y="ROW_Y[n.row] + 28">{{ label(n) }}</text>
        <text :class="['fg-mxs', n.on ? 'fg-accent' : '']" :x="left(n) + 16" :y="ROW_Y[n.row] + 54">{{ n.origin === 'dict' ? m.dict : m.unk }} {{ n.cost }}</text>
      </template>
      <!-- legend -->
      <rect class="fg-box fg-box--accent" x="32" y="360" width="32" height="20" rx="6" />
      <text class="fg-s" x="76" y="375">{{ m.legendOn }}</text>
      <rect class="fg-box fg-box--muted" x="248" y="360" width="32" height="20" rx="6" />
      <text class="fg-s" x="292" y="375">{{ m.legendOff }}</text>
      <text class="fg-mxs fg-accent" x="928" y="375" text-anchor="end">{{ m.total }}</text>
      <text class="fg-xs" x="32" y="400">{{ m.legendKey }}</text>
    </svg>
    <figcaption class="fig-note">{{ m.caption }}</figcaption>
  </figure>
</template>
