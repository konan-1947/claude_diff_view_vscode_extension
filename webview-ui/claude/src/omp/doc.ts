/**
 * OMP2 UI: omp's TSP document, kept in the iframe as reactive state.
 *
 * The host (src/omp2/tspEngine.ts) sends a whole snapshot (`reset`) and then
 * frames of ops for the surface on screen. Each node is a shallowReactive
 * object; an op replaces `p` or `c` with a new value, so only the components
 * reading that node render again. Regions are the nodes `main` (transcript),
 * `dock` (composer and HUD) and `layer` (overlays, pickers, settings).
 *
 * Op shapes (same as tspView.js, which this replaces for OMP2 UI tabs):
 *   ['add', id, parentId, beforeId|null, rawNode]   rawNode = { id, k, p?, c?: rawNode[] }
 *   ['set', id, { key: value|null }]                 null deletes the key
 *   ['del', id]
 *   ['text', id, 'append'|other, str]
 *   ['splice', id, at, delCount, insert]
 *   ['move', id, parentId, beforeId|null]
 *   ['focus', id|null]
 *   ['reveal', id]
 */
import { ref, shallowReactive } from 'vue';

export interface TspNode {
  id: string;
  k: string;
  p: Record<string, any>;
  c: string[];
  parent: string | null;
  /** Added by an op (not by a snapshot): it may come in with omp's motion */
  fresh?: boolean;
}

export interface TspSnapshot {
  sf: string | null;
  nodes: Record<string, { k: string; p: Record<string, unknown>; c: string[]; parent: string | null }>;
  focus: string | null;
  blobs: Record<string, { mime: string; data: string }>;
}

export type TspMessage =
  | { t: 'reset'; snap: TspSnapshot | null }
  | { t: 'ops'; ops: unknown[][] }
  | { t: 'blob'; id: string; mime: string; data: string }
  | { t: 'exit'; code: number };

type RawNode = { id: string; k: string; p?: Record<string, unknown>; c?: RawNode[] };

export class TspDoc {
  readonly nodes = shallowReactive(new Map<string, TspNode>());
  readonly blobs = shallowReactive(new Map<string, { mime: string; data: string }>());
  readonly focusId = ref<string | null>(null);
  /** Bumped by a `reveal` op: the page scrolls that node into view */
  readonly reveal = ref<{ id: string; n: number } | null>(null);
  /** omp exited with this code (null while it runs) */
  readonly exited = ref<number | null>(null);
  /** Bumped after every incoming message: the page re-measures (scroll follow, dock height) */
  readonly version = ref(0);
  private revealCount = 0;

  get(id: string | null | undefined): TspNode | undefined {
    return id ? this.nodes.get(id) : undefined;
  }

  apply(msg: TspMessage): void {
    switch (msg.t) {
      case 'reset':
        this.reset(msg.snap);
        break;
      case 'ops':
        for (const op of msg.ops || []) {
          try { this.applyOp(op); } catch (err) { console.warn('[omp] op failed', op, err); }
        }
        break;
      case 'blob':
        this.blobs.set(msg.id, { mime: msg.mime, data: msg.data });
        break;
      case 'exit':
        this.exited.value = msg.code;
        break;
    }
    this.version.value++;
  }

  reset(snap: TspSnapshot | null): void {
    this.nodes.clear();
    this.focusId.value = null;
    this.exited.value = null;
    if (!snap) return;
    for (const [id, b] of Object.entries(snap.blobs || {})) this.blobs.set(id, b);
    for (const [id, n] of Object.entries(snap.nodes || {})) {
      this.nodes.set(id, mk(id, n.k, (n.p || {}) as Record<string, any>, Array.isArray(n.c) ? n.c.slice() : [], n.parent ?? null));
    }
    this.focusId.value = snap.focus ?? null;
  }

  /** Optimistic local flip of `collapsed` (omp confirms with a set op) */
  setProp(id: string, key: string, value: unknown): void {
    const n = this.nodes.get(id);
    if (n) n.p = { ...n.p, [key]: value };
  }

  private applyOp(op: unknown[]): void {
    const kind = op[0];
    switch (kind) {
      case 'add': {
        const raw = op[4] as RawNode;
        if (!raw || typeof raw.id !== 'string') return;
        const parentId = (op[2] as string) ?? null;
        const before = (op[3] as string | null) ?? null;
        if (this.nodes.has(raw.id)) this.del(raw.id);
        this.addTree(raw, parentId, true);
        if (!parentId) return;
        let parent = this.nodes.get(parentId);
        if (!parent) {
          // the engine keeps a placeholder for a parent it has not seen yet; so do we
          parent = mk(parentId, 'surface', {}, [], null);
          this.nodes.set(parentId, parent);
        }
        parent.c = insert(parent.c.filter((x) => x !== raw.id), raw.id, before);
        return;
      }
      case 'set': {
        const n = this.nodes.get(op[1] as string);
        const changes = op[2] as Record<string, unknown> | undefined;
        if (!n || !changes) return;
        const p = { ...n.p };
        for (const [k, v] of Object.entries(changes)) {
          if (v === null) delete p[k];
          else p[k] = v;
        }
        n.p = p;
        return;
      }
      case 'del':
        this.del(op[1] as string);
        return;
      case 'text': {
        const n = this.nodes.get(op[1] as string);
        if (!n) return;
        const s = String(op[3] ?? '');
        n.p = { ...n.p, text: op[2] === 'append' ? String(n.p.text ?? '') + s : s };
        return;
      }
      case 'splice': {
        const n = this.nodes.get(op[1] as string);
        if (!n) return;
        const s = String(n.p.text ?? '');
        const at = Number(op[2]) || 0;
        const del = Number(op[3]) || 0;
        n.p = { ...n.p, text: s.slice(0, at) + String(op[4] ?? '') + s.slice(at + del) };
        return;
      }
      case 'move': {
        const n = this.nodes.get(op[1] as string);
        const to = this.nodes.get(op[2] as string);
        if (!n || !to) return;
        const from = this.nodes.get(n.parent ?? '');
        if (from) from.c = from.c.filter((x) => x !== n.id);
        n.parent = to.id;
        to.c = insert(to.c.filter((x) => x !== n.id), n.id, (op[3] as string | null) ?? null);
        return;
      }
      case 'focus':
        this.focusId.value = (op[1] as string | null) ?? null;
        return;
      case 'reveal':
        if (typeof op[1] === 'string') this.reveal.value = { id: op[1], n: ++this.revealCount };
        return;
      default:
        // settle / scroll: nothing to do (a stream ends with set stream:false)
        return;
    }
  }

  private addTree(raw: RawNode, parent: string | null, fresh = false): void {
    const kids = Array.isArray(raw.c) ? raw.c : [];
    const n = mk(raw.id, raw.k, { ...(raw.p || {}) }, kids.map((c) => c.id), parent);
    if (fresh) n.fresh = true;
    this.nodes.set(raw.id, n);
    for (const c of kids) this.addTree(c, raw.id, fresh);
  }

  private del(id: string): void {
    const n = this.nodes.get(id);
    if (!n) return;
    const parent = this.nodes.get(n.parent ?? '');
    if (parent) parent.c = parent.c.filter((x) => x !== id);
    this.removeTree(id);
  }

  private removeTree(id: string): void {
    const n = this.nodes.get(id);
    if (!n) return;
    for (const c of n.c) this.removeTree(c);
    this.nodes.delete(id);
  }
}

function mk(id: string, k: string, p: Record<string, any>, c: string[], parent: string | null): TspNode {
  return shallowReactive({ id, k, p, c, parent });
}

function insert(list: string[], id: string, before: string | null): string[] {
  const at = before ? list.indexOf(before) : -1;
  if (at < 0) return [...list, id];
  return [...list.slice(0, at), id, ...list.slice(at)];
}
