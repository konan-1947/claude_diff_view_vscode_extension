/** OMP2 UI: the newest toast seen; older ones give way to it (one toast at a time) */
import { ref } from 'vue';

export const latestToast = ref('');
