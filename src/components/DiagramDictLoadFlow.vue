<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'

const { isJa } = useI18n()

// Every branch and message was measured with loadUserDictionary() and
// dictionaryWarnings in the bundled WASM; N stands for the line number.
const m = computed(() =>
  isJa()
    ? {
        head: '読み込みは全体を解析してから、エントリ単位で入れる',
        title:
          'ユーザー辞書ソースの読み込みの流れ。解析エラーは何も入れずに失敗し、2 列未満の行と拒否されたエントリは警告つきで飛ばされ、入ったエントリが 0 件なら失敗、1 件以上なら件数を返します。',
        steps: [
          { t: 'ソース全体を解析', d: '入れる前に全行' },
          { t: '短い行', d: '2 列未満の行' },
          { t: '有効な行を展開', d: '活用形の展開' },
          { t: 'エントリごとに追加', d: '例: 表層が 255 バイト超' },
          { t: '入ったエントリは 1 件以上？', d: '展開後の件数' },
        ],
        failParse: { t: '失敗し、何も入らない', d: '旧レイアウト、引用符の誤り、不正な UTF-8、不正な POS' },
        skipRow: { t: '行を飛ばして警告を記録' },
        skipEntry: { t: 'エントリを飛ばして警告を記録' },
        failNone: { t: '失敗' },
        ok: { t: '入った件数を返す', d: '警告は dictionaryWarnings' },
        keep: { t: '既存の辞書はそのまま', d: '成功しても失敗しても' },
        edge: { error: 'エラー', short: '短い行', rejected: '拒否', none: '0 件' },
        caption:
          '失敗した読み込みは、有効な先頭部分も含めて何も入れません。警告は有効な行が 1 つでも入った場合にだけ残り、全行が飛ばされるか拒否されると読み込み自体が失敗します。失敗の枠にある 2 つのメッセージは、順に全行が飛ばされた場合と全エントリが拒否された場合です。',
      }
    : {
        head: 'A load parses the whole source, then installs entry by entry',
        title:
          'Flow of a user dictionary source load. A parse error fails the load and installs nothing; short rows and rejected entries are skipped with a warning; zero installed entries fails the load, otherwise the count is returned.',
        steps: [
          { t: 'Parse the whole source', d: 'all rows, before installing' },
          { t: 'Short rows', d: 'fewer than two fields' },
          { t: 'Expand valid rows', d: 'conjugation expansion' },
          { t: 'Install each entry', d: 'e.g. surface over 255 bytes' },
          { t: 'Any entry installed?', d: 'counted after expansion' },
        ],
        failParse: { t: 'Load fails, nothing installed', d: 'removed layout, bad quoting, invalid UTF-8, bad POS' },
        skipRow: { t: 'Row skipped, warning recorded' },
        skipEntry: { t: 'Entry skipped, warning recorded' },
        failNone: { t: 'Load fails' },
        ok: { t: 'Returns the installed count', d: 'see dictionaryWarnings' },
        keep: { t: 'Earlier dictionaries untouched', d: 'on success and on failure' },
        edge: { error: 'error', short: 'short row', rejected: 'rejected', none: 'none' },
        caption:
          'A failed load installs nothing, not even the valid prefix. Warnings survive only when at least one entry installs; if every row is skipped or every entry rejected, the load itself fails. The two messages in the failure box are the all-rows-skipped and all-entries-rejected cases, in that order.',
      }
)
</script>

<template>
  <figure class="fig">
    <div class="fig-head">{{ m.head }}</div>
    <svg class="fig-svg" role="img" aria-labelledby="fig-dict-load-title" viewBox="0 0 960 688" xmlns="http://www.w3.org/2000/svg">
      <title id="fig-dict-load-title">{{ m.title }}</title>
      <!-- main column -->
      <rect class="fg-box" x="32" y="24" width="256" height="72" rx="8" />
      <text class="fg-t" x="48" y="52">{{ m.steps[0].t }}</text>
      <text class="fg-s" x="48" y="76">{{ m.steps[0].d }}</text>
      <rect class="fg-box" x="32" y="136" width="256" height="72" rx="8" />
      <text class="fg-t" x="48" y="164">{{ m.steps[1].t }}</text>
      <text class="fg-s" x="48" y="188">{{ m.steps[1].d }}</text>
      <rect class="fg-box" x="32" y="248" width="256" height="72" rx="8" />
      <text class="fg-t" x="48" y="276">{{ m.steps[2].t }}</text>
      <text class="fg-s" x="48" y="300">{{ m.steps[2].d }}</text>
      <rect class="fg-box" x="32" y="360" width="256" height="72" rx="8" />
      <text class="fg-t" x="48" y="388">{{ m.steps[3].t }}</text>
      <text class="fg-s" x="48" y="412">{{ m.steps[3].d }}</text>
      <rect class="fg-box fg-box--accent" x="32" y="472" width="256" height="72" rx="8" />
      <text class="fg-t" x="48" y="500">{{ m.steps[4].t }}</text>
      <text class="fg-s" x="48" y="524">{{ m.steps[4].d }}</text>
      <!-- down the main column -->
      <path class="fg-edge" d="M160 96V136" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M160 208V248" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M160 320V360" marker-end="url(#fg-a)" />
      <path class="fg-edge" d="M160 432V472" marker-end="url(#fg-a)" />
      <path class="fg-edge fg-edge--accent" d="M160 544V584" marker-end="url(#fg-ac)" />
      <text class="fg-s" x="172" y="570">≥ 1</text>
      <!-- exits to the right -->
      <path class="fg-edge fg-edge--danger" d="M288 60H424" marker-end="url(#fg-ad)" />
      <text class="fg-s fg-danger" x="356" y="50" text-anchor="middle">{{ m.edge.error }}</text>
      <rect class="fg-box fg-box--danger" x="424" y="24" width="504" height="72" rx="8" />
      <text class="fg-t" x="440" y="52">{{ m.failParse.t }}</text>
      <text class="fg-s" x="440" y="76">{{ m.failParse.d }}</text>
      <path class="fg-edge fg-edge--muted" d="M288 172H424" marker-end="url(#fg-am)" />
      <text class="fg-s" x="356" y="162" text-anchor="middle">{{ m.edge.short }}</text>
      <rect class="fg-box fg-box--warn" x="424" y="136" width="504" height="72" rx="8" />
      <text class="fg-t" x="440" y="164">{{ m.skipRow.t }}</text>
      <text class="fg-mxs" x="440" y="188">Skipped dictionary record at line N: missing POS field</text>
      <path class="fg-edge fg-edge--muted" d="M288 396H424" marker-end="url(#fg-am)" />
      <text class="fg-s" x="356" y="386" text-anchor="middle">{{ m.edge.rejected }}</text>
      <rect class="fg-box fg-box--warn" x="424" y="360" width="504" height="72" rx="8" />
      <text class="fg-t" x="440" y="388">{{ m.skipEntry.t }}</text>
      <text class="fg-mxs" x="440" y="412">Skipped N invalid dictionary entries</text>
      <path class="fg-edge fg-edge--danger" d="M288 508H424" marker-end="url(#fg-ad)" />
      <text class="fg-s fg-danger" x="356" y="498" text-anchor="middle">{{ m.edge.none }}</text>
      <rect class="fg-box fg-box--danger" x="424" y="460" width="504" height="96" rx="8" />
      <text class="fg-t" x="440" y="488">{{ m.failNone.t }}</text>
      <text class="fg-mxs" x="440" y="512">Dictionary source contains no loadable entries</text>
      <text class="fg-mxs" x="440" y="536">Dictionary source contains no valid UTF-8 entries</text>
      <!-- outcomes -->
      <rect class="fg-box fg-box--ok" x="32" y="584" width="256" height="72" rx="8" />
      <text class="fg-t" x="48" y="612">{{ m.ok.t }}</text>
      <text class="fg-s" x="48" y="636">{{ m.ok.d }}</text>
      <rect class="fg-box fg-box--muted" x="424" y="584" width="504" height="72" rx="8" />
      <text class="fg-t" x="440" y="612">{{ m.keep.t }}</text>
      <text class="fg-s" x="440" y="636">{{ m.keep.d }}</text>
    </svg>
    <figcaption class="fig-note">{{ m.caption }}</figcaption>
  </figure>
</template>
