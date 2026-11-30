<template>
  <PromptFrame
    ref="frameEl"
    class="omp-prompt"
    :title="title"
    :hint="review ? REVIEW_HINT : []"
    @click.capture="onClickCapture"
    @dblclick.capture="onDblClickCapture"
  >
    <!-- several questions: the Claude UI's question tabs (✓ answered, ○ not yet) and a Submit tab -->
    <template v-if="multi" #title>
      <div class="aq-tabs">
        <button
          v-for="(q, i) in questions"
          :key="q.id"
          type="button"
          tabindex="-1"
          :class="['aq-tab', 'omp-aq-tab', { active: !review && i === openIdx, done: q.answered }]"
          :title="q.question"
          @mousedown.prevent
          @click="openQuestion(i)"
        >
          <span :class="['codicon', q.answered ? 'codicon-pass-filled' : 'codicon-circle-large']" />
          <span class="omp-aq-label">{{ q.label }}</span>
        </button>
        <button
          type="button"
          tabindex="-1"
          :class="['aq-tab', { active: review }]"
          @mousedown.prevent
          @click="review = true"
        >
          <span class="codicon codicon-check" />
          Submit
        </button>
      </div>
    </template>
    <template v-if="tag && !multi" #aside>{{ tag }}</template>

    <template v-if="multi">
      <!-- the confirm step: every answer before omp gets them -->
      <div v-if="review" ref="reviewEl" class="omp-review">
        <div class="aq-question">Review your answers</div>
        <div class="aq-review">
          <div v-for="q in questions" :key="q.id" class="aq-review-row">
            <span class="aq-review-q">{{ q.question }}</span>
            <span :class="['aq-review-a', { missing: !q.answered }]">{{ q.answered ? q.answer : 'Not answered' }}</span>
          </div>
        </div>
        <PromptOptions
          :autofocus="false"
          layout="inline"
          :options="REVIEW_OPTIONS"
          @pick="onReviewPick"
          @side="(step) => { if (step < 0) review = false }"
          @cancel="review = false"
        />
      </div>
      <template v-else>
        <TspNode v-if="openNode" :id="openNode.id" />
        <TspNode v-for="id in restIds" :id="id" :key="id" />
      </template>
    </template>
    <TspKids v-else :node="node" :skip="headId" />
  </PromptFrame>
</template>

<script setup lang="ts">
/**
 * omp.ask.card / omp.editor.ask / omp.editor.ask.approval: a question or a tool
 * approval omp waits on, in the Claude UI's prompt frame (PromptFrame). Its option
 * lists look like PromptOptions (pointer, numbers); omp keeps the selection and the
 * keys, a click selects or picks as in omp.
 *
 * Several questions are drawn as the Claude UI's AskUserQuestion: a tab per question
 * (omp's open:<i>), only the open one in the body, and a Submit tab with a review
 * step. omp itself has no review: it submits as soon as the last question is
 * answered (Enter or a click on an option), or on its Submit button. So on the last
 * question those are taken here: an option is only picked (omp's pick:<i>:<j>, which
 * does not advance) and the review opens; its "Submit answers" sends omp's submit.
 * Not taken: the last question's "Other" row (omp asks for the text in a dialog of
 * its own and submits after it) and omp's timeout.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import PromptFrame from '../../components/Permission/PromptFrame.vue';
import PromptOptions, { type PromptOption } from '../../components/Permission/PromptOptions.vue';
import '../../components/Permission/askQuestion.css';
import TspKids from '../TspKids.vue';
import TspNode from '../TspNode.vue';
import type { TspNode as Node } from '../doc';
import { baseRole, plainText } from '../format';
import { composerEditor } from '../mcp';
import { useOmp } from '../context';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const kids = computed(() => props.node.c.map((c) => ctx.doc.get(c)).filter(Boolean) as Node[]);
// the head row (omp.ask.card.head) holds the tag ("ask"); the approval card its title
const head = computed(() => kids.value.find((k) => k.p.role === 'omp.ask.card.head' || k.p.role === 'omp.approval.title'));
const headId = computed(() => head.value?.id ?? null);
function textOf(n: Node | undefined): string {
  if (!n) return '';
  if (n.k === 'text' || n.k === 'shimmer') return plainText(n.p.spans || n.p.text);
  if (n.k === 'md' || n.k === 'doc') return String(n.p.text ?? '');
  return n.c.map((c) => textOf(ctx.doc.get(c))).filter(Boolean).join(' ');
}
const title = computed(() => {
  if (head.value?.p.role === 'omp.approval.title') return textOf(head.value);
  return props.node.p.role === 'omp.editor.ask.approval' ? 'Allow this tool?' : 'Question';
});
const tag = computed(() => (head.value?.p.role === 'omp.ask.card.head' ? textOf(head.value) : ''));

// ---- several questions ----

function find(n: Node | undefined, pred: (x: Node) => boolean, depth = 0): Node | undefined {
  if (!n || depth > 8) return undefined;
  for (const id of n.c) {
    const c = ctx.doc.get(id);
    if (!c) continue;
    if (pred(c)) return c;
    const hit = find(c, pred, depth + 1);
    if (hit) return hit;
  }
  return undefined;
}
function findAll(n: Node | undefined, pred: (x: Node) => boolean, out: Node[] = [], depth = 0): Node[] {
  if (!n || depth > 8) return out;
  for (const id of n.c) {
    const c = ctx.doc.get(id);
    if (!c) continue;
    if (pred(c)) out.push(c);
    findAll(c, pred, out, depth + 1);
  }
  return out;
}
const byRole = (role: string) => (x: Node) => baseRole(x.p.role) === role;

const isAsk = computed(() => baseRole(props.node.p.role) === 'omp.ask.card');
const body = computed(() => kids.value.find(byRole('omp.ask.card.body')));
/** one node per question, in omp's order: the open one (omp.ask.open), the rest folded (omp.ask.fold) */
const qNodes = computed(() => (body.value?.c ?? []).map((id) => ctx.doc.get(id)).filter(Boolean) as Node[]);
const multi = computed(() => isAsk.value && qNodes.value.length > 1);
const openIdx = computed(() => qNodes.value.findIndex(byRole('omp.ask.open')));
const openNode = computed(() => qNodes.value[openIdx.value]);
const lastIdx = computed(() => qNodes.value.length - 1);
/** the card's other rows (omp's skip notice, its Cancel / Note / Submit row) */
const restIds = computed(() => kids.value.filter((k) => k !== head.value && k !== body.value).map((k) => k.id));

interface Question { id: string; label: string; question: string; answer: string; answered: boolean }
/** the "Other…" row: role omp.ask.other(.check) in some omp builds, an omp.ask.option keyed "other" in others */
function isOther(item: Node | undefined): boolean {
  return !!item && (baseRole(item.p.role).startsWith('omp.ask.other') || item.id.endsWith('/other'));
}
function optionText(item: Node): string {
  if (isOther(item)) return 'Other: ' + plainText(item.p.detail).trim();
  return plainText(item.p.label).trim();
}
function questionOf(n: Node): Question {
  if (baseRole(n.p.role) === 'omp.ask.open') {
    const question = textOf(find(n, (x) => ['omp.ask.legend', 'omp.ask.question'].includes(baseRole(x.p.role)))).trim();
    const header = textOf(find(n, byRole('omp.ask.header'))).trim();
    // omp marks a chosen row with tone accent
    const chosen = findAll(n, (x) => x.k === 'item' && x.p.tone === 'accent');
    return { id: n.id, label: header || question, question, answer: chosen.map(optionText).join(', '), answered: chosen.length > 0 };
  }
  const question = textOf(find(n, byRole('omp.ask.fold.question'))).trim();
  const answered = textOf(find(n, byRole('omp.ask.fold.mark'))).trim() === '✓';
  const pills = findAll(n, (x) => baseRole(x.p.role) === 'omp.ask.pill' && !!x.p.on);
  const typed = textOf(find(n, byRole('omp.ask.fold.answer'))).trim();
  const answer = pills.length ? pills.map((x) => String(x.p.title || plainText(x.p.text))).join(', ') : typed;
  return { id: n.id, label: question, question, answer, answered };
}
const questions = computed(() => qNodes.value.map(questionOf));

const review = ref(false);
const reviewEl = ref<HTMLElement>();
const REVIEW_OPTIONS: PromptOption[] = [{ label: 'Submit answers' }, { label: 'Cancel' }];
const REVIEW_HINT = ['↑/↓ to select', 'Enter to confirm', '← or Esc to go back'];

function action(target: Node, act: string): void {
  ctx.event({ ev: 'action', id: target.id, act });
}
function openQuestion(i: number): void {
  review.value = false;
  const n = qNodes.value[i];
  if (n && i !== openIdx.value) action(n, `open:${i}`);
  ctx.focusKeys();
}
/** the card's own Submit / Cancel button (omp's actions), else the card */
function cardAction(act: 'submit' | 'cancel'): void {
  action(find(props.node, (x) => x.p.actions?.click === act) ?? props.node, act);
}
function onReviewPick(index: number): void {
  review.value = false;
  cardAction(index === 0 ? 'submit' : 'cancel');
  ctx.focusKeys();
}
/** picks an option of the last question without omp's advance (which would submit) */
function pickLast(item: Node): void {
  const list = ctx.doc.get(item.parent);
  const at = list ? list.c.indexOf(item.id) : -1;
  if (at >= 0) action(item, `pick:${lastIdx.value}:${at}`);
  review.value = true;
}
const onLast = () => multi.value && !review.value && openIdx.value === lastIdx.value;

function stop(e: Event): void {
  e.preventDefault();
  e.stopPropagation();
}
function nodeAt(e: Event): Node | undefined {
  const el = (e.target as HTMLElement | null)?.closest?.('[data-tsp-id]') as HTMLElement | null;
  return el ? ctx.doc.get(el.dataset.tspId) : undefined;
}
function onClickCapture(e: MouseEvent): void {
  if (!multi.value || review.value) return;
  const n = nodeAt(e);
  if (!n) return;
  if (n.p.actions?.click === 'submit') { stop(e); review.value = true; return; }
  if (onLast() && n.k === 'item' && baseRole(n.p.role) === 'omp.ask.option' && !isOther(n)) { stop(e); pickLast(n); }
}
function onDblClickCapture(e: MouseEvent): void {
  if (!onLast()) return;
  const n = nodeAt(e);
  if (!n || n.k !== 'item') return;
  const role = baseRole(n.p.role);
  if (isOther(n)) return;
  if (role === 'omp.ask.option') { stop(e); pickLast(n); }
  else if (role === 'omp.ask.check') { stop(e); review.value = true; }
}

/** omp has its own dialog open (a note, a custom answer) or text in the input: keys are not the card's */
function keysElsewhere(): boolean {
  const layer = ctx.doc.get('layer');
  if (layer?.c.some((id) => { const n = ctx.doc.get(id); return !!n && !n.p.hidden && n.p.role !== 'omp.autocomplete'; })) return true;
  if (find(ctx.doc.get('dock'), (x) => baseRole(x.p.role).startsWith('omp.editor.ask'))) return true;
  return String(composerEditor(ctx.doc)?.p.text ?? '') !== '';
}
function onKey(e: KeyboardEvent): boolean {
  if (!multi.value || props.node.p.hidden || e.ctrlKey || e.altKey || e.metaKey) return false;
  if (review.value) {
    if (e.key === 'Escape' || e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) { review.value = false; return true; }
    // the review's list (PromptOptions) takes the rest: ↑/↓, Enter, digits
    reviewEl.value?.querySelector('.prompt-options')?.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, shiftKey: e.shiftKey, bubbles: true, cancelable: true }));
    return true;
  }
  if (openIdx.value !== lastIdx.value || keysElsewhere()) return false;
  if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) { review.value = true; return true; }
  if (e.key !== 'Enter' || e.shiftKey) return false;
  const list = find(openNode.value, (x) => x.k === 'list');
  const cur = ctx.doc.get(list?.p.selected);
  if (!cur || isOther(cur)) return false;
  const role = baseRole(cur.p.role);
  if (role === 'omp.ask.option') { pickLast(cur); return true; }
  // multi-select: Enter is "done" (space toggles)
  if (role === 'omp.ask.check') { review.value = true; return true; }
  return false;
}
onMounted(() => ctx.keyHooks.add(onKey));
onBeforeUnmount(() => ctx.keyHooks.delete(onKey));
</script>

<style scoped>
.omp-prompt {
  margin-bottom: 0;
  font-size: 13px;
  line-height: 20px;
}
.omp-prompt :deep([data-role='omp.ask.legend']) {
  font-weight: 500;
}
/* options: PromptOptions rows (pointer on the selected one, numbers) */
.omp-prompt :deep(.k-list) {
  counter-reset: po;
  gap: 0;
}
.omp-prompt :deep(.k-list > .k-item) {
  counter-increment: po;
  align-items: flex-start;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 4px;
  color: var(--cs-fg-74);
  background: transparent;
  white-space: normal;
}
.omp-prompt :deep(.k-list > .k-item::before) {
  content: counter(po) '.';
  width: 24px;
  flex-shrink: 0;
  text-align: right;
  color: var(--cs-fg-36);
  font-size: 11px;
}
.omp-prompt :deep(.k-list > .k-item.sel) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
.omp-prompt :deep(.k-list > .k-item.sel::before) {
  content: '› ' counter(po) '.';
  color: var(--cs-fg);
}
.omp-prompt :deep(.k-item .det) {
  white-space: normal;
}
/* the whole option and the whole answer, never cut: long labels wrap */
.omp-prompt :deep(.k-list > .k-item .lbl) {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
/* an answered question's pills: one full-width row each (as the options above), the
   icon in a fixed column so every answer starts at the same edge */
.omp-prompt :deep([data-role^='omp.ask.pills']) {
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  counter-reset: pp;
}
/* and they read as the open question's rows: no button fill, the chosen answer (omp's
   on) grey as the selected row, the rest muted; one look for both question states */
.omp-prompt :deep(.k-button[data-role^='omp.ask.pill']) {
  height: auto;
  width: 100%;
  box-sizing: border-box;
  justify-content: flex-start;
  align-items: flex-start;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 4px;
  background: transparent;
  color: var(--cs-fg-74);
  font-size: 13px;
  line-height: 20px;
  white-space: normal;
  text-align: left;
  overflow-wrap: anywhere;
}
.omp-prompt :deep(.k-button[data-role^='omp.ask.pill'].cursor-button-secondary-clickable:not(.disabled):hover) {
  background: var(--cs-fg-4, transparent);
  color: var(--cs-fg);
}
.omp-prompt :deep(.k-button[data-role^='omp.ask.pill'].on),
.omp-prompt :deep(.k-button[data-role^='omp.ask.pill'].on:hover) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
/* numbered as the open question's options: "✓ 1." on the chosen answer where the open
   question has "› 1." (omp's check icon gives way to that mark) */
.omp-prompt :deep(.k-button[data-role='omp.ask.pill']) {
  counter-increment: pp;
}
.omp-prompt :deep(.k-button[data-role='omp.ask.pill']::before) {
  content: counter(pp) '.';
  width: 24px;
  flex-shrink: 0;
  text-align: right;
  color: var(--cs-fg-36);
  font-size: 11px;
}
.omp-prompt :deep(.k-button[data-role='omp.ask.pill'].on::before) {
  content: '✓ ' counter(pp) '.';
  color: var(--cs-fg);
}
.omp-prompt :deep(.k-button[data-role='omp.ask.pill'] .omp-icon),
.omp-prompt :deep(.k-button[data-role='omp.ask.pill'] .pill-gap) {
  display: none;
}
.omp-prompt :deep([data-role='omp.actions']) {
  justify-content: flex-end;
}
/* question tabs: omp's question text is the label (no short header), cut to fit */
.omp-aq-tab {
  max-width: 220px;
}
.omp-aq-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.omp-review {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.omp-review .aq-review-q {
  overflow-wrap: anywhere;
}
.omp-review .aq-review-a {
  overflow-wrap: anywhere;
}
</style>
