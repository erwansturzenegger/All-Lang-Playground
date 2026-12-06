import css from './ext.xcss';
let on = false;
/** Inject the styles of the lazily loaded screens (once). */
export function useExtCss(): void { if (!on) { on = true; document.head.append(Object.assign(document.createElement('style'), { textContent: css })); } }
