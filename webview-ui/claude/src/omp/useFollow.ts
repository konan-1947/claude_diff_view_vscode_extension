/**
 * OMP2 UI: the transcript follows new output while it is at the bottom, the way
 * ChatPage's does: rows growing (streaming text, a tool opening) keep it pinned;
 * scrolled up by the user, nothing moves it and new output lights the
 * "New messages" button instead.
 */
import { onBeforeUnmount, ref, watch, type Ref } from 'vue';

/** Within this distance (px) of the bottom the view counts as at the bottom */
const FOLLOW_SLACK = 80;
/** A scroll this long after the user's last wheel / key / touch counts as theirs */
const USER_SCROLL_MS = 600;
/** Dispatched (bubbling) by a row about to scroll itself into view */
export const REVEAL_EVENT = 'omp-reveal';

export function useFollow(container: Ref<HTMLElement | undefined>) {
  let following = true;
  const newBelow = ref(false);
  let lastScrollTop = 0;
  let userInputAt = -Infinity;
  let pointerHeld = false;
  let lastHeight = 0;

  const atBottom = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_SLACK;
  const userScrolling = () => pointerHeld || performance.now() - userInputAt < USER_SCROLL_MS;
  const markUserInput = () => { userInputAt = performance.now(); };
  const onPointerDown = () => { pointerHeld = true; };
  const onPointerUp = () => { if (pointerHeld) markUserInput(); pointerHeld = false; };

  function onScroll(): void {
    const el = container.value;
    if (!el) return;
    const top = el.scrollTop;
    // scrollTop also drops with nobody scrolling (a row shrinking): only a move up
    // right after the user's own input stops following
    if (atBottom(el)) following = true;
    else if (top < lastScrollTop - 1 && userScrolling()) following = false;
    lastScrollTop = top;
    if (following) newBelow.value = false;
  }

  function stick(): void {
    const el = container.value;
    if (!el) return;
    if (following) el.scrollTop = el.scrollHeight;
    else if (el.scrollHeight > lastHeight + 4) newBelow.value = true;
    lastHeight = el.scrollHeight;
  }

  function followLatest(): void {
    following = true;
    newBelow.value = false;
    const el = container.value;
    if (el) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
  }

  /** PageUp / PageDown */
  function page(dir: -1 | 1): void {
    const el = container.value;
    if (!el) return;
    markUserInput();
    el.scrollBy({ top: dir * (el.clientHeight - 40) });
  }

  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerUp, true);
  let resize: ResizeObserver | undefined;
  let rows: MutationObserver | undefined;
  /** a row that brings itself into view (the rewind marker) stops following first */
  const onReveal = () => { following = false; newBelow.value = false; };

  watch(container, (el, old) => {
    old?.removeEventListener('scroll', onScroll);
    old?.removeEventListener(REVEAL_EVENT, onReveal);
    old?.removeEventListener('wheel', markUserInput);
    old?.removeEventListener('touchmove', markUserInput);
    old?.removeEventListener('keydown', markUserInput);
    old?.removeEventListener('pointerdown', onPointerDown);
    resize?.disconnect();
    rows?.disconnect();
    if (!el) return;
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener(REVEAL_EVENT, onReveal);
    el.addEventListener('wheel', markUserInput, { passive: true });
    el.addEventListener('touchmove', markUserInput, { passive: true });
    el.addEventListener('keydown', markUserInput);
    el.addEventListener('pointerdown', onPointerDown);
    const ro = (resize = new ResizeObserver(stick));
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    rows = new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) if (n instanceof Element) ro.observe(n);
        for (const n of r.removedNodes) if (n instanceof Element) ro.unobserve(n);
      }
      stick();
    });
    rows.observe(el, { childList: true });
  }, { immediate: true });

  onBeforeUnmount(() => {
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerUp, true);
    resize?.disconnect();
    rows?.disconnect();
  });

  return { newBelow, followLatest, stick, page };
}
