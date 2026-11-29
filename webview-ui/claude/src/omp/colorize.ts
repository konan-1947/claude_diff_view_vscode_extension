/**
 * OMP2 UI: syntax colours from the Monaco of the terminal webview around this
 * iframe (res/webview/monacoColorize.js), the way utils/mermaid.ts reaches the
 * parent's mermaid. Resolves the coloured HTML of each line, or null.
 */
interface HostColorize {
  lines(text: string, lang: string): Promise<string[] | null>;
  langOfPath(path: string): string;
}

function host(): HostColorize | undefined {
  try {
    return (window.parent as unknown as { aiCliColorize?: HostColorize }).aiCliColorize;
  } catch {
    return undefined;
  }
}

export function colorizeLines(text: string, lang: string): Promise<string[] | null> {
  const h = host();
  return h && lang ? h.lines(text, lang) : Promise.resolve(null);
}

export function langOfPath(path: unknown): string {
  return host()?.langOfPath(String(path || '')) ?? '';
}
