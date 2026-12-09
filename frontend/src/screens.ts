// Settings window, About, Welcome, Keyboard Shortcuts: lazily loaded screens. Owner: screens.
import { bindCommands } from './commands';

export function installScreens(): void {
  bindCommands({
    'app.settings': () => void import('./settings/settings').then((m) => m.openSettings()),
    'app.shortcuts': () => void import('./settings/settings').then((m) => m.openSettings('keyboard')),
    'app.about': () => void import('./settings/about').then((m) => m.openAbout()),
    'help.welcome': () => void import('./welcome-page').then((m) => m.openWelcomeDialog()),
  });
}
