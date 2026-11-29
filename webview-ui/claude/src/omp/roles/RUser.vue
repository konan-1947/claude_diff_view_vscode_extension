<template>
  <UserMessage :message="message" :context="toolContext" />
</template>

<script setup lang="ts">
/**
 * omp.user: the prompt as the Claude UI's user bubble (copy, and restore = omp's
 * "Edit & resend": rewind to before this message, its text back in the input).
 * The text is its md children, images its image children.
 */
import { computed, provide } from 'vue';
import UserMessage from '../../components/Messages/UserMessage.vue';
import { Message } from '../../models/Message';
import { ContentBlockWrapper } from '../../models/ContentBlockWrapper';
import { RestoreCheckpointKey } from '../../composables/runtimeContext';
import type { TspNode } from '../doc';
import { useOmp } from '../context';
import { ompToolContext } from '../toolContext';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const toolContext = ompToolContext(ctx);

function collect(id: string, out: { texts: string[]; images: { mime: string; data: string }[] }): void {
  const n = ctx.doc.get(id);
  if (!n || n.p.role === 'omp.user.tools') return;
  if (n.k === 'md' || n.k === 'text') {
    if (n.k === 'md' || n.p.role !== 'omp.user.time') out.texts.push(String(n.p.text ?? ''));
  } else if (n.k === 'image' && n.p.blob) {
    const b = ctx.doc.blobs.get(n.p.blob);
    if (b) out.images.push(b);
  }
  for (const c of n.c) collect(c, out);
}

const message = computed(() => {
  const out = { texts: [] as string[], images: [] as { mime: string; data: string }[] };
  for (const c of props.node.c) collect(c, out);
  const blocks = [
    ...out.images.map((b) => new ContentBlockWrapper({ type: 'image', source: { type: 'base64', media_type: b.mime, data: b.data } } as any)),
    new ContentBlockWrapper({ type: 'text', text: out.texts.join('\n') } as any),
  ];
  const m = new Message('user', { role: 'user', content: blocks });
  // set only when omp offers it, so the restore button shows only then
  if (hasAction('edit-turn')) m.uuid = props.node.id;
  return m;
});

function hasAction(id: string): boolean {
  const hold = props.node.p.actions?.hold;
  if (Array.isArray(hold) && hold.some((h: any) => h && h.id === id)) return true;
  // the tool row under the bubble carries it too
  const tools = props.node.c.map((c) => ctx.doc.get(c)).find((n) => n?.p.role === 'omp.user.tools');
  return !!tools && tools.c.some((c) => ctx.doc.get(c)?.p.actions?.click === id);
}

provide(RestoreCheckpointKey, () => ctx.runAction(props.node, 'edit-turn'));
</script>
