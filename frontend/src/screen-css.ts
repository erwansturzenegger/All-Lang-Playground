const done = new Set<string>();
/** Injects the stylesheet of a lazily loaded screen once. */
export function useCss(key: string, css: string): void {
  if (done.has(key)) return; done.add(key);
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
}
