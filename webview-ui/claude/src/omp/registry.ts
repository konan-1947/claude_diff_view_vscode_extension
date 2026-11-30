/**
 * OMP2 UI: which component draws a node. A role (omp.user, omp.editor, …) with a
 * component of its own wins; otherwise the kind decides; an unknown kind gets
 * KUnknown (its text and children), so a new omp node never vanishes.
 *
 * Keep the kinds here in step with KINDS in src/omp2/tspEngine.ts (what the
 * engine tells omp it can draw).
 */
import type { Component } from 'vue';
import type { TspNode } from './doc';
import { baseRole } from './format';
import KBox from './kinds/KBox.vue';
import KSpacer from './kinds/KSpacer.vue';
import KRule from './kinds/KRule.vue';
import KCard from './kinds/KCard.vue';
import KText from './kinds/KText.vue';
import KMarkdown from './kinds/KMarkdown.vue';
import KDoc from './kinds/KDoc.vue';
import KCode from './kinds/KCode.vue';
import KDiff from './kinds/KDiff.vue';
import KIcon from './kinds/KIcon.vue';
import KImage from './kinds/KImage.vue';
import KKbd from './kinds/KKbd.vue';
import KBadge from './kinds/KBadge.vue';
import KKv from './kinds/KKv.vue';
import KStats from './kinds/KStats.vue';
import KTable from './kinds/KTable.vue';
import KTabs from './kinds/KTabs.vue';
import KList from './kinds/KList.vue';
import KItem from './kinds/KItem.vue';
import KEditor from './kinds/KEditor.vue';
import KButton from './kinds/KButton.vue';
import KSeg from './kinds/KSeg.vue';
import KMeter from './kinds/KMeter.vue';
import KEffort from './kinds/KEffort.vue';
import KSpinner from './kinds/KSpinner.vue';
import KElapsed from './kinds/KElapsed.vue';
import KRate from './kinds/KRate.vue';
import KChart from './kinds/KChart.vue';
import KChecklist from './kinds/KChecklist.vue';
import KAgent from './kinds/KAgent.vue';
import KToast from './kinds/KToast.vue';
import KMenu from './kinds/KMenu.vue';
import KOverlay from './kinds/KOverlay.vue';
import KPicker from './kinds/KPicker.vue';
import KPrefs from './kinds/KPrefs.vue';
import KUnknown from './kinds/KUnknown.vue';
import RUser from './roles/RUser.vue';
import RAssistant from './roles/RAssistant.vue';
import RThinking from './roles/RThinking.vue';
import RWelcome from './roles/RWelcome.vue';
import RComposer from './roles/RComposer.vue';
import RModel from './roles/RModel.vue';
import REffort from './roles/REffort.vue';
import RContext from './roles/RContext.vue';
import RSubmit from './roles/RSubmit.vue';
import RWorking from './roles/RWorking.vue';
import RQueue from './roles/RQueue.vue';
import RTool from './roles/RTool.vue';
import RPrompt from './roles/RPrompt.vue';
import RGitApp from './roles/RGitApp.vue';
import RAutocomplete from './roles/RAutocomplete.vue';
import RNotice from './roles/RNotice.vue';
import RBtw from './roles/RBtw.vue';
import RDockPanel from './roles/RDockPanel.vue';
import RDockForm from './roles/RDockForm.vue';
import RGitFile from './roles/RGitFile.vue';
import RUsageTurn from './roles/RUsageTurn.vue';
import RRewindHere from './roles/RRewindHere.vue';
import RRewindBar from './roles/RRewindBar.vue';

const BY_KIND: Record<string, Component> = {
  col: KBox, row: KBox, block: KBox, scroll: KBox, status: KBox, buttons: KBox, surface: KBox,
  spacer: KSpacer, rule: KRule,
  card: KCard, section: KCard, message: KCard,
  text: KText, shimmer: KText,
  md: KMarkdown, doc: KDoc,
  code: KCode, ansi: KCode, rows: KCode, shell: KCode,
  diff: KDiff,
  icon: KIcon, image: KImage, kbd: KKbd, badge: KBadge,
  kv: KKv, stats: KStats, table: KTable, tabs: KTabs,
  list: KList, item: KItem,
  editor: KEditor, input: KEditor,
  button: KButton, seg: KSeg,
  meter: KMeter, progress: KMeter, effort: KEffort,
  spinner: KSpinner, elapsed: KElapsed, rate: KRate,
  chart: KChart, checklist: KChecklist,
  tool: RTool, agent: KAgent,
  toast: KToast, menu: KMenu, overlay: KOverlay,
  picker: KPicker, prefs: KPrefs,
};

/** Roles drawn by a component of their own, for the kinds they come as */
const BY_ROLE: Record<string, { comp: Component; kinds?: string[] }> = {
  'omp.user': { comp: RUser, kinds: ['card', 'message', 'col'] },
  'omp.assistant': { comp: RAssistant, kinds: ['col', 'block'] },
  'omp.thinking': { comp: RThinking, kinds: ['section', 'card'] },
  'omp.thinking.live': { comp: RThinking, kinds: ['section', 'card'] },
  'omp.welcome': { comp: RWelcome },
  'omp.editor': { comp: RComposer, kinds: ['col', 'row', 'block'] },
  'omp.composer.model': { comp: RModel, kinds: ['row', 'col'] },
  'omp.composer.effort': { comp: REffort, kinds: ['row', 'col'] },
  'omp.composer.context': { comp: RContext, kinds: ['meter', 'progress'] },
  'omp.composer.send': { comp: RSubmit },
  'omp.composer.stop': { comp: RSubmit },
  'omp.working': { comp: RWorking, kinds: ['row', 'col'] },
  'omp.queue': { comp: RQueue, kinds: ['col', 'list'] },
  'omp.app.git': { comp: RGitApp, kinds: ['row', 'col'] },
  'omp.app.git.file': { comp: RGitFile, kinds: ['item'] },
  'omp.autocomplete': { comp: RAutocomplete, kinds: ['overlay'] },
  'omp.notice.info': { comp: RNotice, kinds: ['row'] },
  'omp.notice.warning': { comp: RNotice, kinds: ['row'] },
  'omp.notice.error': { comp: RNotice, kinds: ['row'] },
  'omp.notice.success': { comp: RNotice, kinds: ['row'] },
  'omp.notice': { comp: RNotice, kinds: ['row'] },
  'omp.error': { comp: RNotice, kinds: ['row'] },
  'omp.btw.note': { comp: RBtw, kinds: ['col'] },
  'omp.usage.turn': { comp: RUsageTurn, kinds: ['row'] },
  'omp.rewind.here': { comp: RRewindHere, kinds: ['text'] },
  'omp.rewind.bar': { comp: RRewindBar, kinds: ['row'] },
  'omp.overlay': { comp: RDockPanel, kinds: ['card'] },
  'omp.overlay.hook-editor': { comp: RDockForm, kinds: ['col'] },
  'omp.ask.card': { comp: RPrompt, kinds: ['col', 'card'] },
  'omp.editor.ask': { comp: RPrompt, kinds: ['col', 'card'] },
  'omp.editor.ask.approval': { comp: RPrompt, kinds: ['col', 'card'] },
};

export function componentFor(n: TspNode): Component {
  const base = baseRole(n.p.role);
  // the composer in an input mode (omp.editor.bash for !, …): still the composer
  const role = BY_ROLE[base] ?? (/^omp\.editor\.(?!ask)/.test(base) ? BY_ROLE['omp.editor'] : undefined);
  if (role && (!role.kinds || role.kinds.includes(n.k))) return role.comp;
  return BY_KIND[n.k] ?? KUnknown;
}
