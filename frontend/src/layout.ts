export type PanelId = 'explorer' | 'search' | 'langs' | 'plugins' | 'procs' | 'ports' | 'debug';
let fn: (id: PanelId) => void = () => undefined;
export const setShowPanel = (f: (id: PanelId) => void) => { fn = f; };
export const showPanel = (id: PanelId) => fn(id);
