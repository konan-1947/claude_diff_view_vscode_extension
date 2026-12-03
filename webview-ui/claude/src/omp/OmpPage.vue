<template>
  <div
    ref="pageEl"
    class="omp-page"
    :class="{ 'is-empty': empty && !compact, 'welcome-compact': empty && compact, 'has-app': hasApp, 'has-overlay-page': overlayPage }"
    :style="{ '--omp-dock-h': dockH + 'px' }"
    @click.capture="onLinkClick"
    @dragover.prevent
    @drop.prevent="onDrop"
    @mouseup="onMouseUp"
  >
    <div ref="mainEl" class="omp-main">
      <div ref="transcriptEl" class="omp-transcript">
        <div
          v-for="id in mainIds"
          :key="id"
          class="omp-row"
          :class="{ 'is-user': doc.get(id)?.p.role === 'omp.user', 'is-app': isApp(id) }"
        >
          <TspNode :id="id" />
        </div>
      </div>
      <div ref="dockEl" class="omp-dock" :class="{ 'has-panel': panelIds.length > 0 || mcp.open }">
        <button v-if="newBelow" type="button" class="new-below" title="Scroll to the latest message" @click="followLatest">
          <span class="codicon codicon-arrow-down" />
          <span>New messages</span>
        </button>
        <TspNode v-for="id in dockIds" :id="id" :key="id" />
        <!-- omp's pickers: in the input's frame, in place of the composer (the Claude UI's command panels) -->
        <div v-if="panelIds.length || mcp.open" class="full-input-box omp-panel">
          <OmpMcpPanel
            v-if="mcp.open"
            ref="mcpPanel"
            :servers="mcp.servers"
            :loading="mcp.loading"
            :working="mcp.working"
            :error="mcp.error"
            @close="closeMcp"
            @run="mcpAction"
            @add="mcpAdd"
          />
          <TspNode v-for="id in panelIds" :id="id" :key="id" />
        </div>
      </div>
      <TspNode v-for="id in pageIds" :id="id" :key="id" />
      <div class="omp-layer" :class="{ 'has-content': floatIds.length > 0 }">
        <TspNode v-for="id in floatIds" :id="id" :key="id" />
      </div>
    </div>

    <textarea
      ref="keysEl"
      class="omp-keys"
      aria-label="omp input"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
    />

    <div v-if="hold" ref="holdEl" class="omp-hold" :style="{ left: hold.x + 'px', top: hold.y + 'px' }" @mousedown.stop>
      <div
        v-for="it in hold.items"
        :key="it.id"
        class="omp-hold-item"
        :class="{ off: !!it.disabled }"
        @click.stop="pickHold(it)"
      >
        <OmpIcon v-if="it.icon" :name="it.icon" />
        <Spans :value="it.label || it.id" />
      </div>
    </div>

    <div v-if="doc.exited.value != null" class="omp-exited">
      <span>omp exited ({{ doc.exited.value }}).</span>
      <Button variant="primary" size="small" @click="restart">Restart</Button>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * OMP2 UI page: omp's own TUI (every command, picker, settings sheet, question and
 * status line is omp's) drawn with the Claude UI's components and look. The host
 * engine (src/omp2/tspEngine.ts) holds the TSP document; this page mirrors it
 * (doc.ts), sends keys to omp's PTY and pointer actions back as TSP events.
 * Regions: main = the transcript, dock = composer and HUD, layer = pickers and
 * overlays above the input.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue';
import TspNode from './TspNode.vue';
import Spans from './Spans.vue';
import OmpIcon from './OmpIcon.vue';
import Button from '../components/Common/Button.vue';
import OmpMcpPanel from './OmpMcpPanel.vue';
import { composerEditor, isMcpReport, nodeText, parseMcpReport, replaceInput, type OmpMcpServer } from './mcp';
import { TspDoc, type TspNode as Node } from './doc';
import { onDown, sendUp } from './bridge';
import { OmpKey, mods, type HoldItem, type OmpContext } from './context';
import { attachKeySink, bracketed, readImage } from './keys';
import { useFollow } from './useFollow';
import { baseRole } from './format';
import { stackHeight, useCompactWelcome } from '../composables/useCompactWelcome';
import { installLinkHandler } from '../utils/linkHandler';
import './omp.css';

const doc = new TspDoc();
const pageEl = ref<HTMLElement>();
const mainEl = ref<HTMLElement>();
const transcriptEl = ref<HTMLElement>();
const dockEl = ref<HTMLElement>();
const keysEl = ref<HTMLTextAreaElement>();
const holdEl = ref<HTMLElement>();
const dockH = ref(90);
/** the /mcp panel (see "/mcp:" below) */
const mcp = reactive({
  open: false,
  loading: false,
  servers: [] as OmpMcpServer[],
  working: null as string | null,
  error: '',
});

const mainIds = computed(() => doc.get('main')?.c ?? []);
const dockIds = computed(() => doc.get('dock')?.c ?? []);
// (omp's /mcp list report is never drawn: the MCP panel shows it, see below)
const layerIds = computed(() => (doc.get('layer')?.c ?? []).filter((id) => !doc.get(id)?.p.hidden && !isMcpReport(doc.get(id))));
/**
 * pickers go in the dock, in the input's frame; omp's settings (prefs) take the whole
 * chat area, as the Claude UI's Settings page; the rest of the layer floats above the input
 */
/** shown as a page over the whole chat area: omp's settings (prefs) and its plan review */
function isPage(id: string): boolean {
  const n = doc.get(id);
  return !!n && (n.k === 'prefs' || (n.k === 'overlay' && baseRole(n.p.role) === 'omp.overlay.planReview'));
}
function inPanel(id: string): boolean {
  const n = doc.get(id);
  if (!n || isPage(id)) return false;
  if (n.k === 'picker') return true;
  // a centred / modal dialog (an anchored one is a menu over the input)
  return n.k === 'overlay' && !(n.p.anchor && typeof n.p.anchor === 'object');
}
const panelIds = computed(() => layerIds.value.filter(inPanel));
const pageIds = computed(() => layerIds.value.filter(isPage));
/** a page that is a dialog (plan review): the chat under it is hidden */
const overlayPage = computed(() => pageIds.value.some((id) => doc.get(id)?.k === 'overlay'));
const floatIds = computed(() => layerIds.value.filter((id) => !inPanel(id) && !isPage(id)));
// no prompt yet: the input sits in the middle, the welcome above it (as the Claude UI's empty chat)
/** An app (omp's /git) is the main region's whole content: it fills the chat area */
function isApp(id: string): boolean {
  const n = doc.get(id);
  if (!n) return false;
  if (String(n.p.role || '').startsWith('omp.app.')) return true;
  // omp may wrap the app in a plain column
  return n.c.length === 1 && String(doc.get(n.c[0])?.p.role || '').startsWith('omp.app.');
}
const hasApp = computed(() => mainIds.value.some(isApp));
// (not while the settings sheet or a floating overlay is open, nor with an app; a picker in the
// input's frame keeps it, drawn compact)
// (the / @ completion does not count: it is a menu over the input, as in the Claude UI)
// (and nothing but the welcome, spacers and notices in the transcript: a !command's card counts)
function welcomeish(id: string): boolean {
  const n = doc.get(id);
  if (!n) return true;
  const role = String(n.p.role || '');
  return n.k === 'spacer' || role.startsWith('omp.welcome') || role.startsWith('omp.notice') || (!role && !n.c.length);
}
const empty = computed(() => !hasApp.value && !pageIds.value.length
  && !floatIds.value.some((id) => doc.get(id)?.p.role !== 'omp.autocomplete')
  && mainIds.value.every(welcomeish));

// the welcome: full (the half split above) or compact (a small header at the top, the
// input at the bottom), compact while a picker sits in the input's frame or the full
// split does not fit: the welcome over the middle, the dock under it
const { compact } = useCompactWelcome({
  active: () => empty.value,
  force: () => panelIds.value.length > 0 || mcp.open,
  welcomeHeight: () => stackHeight(transcriptEl.value) + 10,
  fits: (welcome, slack) => {
    const half = (mainEl.value?.clientHeight ?? 0) / 2;
    return welcome + slack <= half && stackHeight(dockEl.value) + 10 + slack <= half;
  },
  observe: () => {
    void mainIds.value.length; void dockIds.value.length;
    return [mainEl.value, ...Array.from(transcriptEl.value?.children ?? []), ...Array.from(dockEl.value?.children ?? [])];
  },
});

const { newBelow, followLatest, page } = useFollow(transcriptEl);

function send(data: string): void {
  if (doc.exited.value != null || !data) return;
  sendUp({ type: 'input', data });
}
function event(ev: Record<string, unknown>): void {
  if (doc.exited.value != null || typeof ev.ev !== 'string') return;
  sendUp({ type: 'tspEvent', event: ev });
}
function open(href: string): void {
  if (href) sendUp({ type: 'open', href });
}
function focusKeys(): void {
  try { keysEl.value?.focus({ preventScroll: true }); } catch { /* detached */ }
}
function toggle(n: Node): void {
  const collapsed = !n.p.collapsed;
  doc.setProp(n.id, 'collapsed', collapsed);
  const ev: Record<string, unknown> = { ev: 'toggle', id: n.id, collapsed };
  if (n.p.key) ev.key = n.p.key;
  event(ev);
}
function runAction(n: Node, act: string, e?: MouseEvent, el?: HTMLElement | null): void {
  if (act === 'toggle') { toggle(n); return; }
  if (act === 'copy') {
    const target = el ?? pageEl.value?.querySelector('[data-tsp-id="' + CSS.escape(n.id) + '"]');
    void navigator.clipboard.writeText((target as HTMLElement | null)?.innerText || '').catch(() => {});
    return;
  }
  if (act === 'open') { if (n.p.href) open(String(n.p.href)); return; }
  if (act === 'zoom') return;
  if (act === 'submit' && bareMcp()) { openMcp(); return; }
  if (act === 'select' || act === 'activate') { event({ ev: act, id: n.id, item: n.id }); return; }
  const eq = act.indexOf('=');
  const ev: Record<string, unknown> = { ev: 'action', id: n.id, act: eq >= 0 ? act.slice(0, eq) : act };
  if (eq >= 0) ev.value = act.slice(eq + 1);
  const m = mods(e);
  if (m) ev.mods = m;
  event(ev);
}

// right-click menu of p.actions.hold
const hold = ref<{ node: Node; items: HoldItem[]; x: number; y: number } | null>(null);
function showHold(n: Node, items: HoldItem[], x: number, y: number): void {
  const box = pageEl.value?.getBoundingClientRect();
  hold.value = { node: n, items: items.filter((it) => it && it.id), x: x - (box?.left ?? 0), y: y - (box?.top ?? 0) };
  void nextTick(() => {
    // keep it inside the view
    const el = holdEl.value;
    if (!el || !box || !hold.value) return;
    const r = el.getBoundingClientRect();
    if (r.right > box.right) hold.value.x = Math.max(4, box.width - r.width - 4);
    if (r.bottom > box.bottom) hold.value.y = Math.max(4, box.height - r.height - 4);
  });
}
function pickHold(it: HoldItem): void {
  const h = hold.value;
  hold.value = null;
  if (h && !it.disabled) runAction(h.node, it.id, undefined, pageEl.value?.querySelector('[data-tsp-id="' + CSS.escape(h.node.id) + '"]') as HTMLElement | null);
}
const closeHold = () => { hold.value = null; };
const holdKey = (e: KeyboardEvent) => {
  if (hold.value && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); hold.value = null; }
};

const keyHooks = new Set<(e: KeyboardEvent) => boolean>();
const ctx: OmpContext = { doc, event, send, open, toggle, runAction, showHold, focusKeys, keyHooks };
provide(OmpKey, ctx);

// links (spans with href, tool targets): the host opens files in the editor, URLs outside
function onLinkClick(e: MouseEvent): void {
  const a = (e.target as HTMLElement | null)?.closest?.('[data-href]') as HTMLElement | null;
  if (!a) return;
  e.preventDefault();
  e.stopPropagation();
  open(a.dataset.href || '');
}

// drop: image files through the host (omp attaches them); other files become omp
// @mentions - by their path when the drop names one (explorer, file manager), else
// the host saves the file first (as the TUI, which only ever gets a path)
function onDrop(e: DragEvent): void {
  const dt = e.dataTransfer;
  if (!dt) return;
  const dropped = Array.from(dt.files || []);
  const images = dropped.filter((f) => /^image\//.test(f.type));
  images.forEach((f) => readImage(f, (mime, data) => sendUp({ type: 'image', mime, data })));
  const imageNames = new Set(images.map((f) => f.name));
  const uris = (dt.getData('text/uri-list') || '').split(/\r?\n/).filter((u) => u && !u.startsWith('#'));
  const paths = uris.filter((u) => u.startsWith('file:')).map((u) => {
    try { return decodeURIComponent(new URL(u).pathname); } catch { return ''; }
  }).filter((p) => p && !imageNames.has(p.split(/[\\/]/).pop() || ''));
  if (paths.length) sendUp({ type: 'dropFiles', paths });
  else if (dropped.length) {
    dropped.filter((f) => !imageNames.has(f.name))
      .forEach((f) => readImage(f, (_mime, data) => sendUp({ type: 'file', name: f.name, data })));
  } else if (!images.length) {
    const text = uris.length ? uris.join(' ') : dt.getData('text/plain');
    if (text) send(bracketed(text));
  }
  focusKeys();
}

// keep a text selection (to copy); otherwise give the keys back to omp
function onMouseUp(e: MouseEvent): void {
  if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]:not([contenteditable="false"]), .command-panel')) return;
  if (!String(window.getSelection() || '')) focusKeys();
}

function restart(): void {
  doc.exited.value = null;
  sendUp({ type: 'restart' });
  focusKeys();
}

// /mcp: omp has no MCP picker (a bare /mcp prints its help), so a bare /mcp runs
// `/mcp list` and its report (never drawn, see layerIds) fills the Claude UI's MCP
// panel; the panel's actions type omp's own /mcp commands and list again once omp
// has answered in the transcript. A `/mcp list` typed by hand opens the panel too.
const mcpPanel = ref<InstanceType<typeof OmpMcpPanel>>();
/** an action waiting for omp's answer: the transcript rows that were there before it */
let mcpPending: { name: string; before: Set<string> } | null = null;
let mcpTimer: ReturnType<typeof setTimeout> | undefined;
let mcpSettle: ReturnType<typeof setTimeout> | undefined;
/** report nodes already read (omp reuses the id, a new report is a new node) */
const mcpSeen = new WeakSet<Node>();

/** the composer holds just /mcp and nothing else is open over it */
function bareMcp(): boolean {
  if (doc.exited.value != null || panelIds.value.length || pageIds.value.length) return false;
  return String(composerEditor(doc)?.p.text ?? '').trim().toLowerCase() === '/mcp';
}
function mcpList(): void {
  mcp.loading = true;
  send(replaceInput(doc, '/mcp list'));
}
function openMcp(): void {
  mcp.open = true;
  mcp.error = '';
  mcpList();
}
function closeMcp(): void {
  mcp.open = false;
  mcpPending = null;
  clearTimeout(mcpTimer);
  clearTimeout(mcpSettle);
  mcp.working = null;
  focusKeys();
}
function mcpAction(action: 'reconnect' | 'enable' | 'disable', name: string): void {
  mcp.working = name;
  mcp.error = '';
  mcpPending = { name, before: new Set(mainIds.value) };
  send(replaceInput(doc, `/mcp ${action} ${name}`));
  // omp always answers in the transcript; if it does not, list again anyway
  clearTimeout(mcpTimer);
  mcpTimer = setTimeout(mcpDone, 30000);
}
function mcpDone(): void {
  mcpPending = null;
  clearTimeout(mcpTimer);
  clearTimeout(mcpSettle);
  mcpList();
}
/** omp's wizard (/mcp add) asks in its own dialogs */
function mcpAdd(): void {
  closeMcp();
  send(replaceInput(doc, '/mcp add'));
}

// omp's report came: read it, close it in omp (Esc), show it in the panel
watch(() => doc.get('layer')?.c, (ids) => {
  for (const id of ids ?? []) {
    const n = doc.get(id);
    if (!n || !isMcpReport(n) || mcpSeen.has(n)) continue;
    mcpSeen.add(n);
    const asked = mcp.loading;
    mcp.servers = parseMcpReport(doc, n);
    mcp.loading = false;
    mcp.working = null;
    // typed by hand: open the panel; asked for but closed meanwhile (Esc): stay closed
    if (!asked) mcp.open = true;
    send('\x1b');
  }
}, { immediate: true });

// an action's answer: a new transcript row naming the server (not omp's "Reconnecting…"
// line); an error notice is shown in the panel. Rows that come close together (enable
// writes a warning, then its result) are waited for.
watch(mainIds, (ids) => {
  const pend = mcpPending;
  if (!pend) return;
  for (const id of ids) {
    if (pend.before.has(id)) continue;
    pend.before.add(id);
    const n = doc.get(id);
    const text = nodeText(doc, n).replace(/\s+/g, ' ').trim();
    if (!text.includes('"' + pend.name + '"') || /Reconnecting to/.test(text)) continue;
    if (/^omp\.(notice\.)?error/.test(String(n?.p.role || ''))) mcp.error = text;
    clearTimeout(mcpSettle);
    mcpSettle = setTimeout(mcpDone, 400);
  }
});

// reveal: omp moved its selection to a node (a picker row, a question): bring it into view
watch(doc.reveal, async (r) => {
  if (!r) return;
  await nextTick();
  const el = pageEl.value?.querySelector('[data-tsp-id="' + CSS.escape(r.id) + '"]');
  try { el?.scrollIntoView({ block: 'nearest' }); } catch { /* detached */ }
});

let offDown: (() => void) | undefined;
let offKeys: (() => void) | undefined;
let offLinks: (() => void) | undefined;
let dockObserver: ResizeObserver | undefined;
// back to the window: the MCP panel, a field of the page being typed in (data-omp-keep-focus), else omp
let lastField: HTMLElement | null = null;
const onFocusIn = (e: FocusEvent) => {
  const t = e.target as HTMLElement | null;
  lastField = t?.hasAttribute?.('data-omp-keep-focus') ? t : null;
};
const onWindowFocus = () => {
  if (mcp.open) { mcpPanel.value?.focus(); return; }
  if (lastField?.isConnected) { lastField.focus(); return; }
  focusKeys();
};

onMounted(() => {
  offDown = onDown((msg) => doc.apply(msg));
  if (keysEl.value) {
    offKeys = attachKeySink(keysEl.value, {
      send,
      image: (mime, data) => sendUp({ type: 'image', mime, data }),
      file: (name, data) => sendUp({ type: 'file', name, data }),
      paths: (paths) => sendUp({ type: 'dropFiles', paths }),
      osClipboard: () => sendUp({ type: 'pasteClipboard' }),
      focusChanged: (focused) => sendUp({ type: 'focus', focused }),
      page: (dir) => {
        if (layerIds.value.length) return false; // PageUp/Down page omp's list
        page(dir);
        return true;
      },
      intercept: (e) => {
        for (const hook of keyHooks) if (hook(e)) return true;
        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !bareMcp()) return false;
        openMcp();
        return true;
      },
    });
  }
  // markdown links rendered by TextBlock (no data-href): files to the editor, URLs outside
  offLinks = installLinkHandler({
    openURL: (url) => open(url),
    openFile: (path, location) => open('file://' + (path.startsWith('/') ? '' : '/') + path + (location?.startLine ? '#L' + location.startLine : '')),
  });
  if (dockEl.value) {
    dockObserver = new ResizeObserver(() => { dockH.value = dockEl.value?.offsetHeight ?? 90; });
    dockObserver.observe(dockEl.value);
  }
  window.addEventListener('focus', onWindowFocus);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('mousedown', closeHold);
  document.addEventListener('keydown', holdKey, true);
  // the parent counts the frame as started once it hears from it (claudeFrame.js)
  sendUp({ type: 'hello' });
  focusKeys();
});

onBeforeUnmount(() => {
  clearTimeout(mcpTimer);
  clearTimeout(mcpSettle);
  offDown?.();
  offKeys?.();
  offLinks?.();
  dockObserver?.disconnect();
  window.removeEventListener('focus', onWindowFocus);
  document.removeEventListener('focusin', onFocusIn);
  document.removeEventListener('mousedown', closeHold);
  document.removeEventListener('keydown', holdKey, true);
});
</script>

<style scoped>
.omp-page {
  --omp-pad-x: max(var(--cs-edge), calc((100% - var(--cs-column-max)) / 2 + var(--cs-edge)));
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  font-size: var(--cs-font-size);
  line-height: var(--cs-line-height);
  color: var(--vscode-foreground);
  container-type: size;
}
.omp-main {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}
.omp-transcript {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  gap: var(--cs-row-gap);
  --cs-transcript-fade: 28px;
  padding: 10px 0 var(--cs-transcript-fade);
  scrollbar-gutter: stable;
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - var(--cs-transcript-fade)), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - var(--cs-transcript-fade)), transparent);
}
/* one centred column (Agent-mode main panel); rows inset like the Claude UI's turn rows */
.omp-row {
  flex-shrink: 0;
  width: 100%;
  max-width: var(--cs-column-max);
  margin-inline: auto;
  box-sizing: border-box;
  padding: 0 calc(var(--cs-edge) + var(--cs-row-inset));
  display: flex;
  flex-direction: column;
  min-width: 0;
}
/* an app (/git) takes the whole area: full width, the transcript's height, no fade */
.has-app .omp-transcript {
  overflow: hidden;
  -webkit-mask-image: none;
  mask-image: none;
  padding-bottom: 10px;
}
.has-app .omp-row:not(.is-app) {
  display: none;
}
.omp-row.is-app {
  flex: 1 1 auto;
  min-height: 0;
  max-width: none;
  padding: 0 var(--cs-edge);
}
.omp-row.is-app > :deep(*) {
  flex: 1 1 auto;
  min-height: 0;
}
/* the user bubble has its own edge padding (UserMessage) */
.omp-row.is-user {
  padding: 0;
}
/* an empty row (an assistant column before its text arrives) takes no gap of its own */
.omp-row:empty,
.omp-row:has(> .omp-assistant:empty) {
  display: none;
}
/* rows bring no gutter of their own here (the row already insets them), as in TurnView */
.omp-row :deep(.text-block) {
  padding: 0;
}
.omp-row :deep(.thinking-block) {
  margin: 0;
}
.omp-dock {
  position: relative;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  max-width: var(--cs-column-max);
  margin-inline: auto;
  box-sizing: border-box;
  padding: 0 calc(var(--cs-edge) + 8px) 10px var(--cs-edge);
}
.omp-dock > :deep(*) {
  flex-shrink: 0;
}
/* a picker open: it takes the composer's place, in the same frame */
.omp-dock.has-panel :deep([data-role='omp.editor']) {
  display: none;
}
.omp-panel {
  gap: 0;
  padding-top: 4px;
  padding-bottom: 6px;
}
.is-empty .omp-transcript {
  flex: 1 1 0;
  justify-content: flex-end;
  -webkit-mask-image: none;
  mask-image: none;
}
.is-empty .omp-dock {
  flex: 1 1 0;
  justify-content: flex-start;
}
/* compact welcome: the usual layout (input at the bottom), the welcome as a small
   header at the top left, as the Claude Code TUI */
.welcome-compact .omp-transcript {
  gap: 6px;
  padding: 8px 0;
  -webkit-mask-image: none;
  mask-image: none;
}
/* a picker open: it sits right under the header (its top edge stays put as the
   filter shortens the list), not at the bottom of an empty pane */
.welcome-compact .omp-main:has(> .omp-dock.has-panel) > .omp-transcript {
  flex: none;
}
.welcome-compact .omp-main:has(> .omp-dock.has-panel) > .omp-dock {
  flex: 1 1 auto;
  min-height: 0;
}
/* there a picker may use all of the room below the header: a long list grows down to
   the bottom, a short one keeps its height; a large one (size lg) always fills it */
.welcome-compact .omp-dock.has-panel > .omp-panel {
  flex: 0 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.welcome-compact .omp-dock.has-panel > .omp-panel :deep(.k-picker) {
  flex: 0 1 auto;
  max-height: none;
}
.welcome-compact .omp-dock.has-panel > .omp-panel:has(.k-picker.fill),
.welcome-compact .omp-dock.has-panel > .omp-panel :deep(.k-picker.fill) {
  flex: 1 1 auto;
  height: auto;
}
/* omp's spacers around the welcome: the compact header needs no air of its own */
.welcome-compact .omp-row:has(> .k-spacer) {
  display: none;
}
.welcome-compact :deep(.omp-welcome) {
  align-items: flex-start;
  gap: 4px;
  padding: 2px 0 4px;
}
.welcome-compact :deep(.omp-welcome .logo) {
  gap: 8px;
}
.welcome-compact :deep(.omp-welcome .pi) {
  font-size: 22px;
}
.welcome-compact :deep(.omp-welcome .mark) {
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
}
.welcome-compact :deep(.omp-welcome .name) {
  font-size: 13px;
}
.welcome-compact :deep(.omp-welcome .tip) {
  max-width: none;
  text-align: left;
}
/* a dialog shown as a page (plan review) covers the chat: nothing of it shows through */
.has-overlay-page .omp-transcript,
.has-overlay-page .omp-dock {
  visibility: hidden;
}
.omp-layer {
  position: absolute;
  left: var(--omp-pad-x);
  right: var(--omp-pad-x);
  top: 8px;
  bottom: calc(var(--omp-dock-h) + 4px);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  pointer-events: none;
  z-index: 5;
}
.is-empty .omp-layer {
  bottom: 50%;
}
.omp-layer > :deep(*) {
  pointer-events: auto;
}
.omp-keys {
  position: absolute;
  left: -9999px;
  top: 0;
  width: 10px;
  height: 10px;
  opacity: 0;
}
.new-below {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  font-family: inherit;
  font-size: 12px;
  line-height: 18px;
  color: var(--vscode-foreground);
  cursor: pointer;
  background-color: var(--vscode-editor-background);
  border: 1px solid var(--cs-fg-20);
  border-radius: 999px;
  box-shadow: 0 4px 10px -4px rgba(0, 0, 0, 0.35);
}
.new-below:hover {
  border-color: var(--cs-fg-36);
}
.omp-hold {
  position: absolute;
  z-index: 40;
  min-width: 180px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--app-menu-border, var(--cs-fg-12));
  background: var(--app-menu-background);
  color: var(--app-menu-foreground);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  font-size: 13px;
  line-height: 20px;
}
.omp-hold-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}
.omp-hold-item:hover {
  background: var(--app-menu-selection-background);
  color: var(--app-menu-selection-foreground);
}
.omp-hold-item.off {
  opacity: 0.5;
  cursor: default;
}
.omp-exited {
  position: absolute;
  left: var(--omp-pad-x);
  right: var(--omp-pad-x);
  bottom: 12px;
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--cs-radius-lg);
  border: 1px solid var(--cs-fg-20);
  background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}
</style>
