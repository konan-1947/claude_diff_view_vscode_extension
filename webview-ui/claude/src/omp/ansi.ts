/** OMP2 UI: ANSI SGR (colour, bold, dim, italic, underline) → styled segments; other escapes dropped. */
const ANSI16 = ['#000000', '#cd3131', '#0dbc79', '#e5e510', '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5',
  '#666666', '#f14c4c', '#23d18b', '#f5f543', '#3b8eea', '#d670d6', '#29b8db', '#ffffff'];

function ansi256(n: number): string {
  if (n < 16) return ANSI16[n];
  if (n >= 232) { const v = 8 + (n - 232) * 10; return 'rgb(' + v + ',' + v + ',' + v + ')'; }
  const i = n - 16;
  const c = (x: number) => (x ? 55 + x * 40 : 0);
  return 'rgb(' + c(Math.floor(i / 36)) + ',' + c(Math.floor(i / 6) % 6) + ',' + c(i % 6) + ')';
}

export interface AnsiSeg { text: string; style?: Record<string, string> }

interface St { fg?: string | null; bg?: string | null; b?: boolean; d?: boolean; i?: boolean; u?: boolean }

export function parseAnsi(text: unknown): AnsiSeg[] {
  const out: AnsiSeg[] = [];
  const src = String(text ?? '').replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '');
  const re = /\x1b\[([0-9;:]*)([@-~])/g;
  let st: St = {};
  let last = 0;
  const flush = (chunk: string) => {
    if (!chunk) return;
    const clean = chunk.replace(/\x1b[@-_]/g, '');
    if (!st.fg && !st.bg && !st.b && !st.d && !st.i && !st.u) { out.push({ text: clean }); return; }
    const style: Record<string, string> = {};
    if (st.fg) style.color = st.fg;
    if (st.bg) style.background = st.bg;
    if (st.b) style.fontWeight = '600';
    if (st.d) style.opacity = '0.65';
    if (st.i) style.fontStyle = 'italic';
    if (st.u) style.textDecoration = 'underline';
    out.push({ text: clean, style });
  };
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    flush(src.slice(last, m.index));
    last = re.lastIndex;
    if (m[2] !== 'm') continue;
    const codes = (m[1] || '0').split(/[;:]/).map((x) => Number(x) || 0);
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i];
      if (c === 0) st = {};
      else if (c === 1) st.b = true;
      else if (c === 2) st.d = true;
      else if (c === 3) st.i = true;
      else if (c === 4) st.u = true;
      else if (c === 22) { st.b = false; st.d = false; }
      else if (c === 23) st.i = false;
      else if (c === 24) st.u = false;
      else if (c >= 30 && c <= 37) st.fg = ANSI16[c - 30];
      else if (c >= 90 && c <= 97) st.fg = ANSI16[c - 82];
      else if (c >= 40 && c <= 47) st.bg = ANSI16[c - 40];
      else if (c >= 100 && c <= 107) st.bg = ANSI16[c - 92];
      else if (c === 39) st.fg = null;
      else if (c === 49) st.bg = null;
      else if (c === 38 || c === 48) {
        const key = c === 38 ? 'fg' : 'bg';
        if (codes[i + 1] === 5) { st[key] = ansi256(codes[i + 2] || 0); i += 2; }
        else if (codes[i + 1] === 2) { st[key] = 'rgb(' + (codes[i + 2] || 0) + ',' + (codes[i + 3] || 0) + ',' + (codes[i + 4] || 0) + ')'; i += 4; }
      }
    }
  }
  flush(src.slice(last));
  return out;
}

/** Text without escapes (for copying and line counts) */
export function stripAnsi(text: unknown): string {
  return parseAnsi(text).map((s) => s.text).join('');
}
