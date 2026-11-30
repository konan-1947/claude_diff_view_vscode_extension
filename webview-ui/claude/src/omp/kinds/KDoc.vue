<template>
  <div class="k-doc" :class="{ editable: canEdit, editing }">
    <!-- editing: omp's own markdown in a text area; Ctrl+Enter sends it (change), Esc drops it -->
    <div v-if="editing" class="k-doc-edit">
      <textarea
        ref="areaEl"
        v-model="draft"
        class="k-doc-area"
        data-omp-keep-focus
        spellcheck="false"
        @keydown="onAreaKey"
        @input="fit"
      />
      <div class="k-doc-bar">
        <span class="k-doc-hint">Ctrl+Enter to save, Esc to cancel</span>
        <Button size="small" variant="secondary" @click="stopEdit">Cancel</Button>
        <Button size="small" variant="primary" @click="saveEdit">Save</Button>
      </div>
    </div>
    <div
      v-else
      ref="viewEl"
      class="k-doc-view"
      :title="canEdit ? 'Double-click to edit' : undefined"
      @dblclick="startEdit"
      @mouseup="onMouseUp"
    >
      <TextBlock :block="block" />
    </div>

    <!-- select text to comment: a button by the selection, then the note -->
    <div v-if="pending" class="k-doc-pop" :style="{ left: pending.x + 'px', top: pending.y + 'px' }" @mousedown.stop>
      <button v-if="!pending.asking" type="button" class="k-doc-pop-btn" @mousedown.prevent @click="askNote">
        <span class="codicon codicon-comment" /> Comment
      </button>
      <input
        v-else
        ref="noteEl"
        v-model="pending.note"
        class="k-doc-note"
        data-omp-keep-focus
        placeholder="Note, Enter to add"
        @keydown="onNoteKey"
      />
    </div>

    <!-- omp's comments on the plan: edit the note (comment), remove (uncomment) -->
    <div v-if="comments.length" class="k-doc-comments">
      <div v-for="c in comments" :key="c.id" class="k-doc-comment">
        <span class="codicon codicon-comment" />
        <span class="k-doc-quote">“{{ c.quote }}”</span>
        <input
          v-if="editingNote === c.id"
          v-model="noteDraft"
          class="k-doc-note"
          data-omp-keep-focus
          @keydown="(e) => onCommentKey(e, c.id)"
          @blur="editingNote = null"
        />
        <span v-else class="k-doc-cnote" title="Click to edit" @click="editNote(c)">{{ c.note }}</span>
        <button type="button" class="k-doc-x" title="Remove comment" @mousedown.prevent @click="uncomment(c.id)">
          <span class="codicon codicon-close" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * doc: a markdown document omp lets the user work on (plan review's omp.plan.doc):
 *   edit: true     double-click edits the markdown; saving sends { ev: 'change', text }
 *   comment: true  selecting text offers a comment: { ev: 'comment', quote, at, note }
 *                  (at: offset of the quote in text); comments: [{ id, quote, at, note }]
 *                  are listed under it, { ev: 'comment', comment, note } edits a note and
 *                  { ev: 'uncomment', comment } removes one
 *   jump: { heading, n }  scroll to the heading-th heading (n changes on every jump)
 * These are omp's own event shapes (its TSP backend turns them into docChange /
 * comment / commentNote / uncomment). Without edit / comment it is read-only markdown.
 */
import { computed, nextTick, ref, watch } from 'vue';
import TextBlock from '../../components/Messages/blocks/TextBlock.vue';
import Button from '../../components/Common/Button.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';

interface DocComment { id: string; quote: string; at: number; note: string }

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const text = computed(() => String(props.node.p.text ?? ''));
const block = computed(() => ({ type: 'text' as const, text: text.value }));
const canEdit = computed(() => !!props.node.p.edit);
const canComment = computed(() => !!props.node.p.comment);
const comments = computed<DocComment[]>(() => (Array.isArray(props.node.p.comments) ? props.node.p.comments : [])
  .filter((c: any) => c && typeof c.id === 'string'));

const viewEl = ref<HTMLElement>();
const areaEl = ref<HTMLTextAreaElement>();
const noteEl = ref<HTMLInputElement>();

// ---- jump ----
watch(() => props.node.p.jump, async (j) => {
  if (!j || typeof j.heading !== 'number') return;
  await nextTick();
  const heads = viewEl.value?.querySelectorAll('h1, h2, h3, h4, h5, h6');
  const el = heads?.[j.heading] as HTMLElement | undefined;
  try { el?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch { /* detached */ }
}, { deep: true });

// ---- edit ----
const editing = ref(false);
const draft = ref('');
function fit(): void {
  const a = areaEl.value;
  if (!a) return;
  a.style.height = 'auto';
  a.style.height = Math.min(a.scrollHeight + 2, 520) + 'px';
}
async function startEdit(): Promise<void> {
  if (!canEdit.value) return;
  window.getSelection()?.removeAllRanges();
  pending.value = null;
  draft.value = text.value;
  editing.value = true;
  await nextTick();
  fit();
  areaEl.value?.focus();
}
function stopEdit(): void {
  editing.value = false;
  ctx.focusKeys();
}
function saveEdit(): void {
  if (draft.value !== text.value) ctx.event({ ev: 'change', id: props.node.id, text: draft.value });
  stopEdit();
}
function onAreaKey(e: KeyboardEvent): void {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); stopEdit(); }
  else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(); }
}

// ---- comment on a selection ----
const pending = ref<{ quote: string; at: number; x: number; y: number; asking: boolean; note: string } | null>(null);

/** where each markdown heading starts in the text (outside code fences), in order */
function headingOffsets(src: string): number[] {
  const out: number[] = [];
  let fence = false;
  let pos = 0;
  for (const line of src.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && /^#{1,6}\s/.test(line)) out.push(pos);
    pos += line.length + 1;
  }
  return out;
}
/** the quote's offset in the text: searched from the heading the selection sits under */
function offsetOf(quote: string, range: Range): number {
  const heads = Array.from(viewEl.value?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? []);
  let under = -1;
  heads.forEach((h, i) => {
    if (h.compareDocumentPosition(range.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING || h.contains(range.startContainer)) under = i;
  });
  const starts = headingOffsets(text.value);
  const from = under >= 0 ? starts[under] ?? 0 : 0;
  const end = under >= 0 && starts[under + 1] !== undefined ? starts[under + 1] : text.value.length;
  const hit = text.value.indexOf(quote, from);
  if (hit >= 0 && hit < end) return hit;
  const anywhere = text.value.indexOf(quote);
  return anywhere >= 0 ? anywhere : from;
}
function onMouseUp(): void {
  if (!canComment.value) return;
  const sel = window.getSelection();
  const quote = String(sel || '').trim();
  if (!sel || !quote || sel.rangeCount === 0 || !viewEl.value?.contains(sel.anchorNode)) { if (!pending.value?.asking) pending.value = null; return; }
  const range = sel.getRangeAt(0);
  const r = range.getBoundingClientRect();
  const box = (viewEl.value.closest('.k-doc') as HTMLElement).getBoundingClientRect();
  pending.value = { quote, at: offsetOf(quote, range), x: Math.max(0, r.left - box.left), y: r.bottom - box.top + 4, asking: false, note: '' };
}
async function askNote(): Promise<void> {
  if (!pending.value) return;
  pending.value.asking = true;
  await nextTick();
  noteEl.value?.focus();
}
function onNoteKey(e: KeyboardEvent): void {
  e.stopPropagation();
  const p = pending.value;
  if (!p) return;
  if (e.key === 'Escape') { e.preventDefault(); pending.value = null; ctx.focusKeys(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    if (p.note.trim()) ctx.event({ ev: 'comment', id: props.node.id, quote: p.quote, at: p.at, note: p.note.trim() });
    pending.value = null;
    window.getSelection()?.removeAllRanges();
    ctx.focusKeys();
  }
}

// ---- existing comments ----
const editingNote = ref<string | null>(null);
const noteDraft = ref('');
async function editNote(c: DocComment): Promise<void> {
  editingNote.value = c.id;
  noteDraft.value = c.note;
  await nextTick();
  (document.activeElement as HTMLElement | null)?.blur?.();
  const el = (viewEl.value?.closest('.k-doc') as HTMLElement | null)?.querySelector('.k-doc-comments .k-doc-note') as HTMLInputElement | null;
  el?.focus();
}
function onCommentKey(e: KeyboardEvent, id: string): void {
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); editingNote.value = null; ctx.focusKeys(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    const note = noteDraft.value.trim();
    // an empty note removes the comment, as omp does
    ctx.event(note ? { ev: 'comment', id: props.node.id, comment: id, note } : { ev: 'uncomment', id: props.node.id, comment: id });
    editingNote.value = null;
    ctx.focusKeys();
  }
}
function uncomment(id: string): void {
  ctx.event({ ev: 'uncomment', id: props.node.id, comment: id });
}
</script>

<style scoped>
.k-doc {
  position: relative;
  min-width: 0;
}
.k-doc.editable .k-doc-view {
  cursor: text;
}
.k-doc-area {
  box-sizing: border-box;
  width: 100%;
  min-height: 160px;
  padding: 8px;
  border: 1px solid var(--vscode-focusBorder);
  border-radius: 6px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 12px;
  line-height: 18px;
  resize: vertical;
  outline: none;
}
.k-doc-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 6px;
}
.k-doc-hint {
  margin-right: auto;
  font-size: 11px;
  color: var(--cs-fg-36);
}
.k-doc-pop {
  position: absolute;
  z-index: 20;
}
.k-doc-pop-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 1px solid var(--cs-fg-20);
  border-radius: 4px;
  background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
  color: var(--cs-fg);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}
.k-doc-note {
  box-sizing: border-box;
  min-width: 240px;
  padding: 3px 6px;
  border: 1px solid var(--vscode-focusBorder);
  border-radius: 4px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.k-doc-comments {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--cs-fg-8);
  font-size: 12px;
}
.k-doc-comment {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.k-doc-comment > .codicon {
  font-size: 12px;
  color: var(--vscode-editorWarning-foreground, var(--cs-fg-52));
}
.k-doc-quote {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--cs-fg-52);
  max-width: 40%;
}
.k-doc-cnote {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--cs-fg);
  cursor: text;
  overflow-wrap: anywhere;
}
.k-doc-x {
  display: inline-flex;
  padding: 1px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--cs-fg-52);
  cursor: pointer;
}
.k-doc-x:hover {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
</style>
