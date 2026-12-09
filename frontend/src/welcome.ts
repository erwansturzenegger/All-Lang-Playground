// Welcome page shown in the editor area when no tab is open. Owner: screens. The page itself loads on demand.
export function renderWelcome(el: HTMLElement): void { void import('./welcome-page').then((m) => m.mountWelcome(el)); }
