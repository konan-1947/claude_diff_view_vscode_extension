<template>
  <img
    v-if="src"
    class="file-type-icon"
    :class="props.className"
    :src="src"
    alt=""
    :style="{ width: px, height: px }"
    @error="failed = true"
  />
  <Icon
    v-else
    type="codicon"
    :icon="isDirectory ? 'folder' : 'file'"
    :size="size"
    :class-name="props.className"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Icon from './Icon.vue';
import { fileIconUrl } from '../utils/fileIcons';

// File type icon from the extension's media/file-icons, bundled (utils/fileIcons.ts);
// the generic file/folder codicon if an icon is missing or fails to load.
interface Props {
  fileName: string;
  size?: number | string;
  className?: string;
  isDirectory?: boolean;
  folderPath?: string;
}

const props = withDefaults(defineProps<Props>(), {
  size: 16
});
const failed = ref(false);
watch(() => [props.fileName, props.isDirectory], () => { failed.value = false; });
const src = computed(() => (failed.value ? undefined : fileIconUrl(props.fileName || '', !!props.isDirectory)));
const px = computed(() => (typeof props.size === 'number' ? props.size + 'px' : String(props.size)));
</script>

<style scoped>
.file-type-icon {
  display: inline-block;
  flex: none;
  object-fit: contain;
  vertical-align: middle;
}
</style>
