// Minimal typed i18n: English is the source of truth, French must define the same keys (checked by tsc).
const en = {
  'common.ok': 'OK', 'common.cancel': 'Cancel', 'common.close': 'Close', 'common.delete': 'Delete', 'common.ignore': 'Ignore',
  'common.refresh': 'Refresh', 'common.noResults': 'No results',
  'unit.b': 'B', 'unit.kb': 'KB', 'unit.mb': 'MB', 'unit.gb': 'GB',
  'panel.explorer': 'Explorer', 'panel.search': 'Search', 'panel.langs': 'Languages', 'panel.procs': 'Processes', 'panel.ports': 'Ports',
  'aria.sidebar': 'Side panel', 'aria.activities': 'Activities', 'aria.files': 'Files',
  'sash.side': 'Resize side panel', 'sash.bottom': 'Resize bottom panel',
  'act.theme': 'Light/dark theme', 'act.themeAria': 'Change theme', 'act.licenses': 'Third-party licenses', 'act.logout': 'Sign out',
  'act.language': 'Language: switch to {name}',
  'key.ctrlEnter': 'Ctrl+Enter',
  'cmd.run': 'Run file', 'cmd.stop': 'Stop execution', 'cmd.restart': 'Restart', 'cmd.save': 'Save', 'cmd.saveAll': 'Save all',
  'cmd.autosave': 'Toggle autosave', 'cmd.closeTab': 'Close tab', 'cmd.openFile': 'Open file…', 'cmd.grep': 'Search in files',
  'cmd.newFile': 'New file', 'cmd.importFolder': 'Import folder…', 'cmd.refreshTree': 'Refresh explorer', 'cmd.newTerm': 'New terminal (core)',
  'cmd.toggleBottom': 'Show/hide bottom panel', 'cmd.toggleSide': 'Show/hide side panel', 'cmd.showPanel': 'Show: {name}',
  'cmd.preview': 'Open preview', 'cmd.language': 'Language: {name}',
  'palette.placeholder': 'Command…', 'palette.fileAria': 'Open file', 'palette.cmdAria': 'Command palette',
  'toast.autosaveOn': 'Autosave enabled', 'toast.autosaveOff': 'Autosave disabled',
  'toast.deleted': 'Deleted', 'toast.examplesCreated': 'Examples created in examples/', 'toast.limitSaved': 'Memory limit saved',
  'toast.noLang': 'No language detected for this file', 'toast.notInstalled': '{name} is not installed',
  'toast.installed': '{id} installed', 'toast.installFailed': 'Installation of {id} failed',
  'editor.empty': 'Open a file from the explorer',
  'editor.hint': 'Ctrl+P open · Ctrl+Shift+P commands · Ctrl+Enter run · Ctrl+` terminal',
  'err.network': 'Network unavailable', 'err.401': 'Not signed in', 'err.403': 'Permission denied', 'err.404': 'Not found',
  'err.413': 'File too large', 'err.500': 'Server error', 'err.50x': 'Server unavailable',
  'err.tooBig': 'File too large (> 5 MB)', 'err.openFailed': 'Cannot open: {err}', 'err.binary': 'Binary file: not opened',
  'err.saveFailed': 'Failed to save {name}: {err}', 'err.readDir': 'Cannot read "{dir}": {err}',
  'confirm.unsaved': '{name} has unsaved changes. Close without saving?',
  'confirm.deleteFile': 'Delete file "{name}"?', 'confirm.deleteFolder': 'Delete folder "{name}"?',
  'confirm.skipIgnored': '{n} file(s) in {names}. Ignore them? (Cancel = upload anyway)',
  'confirm.killSession': 'This session is still running. Kill and close it?',
  'confirm.installNow': '{name} is not installed. Install it now?',
  'confirm.uninstall': 'Uninstall {name}? The Docker image will be removed.',
  'preview.title': 'Preview', 'preview.url': 'URL', 'preview.reload': 'Reload', 'preview.newTab': 'Open in a new tab',
  'tab.closeOthers': 'Close others', 'tab.closeAll': 'Close all',
  'tree.newFileName': 'New file name', 'tree.newFolderName': 'New folder name', 'tree.rename': 'Rename',
  'tip.newFile': 'New file', 'tip.newFolder': 'New folder', 'tip.importFiles': 'Import files', 'tip.importFolder': 'Import folder',
  'menu.newFile': 'New file…', 'menu.newFolder': 'New folder…', 'menu.importFiles': 'Import files…', 'menu.importFolder': 'Import folder…',
  'menu.rename': 'Rename (F2)', 'menu.download': 'Download', 'menu.copyPath': 'Copy path', 'menu.terminalHere': 'Terminal here',
  'upload.sending': 'Uploading {n} file(s)…', 'upload.progress': 'Uploading… {sent}/{total}', 'upload.done': '{n} file(s) uploaded',
  'welcome.empty': 'Empty workspace.', 'welcome.offer': 'Create examples (JS, Python, Java, Go, Rust, C)?', 'welcome.create': 'Create examples',
  'example.greeting': 'Hello', 'example.world': 'world', 'example.bang': '!',
  'lang.text': 'Text', 'lang.notInstalled': 'not installed', 'lang.installed': 'installed', 'lang.active': 'active', 'lang.building': 'building…',
  'lang.install': 'Install', 'lang.uninstall': 'Uninstall', 'lang.uninstalling': 'Uninstall', 'lang.start': 'Start', 'lang.stop': 'Stop',
  'lang.starting': 'Start', 'lang.stopping': 'Stop', 'lang.limit': 'Limit', 'lang.memMax': 'Max mem.', 'lang.memLimit': 'Memory limit (MB)',
  'lang.image': 'Image', 'lang.stopped': 'stopped', 'lang.buildLogs': 'Build logs', 'lang.buildRunning': 'Build in progress…',
  'search.searching': 'Searching…', 'search.placeholder': 'Search…', 'search.names': 'Names', 'search.content': 'Content',
  'procs.session': 'session', 'procs.filter': 'Filter…', 'procs.filterAria': 'Filter processes', 'procs.command': 'Command', 'procs.langSession': 'Lang · session',
  'ports.open': 'Open', 'ports.preview': 'Preview', 'ports.none': 'No listening ports', 'ports.placeholder': 'Port (e.g. 8080)',
  'ports.manual': 'Manual port', 'ports.invalid': 'Invalid port',
  'run.lang': 'Language', 'run.langEditable': 'Language (editable)', 'run.langNotInstalled': 'Language not installed', 'run.command': 'Command',
  'run.memTitle': 'Memory limit (MB, optional)', 'run.run': 'Run', 'run.runTitle': 'Run (Ctrl+Enter)', 'run.stop': 'Stop',
  'sess.running': 'running', 'sess.exited': 'finished (code {code})', 'sess.killed': 'killed', 'sess.oom': 'OOM: out of memory', 'sess.error': 'error',
  'sess.none': 'No session', 'sess.peak': 'peak', 'sess.wsDown': 'WS disconnected', 'sess.kill': 'Kill', 'sess.restart': 'Restart',
  'sess.close': 'Close session', 'sess.killClose': 'Kill and close', 'sess.shell': 'shell',
  'term.new': 'New terminal (choose language)', 'term.label': 'Terminal', 'bottom.collapse': 'Collapse (Ctrl+`)',
  'sb.memTitle': 'Container memory', 'sb.sessions_one': '{n} session', 'sb.sessions_other': '{n} sessions',
  'sb.tabs_one': '{n} tab', 'sb.tabs_other': '{n} tabs', 'sb.pos': 'Ln {line}, Col {col}', 'sb.sel': '({n} sel.)',
  'sb.live': 'live', 'sb.connecting': 'connecting…', 'sb.offline': 'offline',
  'panel.plugins': 'Extensions', 'cmd.projectVersion': 'Change version for this project',
  'run.version': 'Version', 'run.verTitle': 'Language version (release line)', 'run.useProject': 'Use for this project',
  'run.useProjectTitle': 'Save this version in .alllang.json for this project', 'run.projSaved': 'Version saved for this project',
  'run.src.request': 'selected', 'run.src.default': 'default', 'run.src.alllang.json': 'project', 'run.noVersions': 'No version available',
  'run.verMissing': '{name} is not installed.', 'run.installVersion': 'Install {name}', 'tab.rename': 'Double-click to rename', 'sb.verTitle': 'Language version (click to change)',
} as const;

export type Key = keyof typeof en;
export type Lang = 'en' | 'fr';
export const LANGS: Record<Lang, string> = { en: 'English', fr: 'Français' };

const fr: Record<Key, string> = {
  'common.ok': 'OK', 'common.cancel': 'Annuler', 'common.close': 'Fermer', 'common.delete': 'Supprimer', 'common.ignore': 'Ignorer',
  'common.refresh': 'Rafraîchir', 'common.noResults': 'Aucun résultat',
  'unit.b': 'o', 'unit.kb': 'Ko', 'unit.mb': 'Mo', 'unit.gb': 'Go',
  'panel.explorer': 'Explorateur', 'panel.search': 'Recherche', 'panel.langs': 'Langages', 'panel.procs': 'Processus', 'panel.ports': 'Ports',
  'aria.sidebar': 'Panneau latéral', 'aria.activities': 'Activités', 'aria.files': 'Fichiers',
  'sash.side': 'Redimensionner le panneau latéral', 'sash.bottom': 'Redimensionner le panneau bas',
  'act.theme': 'Thème clair/sombre', 'act.themeAria': 'Changer de thème', 'act.licenses': 'Licences tierces', 'act.logout': 'Déconnexion',
  'act.language': 'Langue : passer en {name}',
  'key.ctrlEnter': 'Ctrl+Entrée',
  'cmd.run': 'Exécuter le fichier', 'cmd.stop': "Arrêter l'exécution", 'cmd.restart': 'Relancer', 'cmd.save': 'Enregistrer', 'cmd.saveAll': 'Tout enregistrer',
  'cmd.autosave': "Basculer l'enregistrement automatique", 'cmd.closeTab': "Fermer l'onglet", 'cmd.openFile': 'Ouvrir un fichier…', 'cmd.grep': 'Rechercher dans les fichiers',
  'cmd.newFile': 'Nouveau fichier', 'cmd.importFolder': 'Importer un dossier…', 'cmd.refreshTree': "Rafraîchir l'explorateur", 'cmd.newTerm': 'Nouveau terminal (core)',
  'cmd.toggleBottom': 'Afficher/masquer le panneau bas', 'cmd.toggleSide': 'Afficher/masquer le panneau latéral', 'cmd.showPanel': 'Afficher : {name}',
  'cmd.preview': 'Ouvrir un aperçu', 'cmd.language': 'Langue : {name}',
  'palette.placeholder': 'Commande…', 'palette.fileAria': 'Ouvrir un fichier', 'palette.cmdAria': 'Palette de commandes',
  'toast.autosaveOn': 'Enregistrement automatique activé', 'toast.autosaveOff': 'Enregistrement automatique désactivé',
  'toast.deleted': 'Supprimé', 'toast.examplesCreated': 'Exemples créés dans examples/', 'toast.limitSaved': 'Limite mémoire enregistrée',
  'toast.noLang': 'Aucun langage détecté pour ce fichier', 'toast.notInstalled': "{name} n'est pas installé",
  'toast.installed': '{id} installé', 'toast.installFailed': "Installation de {id} échouée",
  'editor.empty': "Ouvrez un fichier depuis l'explorateur",
  'editor.hint': 'Ctrl+P ouvrir · Ctrl+Shift+P commandes · Ctrl+Entrée exécuter · Ctrl+` terminal',
  'err.network': 'Réseau indisponible', 'err.401': 'Non authentifié', 'err.403': 'Permission refusée', 'err.404': 'Introuvable',
  'err.413': 'Fichier trop volumineux', 'err.500': 'Erreur serveur', 'err.50x': 'Serveur indisponible',
  'err.tooBig': 'Fichier trop volumineux (> 5 Mo)', 'err.openFailed': 'Ouverture impossible : {err}', 'err.binary': 'Fichier binaire : ouverture refusée',
  'err.saveFailed': 'Échec sauvegarde {name} : {err}', 'err.readDir': 'Lecture de "{dir}" : {err}',
  'confirm.unsaved': '{name} a des modifications non enregistrées. Fermer sans sauvegarder ?',
  'confirm.deleteFile': 'Supprimer le fichier "{name}" ?', 'confirm.deleteFolder': 'Supprimer le dossier "{name}" ?',
  'confirm.skipIgnored': '{n} fichier(s) dans {names}. Les ignorer ? (Annuler = les envoyer quand même)',
  'confirm.killSession': 'Cette session tourne encore. La tuer et la fermer ?',
  'confirm.installNow': "{name} n'est pas installé. L'installer maintenant ?",
  'confirm.uninstall': "Désinstaller {name} ? L'image Docker sera supprimée.",
  'preview.title': 'Aperçu', 'preview.url': 'URL', 'preview.reload': 'Recharger', 'preview.newTab': 'Ouvrir dans un nouvel onglet',
  'tab.closeOthers': 'Fermer les autres', 'tab.closeAll': 'Tout fermer',
  'tree.newFileName': 'Nom du nouveau fichier', 'tree.newFolderName': 'Nom du nouveau dossier', 'tree.rename': 'Renommer',
  'tip.newFile': 'Nouveau fichier', 'tip.newFolder': 'Nouveau dossier', 'tip.importFiles': 'Importer des fichiers', 'tip.importFolder': 'Importer un dossier',
  'menu.newFile': 'Nouveau fichier…', 'menu.newFolder': 'Nouveau dossier…', 'menu.importFiles': 'Importer des fichiers…', 'menu.importFolder': 'Importer un dossier…',
  'menu.rename': 'Renommer (F2)', 'menu.download': 'Télécharger', 'menu.copyPath': 'Copier le chemin', 'menu.terminalHere': 'Terminal ici',
  'upload.sending': 'Envoi de {n} fichier(s)…', 'upload.progress': 'Envoi… {sent}/{total}', 'upload.done': '{n} fichier(s) envoyé(s)',
  'welcome.empty': 'Workspace vide.', 'welcome.offer': 'Créer des exemples (JS, Python, Java, Go, Rust, C) ?', 'welcome.create': 'Créer les exemples',
  'example.greeting': 'Bonjour', 'example.world': 'monde', 'example.bang': ' !',
  'lang.text': 'Texte', 'lang.notInstalled': 'non installé', 'lang.installed': 'installé', 'lang.active': 'actif', 'lang.building': 'build…',
  'lang.install': 'Installer', 'lang.uninstall': 'Désinstaller', 'lang.uninstalling': 'Désinstallation', 'lang.start': 'Démarrer', 'lang.stop': 'Arrêter',
  'lang.starting': 'Démarrage', 'lang.stopping': 'Arrêt', 'lang.limit': 'Limite', 'lang.memMax': 'Mém. max', 'lang.memLimit': 'Limite mémoire (Mo)',
  'lang.image': 'Image', 'lang.stopped': 'arrêté', 'lang.buildLogs': 'Logs du build', 'lang.buildRunning': 'Build en cours…',
  'search.searching': 'Recherche…', 'search.placeholder': 'Rechercher…', 'search.names': 'Noms', 'search.content': 'Contenu',
  'procs.session': 'session', 'procs.filter': 'Filtrer…', 'procs.filterAria': 'Filtrer les processus', 'procs.command': 'Commande', 'procs.langSession': 'Lang · session',
  'ports.open': 'Ouvrir', 'ports.preview': 'Aperçu', 'ports.none': 'Aucun port en écoute', 'ports.placeholder': 'Port (ex. 8080)',
  'ports.manual': 'Port manuel', 'ports.invalid': 'Port invalide',
  'run.lang': 'Langage', 'run.langEditable': 'Langage (modifiable)', 'run.langNotInstalled': 'Langage non installé', 'run.command': 'Commande',
  'run.memTitle': 'Limite mémoire (Mo, optionnel)', 'run.run': 'Exécuter', 'run.runTitle': 'Exécuter (Ctrl+Entrée)', 'run.stop': 'Arrêter',
  'sess.running': 'en cours', 'sess.exited': 'terminé (code {code})', 'sess.killed': 'tué', 'sess.oom': 'OOM : mémoire dépassée', 'sess.error': 'erreur',
  'sess.none': 'Aucune session', 'sess.peak': 'pic', 'sess.wsDown': 'WS déconnecté', 'sess.kill': 'Tuer', 'sess.restart': 'Relancer',
  'sess.close': 'Fermer la session', 'sess.killClose': 'Tuer et fermer', 'sess.shell': 'shell',
  'term.new': 'Nouveau terminal (choix du langage)', 'term.label': 'Terminal', 'bottom.collapse': 'Replier (Ctrl+`)',
  'sb.memTitle': 'Mémoire du conteneur', 'sb.sessions_one': '{n} session', 'sb.sessions_other': '{n} sessions',
  'sb.tabs_one': '{n} onglet', 'sb.tabs_other': '{n} onglets', 'sb.pos': 'Ln {line}, Col {col}', 'sb.sel': '({n} sél.)',
  'sb.live': 'live', 'sb.connecting': 'connexion…', 'sb.offline': 'hors ligne',
  'panel.plugins': 'Extensions', 'cmd.projectVersion': 'Changer de version pour ce projet',
  'run.version': 'Version', 'run.verTitle': 'Version du langage (release line)', 'run.useProject': 'Utiliser pour ce projet',
  'run.useProjectTitle': 'Enregistrer cette version dans .alllang.json pour ce projet', 'run.projSaved': 'Version enregistrée pour ce projet',
  'run.src.request': 'choisie', 'run.src.default': 'défaut', 'run.src.alllang.json': 'projet', 'run.noVersions': 'Aucune version disponible',
  'run.verMissing': "{name} n'est pas installé.", 'run.installVersion': 'Installer {name}', 'tab.rename': 'Double-clic pour renommer', 'sb.verTitle': 'Version du langage (cliquer pour changer)',
};

const dicts: Record<Lang, Record<Key, string>> = { en, fr };
type Vars = Record<string, string | number>;
type PluralBase = Key extends infer K ? K extends `${infer B}_one` ? B : never : never;

function detect(): Lang {
  try { const s = localStorage.getItem('pg.lang'); if (s === 'en' || s === 'fr') return s; } catch { /* storage unavailable */ }
  const m = /(?:^|;\s*)pg_lang=(en|fr)\b/.exec(document.cookie); if (m) return m[1] as Lang;
  return navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}
export const lang: Lang = detect();
document.documentElement.lang = lang;

export const fill = (s: string, v?: Vars) => v ? s.replace(/\{(\w+)\}/g, (m, k: string) => k in v ? String(v[k]) : m) : s;
/** Translate a key, interpolating `{name}` placeholders. */
export const t = (key: Key, vars?: Vars): string => fill(dicts[lang][key], vars);
/** Plural form: looks up `<base>_one` / `<base>_other`; `{n}` is filled automatically. */
export const tn = (base: PluralBase, n: number, vars?: Vars): string =>
  fill(dicts[lang][`${base}_${new Intl.PluralRules(lang).select(n) === 'one' ? 'one' : 'other'}` as Key], { n, ...vars });

/** Persist the language (localStorage + cookie shared with the login page) and reload to re-render everything. */
export function setLang(l: Lang): void {
  try { localStorage.setItem('pg.lang', l); } catch { /* ignore */ }
  document.cookie = `pg_lang=${l}; path=/; max-age=31536000; samesite=lax`;
  location.reload();
}
