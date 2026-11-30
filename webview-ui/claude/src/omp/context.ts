/** OMP2 UI: what every node component reaches through inject (useOmp()). */
import { inject, type InjectionKey } from 'vue';
import type { TspDoc, TspNode } from './doc';

export interface HoldItem { id: string; label?: unknown; icon?: string; disabled?: boolean }

export interface OmpContext {
  doc: TspDoc;
  /** A TSP event body ({ ev, id, ... }); the engine adds the surface id */
  event(ev: Record<string, unknown>): void;
  /** Raw bytes for omp's PTY (keys, bracketed paste) */
  send(data: string): void;
  /** A link: file:// opens in the editor (#L<n> its line), http(s) outside */
  open(href: string): void;
  /** Flip a collapsible node and tell omp (optimistic, as omp's TUI does) */
  toggle(n: TspNode): void;
  /** An action id from p.actions (click / dblclick / hold menu) */
  runAction(n: TspNode, act: string, e?: MouseEvent, el?: HTMLElement | null): void;
  /** Right-click menu of p.actions.hold */
  showHold(n: TspNode, items: HoldItem[], x: number, y: number): void;
  /** Gives the keyboard back to omp (the hidden key sink) */
  focusKeys(): void;
  /**
   * Hooks that see each key before it goes to omp (the question card's review step);
   * one returning true takes the key (it is not sent)
   */
  keyHooks: Set<(e: KeyboardEvent) => boolean>;
}

export const OmpKey: InjectionKey<OmpContext> = Symbol('omp');

/**
 * Nodes a container draws somewhere else (an overlay's action row in its header):
 * TspNode skips them where they sit in the tree, unless told to draw (force).
 */
export const OmpSkipKey: InjectionKey<{ readonly value: ReadonlySet<string> }> = Symbol('omp-skip');

export function useOmp(): OmpContext {
  const ctx = inject(OmpKey);
  if (!ctx) throw new Error('OMP2 UI component outside OmpPage');
  return ctx;
}

export function mods(e?: MouseEvent | KeyboardEvent): string[] | undefined {
  if (!e) return undefined;
  const m: string[] = [];
  if (e.shiftKey) m.push('shift');
  if (e.ctrlKey) m.push('ctrl');
  if (e.altKey) m.push('alt');
  if (e.metaKey) m.push('meta');
  return m.length ? m : undefined;
}
