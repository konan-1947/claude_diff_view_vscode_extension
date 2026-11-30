import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';

/**
 * An empty chat has two welcome layouts:
 *   full    - the logo above an input centred in the pane (the default)
 *   compact - a small header at the top left, the input at the bottom (as the Claude Code
 *             TUI), so a panel or a short pane gets the whole height
 * It is compact while `force()` holds (a panel in the input's frame: settings-like screens
 * need no welcome) or while the full layout does not fit. The full welcome's height is
 * read only while it is drawn full and kept, since the compact one is drawn differently.
 * Going back to full needs SLACK px to spare, so a size near the limit does not flip.
 */
const SLACK = 24;

export function useCompactWelcome(o: {
  /** the chat is empty (a welcome is shown) */
  active: () => boolean;
  force: () => boolean;
  /** the full welcome's height; called only while it is drawn full */
  welcomeHeight: () => number;
  /** the full layout fits a welcome this tall with `slack` px to spare */
  fits: (welcome: number, slack: number) => boolean;
  /** elements whose size can change the answer */
  observe: () => (Element | null | undefined)[];
}): { compact: Ref<boolean>; update: () => void } {
  const compact = ref(false);
  let full = 0;

  function update(): void {
    if (!o.active()) { compact.value = false; return; }
    if (o.force()) { compact.value = true; return; }
    if (!compact.value) full = o.welcomeHeight() || full;
    compact.value = !o.fits(full, compact.value ? SLACK : 0);
  }

  let ro: ResizeObserver | undefined;
  let frame = 0;
  // a size change lands mid-layout: decide once per frame
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; update(); });
  };
  onMounted(() => {
    ro = new ResizeObserver(schedule);
    watch(() => o.observe(), (els, old) => {
      for (const el of old || []) if (el && !els.includes(el)) ro?.unobserve(el);
      for (const el of els) if (el) ro?.observe(el);
      schedule();
    }, { immediate: true, flush: 'post' });
    watch([o.active, o.force], update, { flush: 'post' });
  });
  onBeforeUnmount(() => {
    ro?.disconnect();
    if (frame) cancelAnimationFrame(frame);
  });
  return { compact, update };
}

/** height of an element's children as laid out (first one's top to last one's bottom) */
export function stackHeight(el: Element | null | undefined): number {
  const kids = el ? Array.from(el.children).filter((c) => {
    const s = getComputedStyle(c);
    return s.display !== 'none' && s.position !== 'absolute';
  }) : [];
  if (!kids.length) return 0;
  return kids[kids.length - 1].getBoundingClientRect().bottom - kids[0].getBoundingClientRect().top;
}
