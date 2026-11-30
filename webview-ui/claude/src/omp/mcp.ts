/**
 * OMP2 UI `/mcp`: omp has no MCP picker (a bare `/mcp` prints its help), so the page
 * runs `/mcp list` itself and draws omp's report as the Claude UI's MCP panel
 * (OmpMcpPanel). This file reads that report and finds the composer's text.
 *
 * omp's report (an overlay, role omp.overlay.report, head "Configured MCP Servers";
 * "MCP Servers" when nothing is configured) is one text whose spans follow the
 * report's lines (omp's /mcp list, checked against omp 19.2):
 *   accent "User level" + muted " (path):"                         a section
 *   "\n  " + accent name + success|muted|warning " ● connected"     a server
 *     [+ dim " (running, pid 1234)"] [+ " " + dim "[stdio]"]
 *   warning " ◌ replaced:" + " " + dim reason                        a server replaced by a built-in
 * Servers are read by the spans' styles, not by column positions.
 */
import type { TspDoc, TspNode } from './doc';

export interface OmpMcpServer {
  name: string;
  /** omp's words after the dot: connected, not connected, connecting, inactive, disabled, replaced */
  status: string;
  /** omp's runtime note without parentheses (idle, running, pid 1234), or the reason for replaced */
  detail: string;
  /** [stdio] / [http] / [sse] without brackets */
  transport: string;
  /** The section: user, project, a provider (Claude Code, …), disabled, built-in */
  scope: string;
  /** omp's colour for the status: success (connected), warning (inactive, replaced), muted (the rest) */
  tone: 'success' | 'warning' | 'muted';
}

export const MCP_LIST_HEADS = new Set(['Configured MCP Servers', 'MCP Servers']);

/** omp's `/mcp list` report (the overlay node) */
export function isMcpReport(n: TspNode | undefined): boolean {
  return !!n && n.k === 'overlay' && String(n.p.role || '').startsWith('omp.overlay.report') && MCP_LIST_HEADS.has(String(n.p.head || ''));
}

interface Span { t: string; s?: string }

function spansOf(doc: TspDoc, n: TspNode | undefined, out: Span[] = []): Span[] {
  if (!n) return out;
  if (Array.isArray(n.p.spans)) {
    for (const s of n.p.spans) if (s && typeof s.t === 'string') out.push({ t: s.t, s: typeof s.s === 'string' ? s.s : undefined });
  } else if (typeof n.p.text === 'string' && n.p.text) {
    out.push({ t: n.p.text });
  }
  for (const c of n.c) {
    const before = out.length;
    spansOf(doc, doc.get(c), out);
    if (out.length > before) out.push({ t: '\n' });
  }
  return out;
}

/** Splits spans into lines (a span holding "\n" ends one) */
function lines(spans: Span[]): Span[][] {
  const out: Span[][] = [[]];
  for (const sp of spans) {
    const parts = sp.t.split('\n');
    parts.forEach((t, i) => {
      if (i > 0) out.push([]);
      if (t) out[out.length - 1].push({ t, s: sp.s });
    });
  }
  return out.filter((l) => l.length);
}

function has(s: Span, style: string): boolean {
  return !!s.s && s.s.split(/\s+/).includes(style);
}

function scopeOf(title: string): string {
  const t = title.trim();
  if (/^user level$/i.test(t)) return 'user';
  if (/^project level$/i.test(t)) return 'project';
  if (/^disabled$/i.test(t)) return 'disabled';
  if (/^replaced by built-ins$/i.test(t)) return 'built-in';
  return t;
}

/** The servers in omp's report (empty when none is configured) */
export function parseMcpReport(doc: TspDoc, report: TspNode): OmpMcpServer[] {
  const servers: OmpMcpServer[] = [];
  let scope = '';
  for (const line of lines(spansOf(doc, report))) {
    const indent = /^\s+$/.test(line[0].t);
    const rest = indent ? line.slice(1) : line;
    const name = rest[0];
    if (!name || !has(name, 'accent')) continue;
    if (!indent) {
      scope = scopeOf(name.t);
      continue;
    }
    const statusSpan = rest.find((s, i) => i > 0 && /^\s*[●○◌]/.test(s.t));
    const status = (statusSpan?.t ?? '').replace(/^\s*[●○◌]\s*/, '').replace(/:\s*$/, '').trim();
    let detail = '';
    let transport = '';
    for (const s of rest.slice(rest.indexOf(statusSpan as Span) + 1)) {
      if (!has(s, 'dim')) continue;
      const t = s.t.trim();
      const br = /^\[(.+)\]$/.exec(t);
      if (br) transport = br[1];
      else detail = t.replace(/^\((.*)\)$/, '$1');
    }
    const tone = statusSpan && has(statusSpan, 'success') ? 'success' : statusSpan && (has(statusSpan, 'warning') || has(statusSpan, 'error')) ? 'warning' : 'muted';
    servers.push({ name: name.t.trim(), status: status || 'unknown', detail, transport, scope, tone });
  }
  return servers;
}

/** The composer's editor (not a question's), or undefined */
export function composerEditor(doc: TspDoc): TspNode | undefined {
  const walk = (n: TspNode | undefined, depth: number): TspNode | undefined => {
    if (!n || depth > 8 || n.p.hidden) return undefined;
    if (String(n.p.role || '').startsWith('omp.editor.ask')) return undefined;
    if (n.k === 'editor') return n;
    for (const c of n.c) {
      const hit = walk(doc.get(c), depth + 1);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(doc.get('dock'), 0);
}

/** Bytes that empty omp's input and submit `cmd` (End, then one backspace per character) */
export function replaceInput(doc: TspDoc, cmd: string): string {
  const text = String(composerEditor(doc)?.p.text ?? '');
  return (text ? '\x1b[F' + '\x7f'.repeat(text.length) : '') + cmd + '\r';
}

/** All the text a node shows (spans, text, rows' lines without colours) */
export function nodeText(doc: TspDoc, n: TspNode | undefined, depth = 0): string {
  if (!n || depth > 8) return '';
  let s = '';
  if (Array.isArray(n.p.spans)) s += n.p.spans.map((x: Span) => x?.t ?? '').join('');
  else if (typeof n.p.text === 'string') s += n.p.text;
  if (Array.isArray(n.p.lines)) s += n.p.lines.join('\n').replace(/\x1b\[[0-9;]*m/g, '');
  for (const c of n.c) s += ' ' + nodeText(doc, doc.get(c), depth + 1);
  return s;
}
