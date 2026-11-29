<template>
  <div class="omp-btw" :class="{ clickable: !!clickAct }" @click="onClick" @contextmenu="onHold">
    <div class="cp-header">
      <span class="cp-title">Side question<span v-if="question" class="cp-subtitle">{{ question }}</span></span>
      <div class="cp-actions">
        <button
          v-for="t in tools"
          :key="t.id"
          type="button"
          class="cp-action"
          :title="t.title"
          @click.stop="run(t.node, t.act, $event)"
        >
          <span class="codicon" :class="'codicon-' + t.icon" />
        </button>
      </div>
    </div>
    <div class="btw-body">
      <TspNode v-for="id in bodyIds" :id="id" :key="id" />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * omp.btw.note: a /btw side question and its answer, kept in omp's transcript. Drawn
 * like the Claude UI's side-question panel (BtwPanel / CommandPanel): "Side question"
 * with the question muted after it, omp's tools (copy, fold, …) as the panel's
 * action buttons, the answer below. A click is omp's (focus), right-click its menu.
 */
import { computed } from 'vue';
import '../../components/CommandPanel/panel.css';
import TspNode from '../TspNode.vue';
import type { TspNode as Node } from '../doc';
import { useOmp } from '../context';
import { codiconOf, plainText } from '../format';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const kids = computed(() => props.node.c.map((id) => ctx.doc.get(id)).filter((n): n is Node => !!n && !n.p.hidden));
const head = computed(() => kids.value.find((n) => String(n.p.role).startsWith('omp.btw.note.head')));
function under(n: Node | undefined, role: string): Node[] {
  const out: Node[] = [];
  const walk = (x: Node | undefined) => {
    if (!x) return;
    for (const id of x.c) {
      const c = ctx.doc.get(id);
      if (!c) continue;
      if (String(c.p.role).startsWith(role)) out.push(c);
      walk(c);
    }
  };
  walk(n);
  return out;
}
const question = computed(() => {
  const q = under(head.value, 'omp.btw.note.question')[0];
  return q ? plainText(q.p.text ?? q.p.spans).replace(/\s+/g, ' ').trim() : '';
});
const tools = computed(() => under(head.value, 'omp.btw.note.tool').map((t) => ({
  id: t.id,
  node: t,
  act: String(t.p.actions?.click || ''),
  icon: String(t.p.name) === 'x' ? 'fold' : codiconOf(t.p.name) || 'circle',
  title: plainText(t.p.title),
})));
// the head is drawn above; the turns (and anything else omp adds) below
const bodyIds = computed(() => kids.value.filter((n) => n !== head.value).map((n) => n.id));
const clickAct = computed(() => (typeof props.node.p.actions?.click === 'string' ? props.node.p.actions.click : ''));

function run(n: Node, act: string, e: MouseEvent): void {
  if (act) ctx.runAction(n, act, e, e.currentTarget as HTMLElement);
}
function onClick(e: MouseEvent): void {
  if (!clickAct.value) return;
  if ((e.target as HTMLElement).closest('a, button')) return;
  if (window.getSelection()?.toString()) return;
  ctx.runAction(props.node, clickAct.value, e);
}
function onHold(e: MouseEvent): void {
  const hold = props.node.p.actions?.hold;
  if (!Array.isArray(hold) || !hold.length) return;
  e.preventDefault();
  e.stopPropagation();
  ctx.showHold(props.node, hold, e.clientX, e.clientY);
}
</script>

<style scoped>
.omp-btw {
  display: flex;
  flex-direction: column;
  padding: 4px 10px 6px;
  border: 1px solid var(--cs-fg-12);
  border-radius: var(--cs-radius-lg, 8px);
  background: var(--vscode-input-background, transparent);
  font-size: 12px;
  line-height: 16px;
  color: var(--cs-fg);
}
.omp-btw.clickable {
  cursor: default;
}
/* icon-only actions */
.cp-action {
  padding: 2px 4px;
}
.btw-body {
  max-height: 260px;
  overflow-y: auto;
  user-select: text;
  font-size: 13px;
  line-height: 1.5;
  padding: 2px 2px 0;
}
</style>
