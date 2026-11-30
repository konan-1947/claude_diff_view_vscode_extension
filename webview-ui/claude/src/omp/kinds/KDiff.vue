<template>
  <div class="k-diff" :class="{ split, nowrap: p.wrap === false }">
    <div v-if="p.path" class="k-diff-path">{{ p.path }}</div>
    <div class="k-diff-body">
      <template v-if="split">
        <template v-for="(row, i) in splitRows" :key="i">
          <div v-if="row.full != null" class="d-hunk d-full">{{ row.full }}</div>
          <template v-else>
            <div :class="row.old == null ? 'd-empty' : cls(row.old) + ' d-old'"><span v-if="row.old != null && colorOf(row.oldAt)" v-html="colorOf(row.oldAt)" /><template v-else>{{ row.old == null ? ' ' : body(row.old) }}</template></div>
            <div :class="row.neu == null ? 'd-empty' : cls(row.neu) + ' d-new'"><span v-if="row.neu != null && colorOf(row.neuAt)" v-html="colorOf(row.neuAt)" /><template v-else>{{ row.neu == null ? ' ' : body(row.neu) }}</template></div>
          </template>
        </template>
      </template>
      <template v-else>
        <div v-for="(l, i) in lines" :key="i" :class="cls(l)"><span class="d-sign">{{ sign(l) }}</span><span v-if="colorOf(i)" v-html="colorOf(i)" /><template v-else>{{ body(l) }}</template></div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
/** diff: hunks ({oldStart, newStart, lines}) or text; unified, or split (old | new) for mode split */
import { computed, ref, watch } from 'vue';
import type { TspNode } from '../doc';
import { colorizeLines, langOfPath } from '../colorize';

const props = defineProps<{ node: TspNode }>();
const p = computed(() => props.node.p);
const split = computed(() => p.value.mode === 'split');

const lines = computed<string[]>(() => {
  const out: string[] = [];
  if (Array.isArray(p.value.hunks)) {
    for (const h of p.value.hunks) {
      out.push('@@ -' + (h.oldStart ?? '') + ' +' + (h.newStart ?? '') + ' @@');
      for (const l of h.lines || []) out.push(String(l));
    }
  } else if (p.value.text) {
    out.push(...String(p.value.text).split('\n'));
  }
  return out;
});

const cls = (l: string) => (l.startsWith('+') ? 'd-add' : l.startsWith('-') ? 'd-del' : l.startsWith('@@') ? 'd-hunk' : 'd-ctx');
const sign = (l: string) => (l.startsWith('@@') ? '' : l.charAt(0) || ' ');
const body = (l: string) => (l.startsWith('@@') ? l : l.slice(1) || ' ');

interface SplitRow { full?: string; old?: string; neu?: string; oldAt?: number; neuAt?: number }
const splitRows = computed<SplitRow[]>(() => {
  const ls = lines.value;
  const rows: SplitRow[] = [];
  for (let i = 0; i < ls.length;) {
    const l = ls[i];
    if (l.startsWith('@@')) { rows.push({ full: l }); i++; continue; }
    if (l.startsWith('-') || l.startsWith('+')) {
      const dels: number[] = [];
      const adds: number[] = [];
      while (i < ls.length && ls[i].startsWith('-')) dels.push(i++);
      while (i < ls.length && ls[i].startsWith('+')) adds.push(i++);
      for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
        rows.push({
          old: dels[k] != null ? ls[dels[k]] : undefined, oldAt: dels[k],
          neu: adds[k] != null ? ls[adds[k]] : undefined, neuAt: adds[k],
        });
      }
      continue;
    }
    rows.push({ old: l, neu: l, oldAt: i, neuAt: i });
    i++;
  }
  return rows;
});

// colours by the file's language: the code after each +/-/space prefix, @@ lines left alone
const colored = ref<string[] | null>(null);
watch(
  () => [lines.value, p.value.path] as const,
  ([ls, path]) => {
    colored.value = null;
    const lang = langOfPath(path);
    if (!lang || ls.length > 4000) return;
    void colorizeLines(ls.map((l) => (l.startsWith('@@') ? '' : l.slice(1))).join('\n'), lang).then((html) => {
      if (html && ls === lines.value) colored.value = html;
    });
  },
  { immediate: true },
);
function colorOf(i: number | undefined): string {
  if (i == null || !colored.value) return '';
  const l = lines.value[i];
  if (!l || l.startsWith('@@')) return '';
  return colored.value[i] ?? '';
}
</script>

<style scoped>
.k-diff {
  min-width: 0;
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: calc(var(--cs-font-size) - 1px);
  line-height: 18px;
}
.k-diff-path {
  font-family: var(--vscode-font-family);
  font-size: 11px;
  color: var(--cs-fg-52);
  margin-bottom: 2px;
}
.k-diff-body {
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.nowrap .k-diff-body {
  white-space: pre;
  overflow-wrap: normal;
}
/* side by side, a long line wraps inside its own half: unwrapped (omp's wrap: false)
   it ran past its cell over the other side; both halves of a row share the grid
   row, so they stay level */
.split .k-diff-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-content: start;
}
.d-full {
  grid-column: 1 / -1;
}
.d-old {
  border-right: 1px solid var(--cs-fg-12);
}
.d-add, .d-del, .d-ctx, .d-hunk, .d-empty {
  padding: 0 6px;
}
.d-add {
  background: var(--vscode-diffEditor-insertedLineBackground, rgba(46, 160, 67, 0.2));
}
.d-del {
  background: var(--vscode-diffEditor-removedLineBackground, rgba(248, 81, 73, 0.2));
}
.d-hunk {
  color: var(--cs-fg-36);
}
.d-empty {
  background: var(--cs-fg-4);
}
.d-sign {
  display: inline-block;
  width: 1.2ch;
  color: var(--cs-fg-52);
  user-select: none;
}
</style>
