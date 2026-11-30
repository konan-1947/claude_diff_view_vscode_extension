/**
 * OMP2 UI: omp tool cards → the props of the Claude UI's tool components
 * (toolUse / toolResult / toolUseResult, shaped like the Agent SDK's), so
 * Bash.vue, Edit.vue, Write.vue, Read.vue and TodoWrite.vue draw them as they
 * draw Claude's. A tool this does not know returns null and stays a generic card.
 */
import type { TspDoc, TspNode } from '../doc';
import { stripAnsi } from '../ansi';
import { plainText } from '../format';

export interface ToolProps {
  /** which Claude UI tool component draws it */
  kind: 'bash' | 'edit' | 'write' | 'read' | 'todo' | 'eval';
  toolUse: { name: string; input: Record<string, unknown> };
  toolResult?: { content: string; is_error: boolean };
  toolUseResult?: Record<string, unknown>;
  /** bash still running: its output so far */
  liveOutput?: string;
  /** open from the start (a command the user ran with !) */
  expanded?: boolean;
}

function descendants(doc: TspDoc, n: TspNode, out: TspNode[] = []): TspNode[] {
  for (const id of n.c) {
    const c = doc.get(id);
    if (!c) continue;
    out.push(c);
    descendants(doc, c, out);
  }
  return out;
}

function fileOf(href: unknown): string {
  if (typeof href !== 'string' || !href.startsWith('file://')) return '';
  try { return decodeURIComponent(new URL(href).pathname); } catch { return href.slice(7); }
}

function finished(n: TspNode): boolean {
  return n.p.status !== 'running' && n.p.status !== 'pending';
}
function failed(n: TspNode): boolean {
  return n.p.status === 'error' || n.p.status === 'failed' || (n.p.exit != null && Number(n.p.exit) !== 0);
}
function result(n: TspNode, content: string): ToolProps['toolResult'] {
  return finished(n) ? { content, is_error: failed(n) } : undefined;
}

export function toolProps(doc: TspDoc, n: TspNode): ToolProps | null {
  const name = String(n.p.name || '');
  const all = descendants(doc, n);
  switch (name) {
    case 'bash': {
      const out = all.find((c) => c.p.role === 'omp.tool.bash.output' || c.k === 'ansi');
      const command = typeof n.p.command === 'string' && n.p.command !== '…' ? n.p.command : plainText(n.p.target);
      return {
        kind: 'bash',
        toolUse: { name: 'Bash', input: { command, description: plainText(n.p.intent) || undefined } },
        toolResult: result(n, stripAnsi(out?.p.text ?? '')),
        liveOutput: finished(n) ? undefined : stripAnsi(out?.p.text ?? ''),
        // a !command the user ran (omp.bash, badge "you"): its output is what they asked for
        expanded: n.p.role === 'omp.bash' || (Array.isArray(n.p.badges) && n.p.badges.some((b: any) => b && b.tone === 'user')),
      };
    }
    case 'eval': {
      // omp's eval runs one or more cells (input code + output): the Claude UI's REPL card
      const inputs = all.filter((c) => c.p.role === 'omp.tool.eval.input');
      const outputs = all.filter((c) => c.p.role === 'omp.tool.eval.output');
      if (!inputs.length) return null;
      const code = inputs.map((c) => String(c.p.text ?? '')).join('\n\n');
      const out = outputs.map((c) => stripAnsi(String(c.p.text ?? ''))).filter(Boolean).join('\n');
      const title = plainText(n.p.title);
      return {
        kind: 'eval',
        toolUse: { name: 'REPL', input: { code, description: plainText(n.p.intent) || (title && title !== 'Eval' ? title : '') || undefined } },
        toolResult: result(n, out),
        liveOutput: finished(n) ? undefined : out,
      };
    }
    case 'edit': {
      const diff = all.find((c) => c.k === 'diff');
      const filePath = fileOf(n.p.href) || String(diff?.p.path || plainText(n.p.target).replace(/:\d+(-\d+)?$/, ''));
      const hunks = Array.isArray(diff?.p.hunks) ? diff!.p.hunks : [];
      const structuredPatch = hunks.map((h: any) => {
        const lines: string[] = (h.lines || []).map(String);
        return {
          oldStart: Number(h.oldStart) || 1,
          newStart: Number(h.newStart) || 1,
          oldLines: lines.filter((l) => !l.startsWith('+')).length,
          newLines: lines.filter((l) => !l.startsWith('-')).length,
          lines,
        };
      });
      return {
        kind: 'edit',
        toolUse: { name: 'Edit', input: { file_path: filePath } },
        toolResult: result(n, ''),
        toolUseResult: structuredPatch.length ? { structuredPatch } : undefined,
      };
    }
    case 'write': {
      const code = all.find((c) => c.k === 'code');
      const filePath = fileOf(n.p.href) || String(code?.p.path || plainText(n.p.target));
      return {
        kind: 'write',
        toolUse: { name: 'Write', input: { file_path: filePath, content: String(code?.p.text ?? '') } },
        toolResult: result(n, ''),
      };
    }
    case 'read': {
      // one file: the Read card; several (omp reads many at once) stay omp's own list
      const files = all.filter((c) => c.p.role === 'omp.tool.file');
      if (files.length > 1) return null;
      let filePath = fileOf(n.p.href);
      if (!filePath && files[0]) {
        for (const c of descendants(doc, files[0])) {
          const span = Array.isArray(c.p.spans) ? c.p.spans.find((s: any) => s && s.href) : null;
          if (span) { filePath = fileOf(span.href) || plainText(c.p.spans); break; }
        }
      }
      if (!filePath) filePath = plainText(n.p.target).replace(/:\d+(-\d+)?$/, '');
      if (!filePath) return null;
      const range = /:(\d+)(?:-(\d+))?$/.exec(plainText(n.p.target));
      const input: Record<string, unknown> = { file_path: filePath };
      if (range) {
        input.offset = Number(range[1]);
        if (range[2]) input.limit = Number(range[2]) - Number(range[1]) + 1;
      }
      return { kind: 'read', toolUse: { name: 'Read', input }, toolResult: result(n, '') };
    }
    case 'todo': {
      const list = all.find((c) => c.k === 'checklist');
      const phases: any[] = Array.isArray(list?.p.phases) ? list!.p.phases : [];
      const todos = phases.flatMap((ph) => (ph.items || []).map((it: any) => {
        const s = String(it.status || 'pending');
        const status = s === 'completed' || s === 'done' ? 'completed' : s === 'active' || s === 'in_progress' ? 'in_progress' : 'pending';
        return { content: String(it.text || ''), activeForm: String(it.text || ''), status };
      }));
      if (!todos.length) return null;
      return { kind: 'todo', toolUse: { name: 'TodoWrite', input: { todos } }, toolResult: result(n, '') };
    }
    default:
      return null;
  }
}
