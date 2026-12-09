// Run configurations: model, run capsule, run/debug/stop commands. Owner: run.
import type { MenuItem } from '../util';
export { getDetect, onDetect, changeProjectVersion } from '../panels/runbar';
export function mountRun(): void { /* mounts into .run-capsule-slot */ }
/** Items of Run > Run Configuration (one checked item per configuration). */
export const configMenuItems = (): MenuItem[] => [];
