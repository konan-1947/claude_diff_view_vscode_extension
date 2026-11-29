<template>
  <div class="k-code" :class="['is-' + node.k, { numbered: numbers }]">
    <div v-if="node.k === 'code' && p.path" class="k-code-path">{{ p.path }}</div>
    <pre
      ref="pre"
      class="k-pre"
      :class="{ clipped: clipLines && !open }"
      :style="clipStyle"
      :title="clipLines && !open ? 'Click to show all' : undefined"
      @click="clipLines && (open = !open)"
    ><template v-if="node.k === 'shell' && shellRows.length"><template v-for="(row, r) in shellRows" :key="r"><template v-if="r">{{ '\n' }}</template><template v-if="row.depth">{{ '  '.repeat(row.depth) }}</template><span v-for="(seg, s) in row.segments" :key="s" :class="'sh-' + (seg.style || 'text')">{{ seg.text }}</span></template></template><template v-else-if="ansiSegs"><span v-for="(seg, i) in ansiSegs" :key="i" :style="seg.style">{{ seg.text }}</span></template><template v-else-if="colored"><span v-for="(html, i) in colored" :key="i" class="ln" :data-n="numbers ? i + 1 : undefined" v-html="html + '\n'" /></template><template v-else-if="numbers"><span v-for="(line, i) in lines" :key="i" class="ln" :data-n="i + 1">{{ line + '\n' }}</span></template><template v-else>{{ text }}</template></pre>
  </div>
</template>

<script setup lang="ts">
/**
 * code / ansi / rows / shell: monospace blocks. code gets Monaco colours from the
 * terminal webview (colorize.ts), ansi its SGR colours, shell omp's parsed command
 * segments. preview.lines clips to that many lines (click shows all); ansi.follow
 * keeps a growing output at its end.
 */
import { computed, nextTick, ref, watch } from 'vue';
import type { TspNode } from '../doc';
import { parseAnsi } from '../ansi';
import { colorizeLines, langOfPath } from '../colorize';

const props = defineProps<{ node: TspNode }>();
const p = computed(() => props.node.p);
const pre = ref<HTMLElement>();
const open = ref(false);

const text = computed(() => {
  if (props.node.k === 'rows') {
    const lines = Array.isArray(p.value.lines) ? p.value.lines : Array.isArray(p.value.rows) ? p.value.rows : [String(p.value.text ?? '')];
    return lines.join('\n');
  }
  return String(p.value.text ?? '');
});
const lines = computed(() => text.value.replace(/\n$/, '').split('\n'));
const numbers = computed(() => props.node.k === 'code' && !!p.value.numbers);
const ansiSegs = computed(() => (props.node.k === 'ansi' || props.node.k === 'rows' ? parseAnsi(text.value) : null));
const shellRows = computed<any[]>(() => {
  const pres = p.value.presentation || {};
  return Array.isArray(pres.rows) ? pres.rows : [];
});

const clipLines = computed(() => (p.value.preview && p.value.preview.lines ? Number(p.value.preview.lines) : 0));
const clipStyle = computed(() => {
  const s: Record<string, string> = {};
  if (clipLines.value && !open.value) s.maxHeight = 'calc(' + clipLines.value + ' * 18px + 8px)';
  if (numbers.value) s['--gutter'] = String(String(lines.value.length).length + 1) + 'ch';
  return s;
});

const colored = ref<string[] | null>(null);
watch(
  () => [text.value, p.value.lang, p.value.path, props.node.k] as const,
  ([t, lang, path, k]) => {
    colored.value = null;
    if (k !== 'code') return;
    const id = String(lang || langOfPath(path) || '');
    if (!id) return;
    const want = t;
    void colorizeLines(t.replace(/\n$/, ''), id).then((html) => {
      if (html && want === text.value) colored.value = html;
    });
  },
  { immediate: true },
);

watch(
  () => text.value,
  async () => {
    if (!p.value.follow) return;
    await nextTick();
    if (pre.value) pre.value.scrollTop = pre.value.scrollHeight;
  },
  { immediate: true },
);
</script>

<style scoped>
.k-code {
  min-width: 0;
}
.k-code-path {
  font-size: 11px;
  color: var(--cs-fg-52);
  margin-bottom: 2px;
}
.k-pre {
  margin: 0;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--vscode-textCodeBlock-background, var(--cs-fg-4));
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: calc(var(--cs-font-size) - 1px);
  line-height: 18px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow: auto;
}
.is-ansi .k-pre,
.is-rows .k-pre {
  background: transparent;
  padding: 2px 0;
}
.clipped {
  overflow: hidden;
  cursor: pointer;
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
}
.ln {
  display: inline;
}
.numbered .ln {
  display: block;
  padding-left: calc(var(--gutter, 3ch) + 8px);
  position: relative;
}
.numbered .ln::before {
  content: attr(data-n);
  position: absolute;
  left: 0;
  width: var(--gutter, 3ch);
  text-align: right;
  color: var(--cs-fg-36);
}
.sh-cmd, .sh-command { color: var(--vscode-symbolIcon-functionForeground, var(--vscode-textLink-foreground)); }
.sh-arg, .sh-text { color: inherit; }
.sh-flag, .sh-option { color: var(--vscode-symbolIcon-keywordForeground, var(--cs-fg-74)); }
.sh-str, .sh-string { color: var(--vscode-debugTokenExpression-string, #ce9178); }
.sh-op, .sh-operator, .sh-pipe { color: var(--cs-fg-52); }
.sh-var, .sh-variable { color: var(--vscode-debugTokenExpression-name, #9cdcfe); }
.sh-comment { color: var(--cs-fg-36); font-style: italic; }
</style>
