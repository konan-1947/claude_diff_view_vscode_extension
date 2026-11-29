<template>
  <div class="cursor-settings-sidebar">
    <!-- Profile Selector -->
    <div class="px-3">
      <ProfileSelector
        :model-value="currentProfileValue"
        @update:model-value="handleProfileSwitch"
        :options="profileOptions"
        class="w-full"
      />
    </div>

    <div class="cursor-settings-sidebar-content">
      <div>
        <input
          type="text"
          placeholder="Search settings ⌘F"
          style="
            width: 100%;
            padding: 6px;
            box-sizing: border-box;
            font-size: 12px;
            border: 1px solid color-mix(in srgb, var(--vscode-input-border) 50%, transparent);
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border-radius: 4px;
          "
        />
      </div>
      <div class="cursor-settings-sidebar-cells">
        <template v-for="tab in tabs" :key="tab.id">
          <div
            class="cursor-settings-sidebar-cell"
            :class="{ 'cursor-settings-sidebar-cell-active': activeTab === tab.id }"
            @click="$emit('update:activeTab', tab.id)"
          >
            <span :class="getIconClass(tab.icon)" style="font-size: 16px"></span>
            <span class="cursor-settings-sidebar-cell-label" :title="tab.label">{{
              tab.label
            }}</span>
          </div>
          <Separator v-if="tab.divider" class="sidebar-divider" />
        </template>
      </div>
      <Separator class="sidebar-divider" />
      <div class="cursor-settings-sidebar-footer">
        <div class="cursor-settings-sidebar-cell">
          <span class="codicon codicon-book" style="font-size: 16px"></span>
          <span class="cursor-settings-sidebar-cell-label" title="Docs">Docs</span>
          <span
            class="codicon codicon-link-external"
            style="font-size: 14px; color: var(--cursor-text-tertiary)"
          ></span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import './settings-sidebar.css';
import { computed } from 'vue';
import ProfileSelector from './SettingsProfileSelector.vue';
import Separator from '../Common/Separator.vue';
import { useSettingsStore } from '../../composables/useSettingsStore';

const props = defineProps<{
  activeTab: string;
  tabs: Array<{ id: string; label: string; icon: string; divider?: boolean }>;
}>();

const emit = defineEmits<{
  (e: 'update:activeTab', id: string): void;
}>();

const { activeProfile, profiles, switchProfile } = useSettingsStore();

const currentProfileValue = computed(() => activeProfile.value || 'default');

// No longer needed here if ProfileSelector computes label internally based on options,
// BUT ProfileSelector uses options prop.
const currentProfileLabel = computed(() => {
  if (!activeProfile.value) return 'Default Profile';
  return activeProfile.value;
});

const profileOptions = computed(() => {
  const opts = [{ label: 'Default Profile', value: 'default', description: 'Standard settings' }];

  // Add custom profiles
  if (profiles.value && profiles.value.length > 0) {
    profiles.value.forEach((p) => {
      opts.push({ label: p, value: p, description: 'Custom Profile' });
    });
  }

  // Manage action
  opts.push({
    label: 'Manage Profiles...',
    value: 'manage_profiles',
    description: 'Create or edit profiles'
  });

  return opts;
});

const handleProfileSwitch = (val: string) => {
  if (val === 'manage_profiles') {
    emit('update:activeTab', 'profiles');
  } else {
    const profile = val === 'default' ? null : val;
    switchProfile(profile);
  }
};

/**
 * Return the class for an icon name
 * Supports both codicon (codicon-xxx) and mdi (mdi-xxx) icons
 */
const getIconClass = (icon: string): string[] => {
  if (icon.startsWith('codicon-')) {
    return ['codicon', icon];
  } else if (icon.startsWith('mdi-')) {
    return ['mdi', icon];
  }
  // Treat as an mdi icon by default
  return ['mdi', icon];
};
</script>

<style scoped>
.sidebar-divider {
    margin: 8px 0;
}

.px-3 {
    padding-left: 12px;
    padding-right: 12px;
}
</style>
