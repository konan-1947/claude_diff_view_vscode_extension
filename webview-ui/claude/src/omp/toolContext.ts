/** OMP2 UI: the ToolContext the Claude UI components take, opening files through the host (ompOpen). */
import type { ToolContext } from '../types/tool';
import type { OmpContext } from './context';

export function ompToolContext(ctx: OmpContext): ToolContext {
  return {
    fileOpener: {
      open: (filePath, location) => {
        const url = filePath.startsWith('file:') ? filePath : 'file://' + (filePath.startsWith('/') ? '' : '/') + filePath;
        ctx.open(url + (location?.startLine ? '#L' + location.startLine : ''));
      },
      // omp has no editor buffers of its own: nothing to open
      openContent: () => {},
    },
  };
}
