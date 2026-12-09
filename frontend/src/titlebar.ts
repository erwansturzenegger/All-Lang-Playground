// Title bar: menu bar, command center, run capsule slot. Owner: title bar.
export function mountTitlebar(el: HTMLElement): void { el.append(Object.assign(document.createElement('div'), { className: 'run-capsule-slot' })); }
