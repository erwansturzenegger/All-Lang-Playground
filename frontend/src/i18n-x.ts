// Strings of the lazily loaded screens (extensions, first-run wizard, version manager, terminal extras).
// Kept apart from i18n.ts so they stay out of the initial bundle. English is the source of truth; French must define the same keys (checked by tsc).
import { lang, fill, type Lang } from './i18n';

const en = {
  'ext.search': 'Search extensions…', 'ext.searchAria': 'Search extensions', 'ext.refreshTip': 'Refresh the registry',
  'ext.f.all': 'All', 'ext.f.installed': 'Installed', 'ext.f.updates': 'Updates', 'ext.f.bundle': 'Bundle', 'ext.f.allBundles': 'All bundles',
  'bundle.web': 'Web', 'bundle.systems': 'Systems', 'bundle.jvm': 'JVM', 'bundle.dotnet': '.NET', 'bundle.data': 'Data', 'bundle.logic': 'Logic',
  'bundle.scripting': 'Scripting', 'bundle.mobile': 'Mobile', 'bundle.legacy': 'Legacy',
  'ext.regOk': 'Registry reachable', 'ext.regOff': 'Registry disabled', 'ext.regErr': 'Registry unreachable: {err}',
  'ext.regOffline': 'Only bundled and installed extensions are listed.', 'ext.release': 'release {v}', 'ext.signed': 'signed', 'ext.verified': 'verified',
  'ext.unsigned': 'unsigned', 'ext.fetched': 'fetched {time}', 'ext.core': 'core {v}',
  'ext.empty': 'No extension matches.', 'ext.loading': 'Loading…', 'ext.loadFail': 'Cannot load extensions: {err}',
  'ext.b.installed': 'installed', 'ext.b.update': 'update', 'ext.b.incompat': 'incompatible', 'ext.b.bundled': 'bundled', 'ext.b.registry': 'registry', 'ext.b.installing': 'installing…',
  'ext.tiobe': 'TIOBE #{n}', 'ext.back': 'Back to the list', 'ext.versions': 'Versions', 'ext.lts': 'LTS', 'ext.prebuilt': 'pre-built image', 'ext.localBuild': 'local build',
  'ext.install': 'Install', 'ext.installSel': 'Install selected', 'ext.update': 'Update', 'ext.uninstall': 'Uninstall',
  'ext.installedVersion': 'Installed: {v}', 'ext.latestVersion': 'Latest: {v}', 'ext.size': '~{n} MB', 'ext.incompatTip': 'Requires a newer core version',
  'ext.uninstallConfirm': 'Uninstall {name}?', 'ext.removeImages': 'Also remove its Docker images', 'ext.uninstalled': '{name} uninstalled', 'ext.updated': '{name} updated',
  'ext.pickVersions': 'Versions to install', 'ext.log': 'Progress', 'ext.noVersionPicked': 'Select at least one version', 'ext.homepage': 'Website', 'ext.tags': 'Tags',
  'job.installing': 'Installing {name}…', 'job.updating': 'Updating {name}…',
  'wz.title': 'Welcome to allLang Playground', 'wz.intro': 'Only the core (Bash shell and editor) is installed. Pick what to add now; you can install or remove languages at any time from the Extensions panel.',
  'wz.coreOnly': 'Core only', 'wz.coreOnlyDesc': 'Nothing else is downloaded. Recommended to start light.', 'wz.default': 'default',
  'wz.bundles': 'Choose bundles', 'wz.bundlesDesc': 'Install groups of languages in one go.', 'wz.includes': 'Includes', 'wz.fine': 'Fine selection',
  'wz.unknownSize': 'size unknown', 'wz.continue': 'Continue', 'wz.installN': 'Install {n} language(s)', 'wz.startCore': 'Start with the core only',
  'wz.offline': 'The registry is unreachable: only bundled extensions can be offered.', 'wz.none': 'No extension available.', 'wz.back': 'Back', 'wz.total': 'Estimated download: {size}',
  'wz.working': 'Starting…', 'wz.later': 'You can change this later in Extensions.',
  'lv.none': 'No language installed yet.', 'lv.browse': 'Browse extensions', 'lv.default': 'default', 'lv.setDefault': 'Use as default', 'lv.addVersion': '+ Add a version',
  'lv.noMore': 'No other version available', 'lv.confirmUninstall': 'Uninstall {name} {version}? Its Docker image will be removed.', 'lv.release': 'Release lines',
  'lv.loading': 'Loading versions…', 'lv.installVersion': 'Install {name} {version}', 'lv.installedShort': 'installed', 'lv.running': 'running', 'lv.ram': 'RAM',
  'tm.detected': 'detected', 'tm.notInstalled': 'not installed', 'tm.core': 'Core (bash)', 'tm.default': 'default',
  'tm.copy': 'Copy', 'tm.paste': 'Paste', 'tm.selectAll': 'Select all', 'tm.clear': 'Clear', 'tm.find': 'Find…',
  'tm.findAria': 'Find in terminal', 'tm.findPh': 'Find', 'tm.case': 'Match case', 'tm.regex': 'Regular expression', 'tm.prev': 'Previous match (Shift+Enter)',
  'tm.next': 'Next match (Enter)', 'tm.closeFind': 'Close (Esc)', 'tm.noMatch': 'No results', 'tm.matches': '{i}/{n}', 'tm.fileMissing': 'File not found: {path}',
  'tm.clipDenied': 'Clipboard access denied', 'tm.rename': 'Rename tab',
} as const;

export type XKey = keyof typeof en;

const fr: Record<XKey, string> = {
  'ext.search': 'Rechercher des extensions…', 'ext.searchAria': 'Rechercher des extensions', 'ext.refreshTip': 'Rafraîchir le registre',
  'ext.f.all': 'Toutes', 'ext.f.installed': 'Installées', 'ext.f.updates': 'Mises à jour', 'ext.f.bundle': 'Bundle', 'ext.f.allBundles': 'Tous les bundles',
  'bundle.web': 'Web', 'bundle.systems': 'Systèmes', 'bundle.jvm': 'JVM', 'bundle.dotnet': '.NET', 'bundle.data': 'Données', 'bundle.logic': 'Logique',
  'bundle.scripting': 'Scripts', 'bundle.mobile': 'Mobile', 'bundle.legacy': 'Historiques',
  'ext.regOk': 'Registre joignable', 'ext.regOff': 'Registre désactivé', 'ext.regErr': 'Registre injoignable : {err}',
  'ext.regOffline': 'Seules les extensions intégrées et installées sont listées.', 'ext.release': 'release {v}', 'ext.signed': 'signé', 'ext.verified': 'vérifié',
  'ext.unsigned': 'non signé', 'ext.fetched': 'récupéré {time}', 'ext.core': 'core {v}',
  'ext.empty': 'Aucune extension ne correspond.', 'ext.loading': 'Chargement…', 'ext.loadFail': 'Impossible de charger les extensions : {err}',
  'ext.b.installed': 'installée', 'ext.b.update': 'mise à jour', 'ext.b.incompat': 'incompatible', 'ext.b.bundled': 'intégrée', 'ext.b.registry': 'registre', 'ext.b.installing': 'installation…',
  'ext.tiobe': 'TIOBE n°{n}', 'ext.back': 'Retour à la liste', 'ext.versions': 'Versions', 'ext.lts': 'LTS', 'ext.prebuilt': 'image pré-construite', 'ext.localBuild': 'build local',
  'ext.install': 'Installer', 'ext.installSel': 'Installer la sélection', 'ext.update': 'Mettre à jour', 'ext.uninstall': 'Désinstaller',
  'ext.installedVersion': 'Installée : {v}', 'ext.latestVersion': 'Dernière : {v}', 'ext.size': '~{n} Mo', 'ext.incompatTip': 'Nécessite une version plus récente du core',
  'ext.uninstallConfirm': 'Désinstaller {name} ?', 'ext.removeImages': 'Supprimer aussi ses images Docker', 'ext.uninstalled': '{name} désinstallée', 'ext.updated': '{name} mise à jour',
  'ext.pickVersions': 'Versions à installer', 'ext.log': 'Progression', 'ext.noVersionPicked': 'Sélectionnez au moins une version', 'ext.homepage': 'Site web', 'ext.tags': 'Tags',
  'job.installing': 'Installation de {name}…', 'job.updating': 'Mise à jour de {name}…',
  'wz.title': 'Bienvenue dans allLang Playground', 'wz.intro': "Seul le core (shell Bash et éditeur) est installé. Choisissez ce qu'il faut ajouter maintenant ; vous pourrez installer ou retirer des langages à tout moment depuis le panneau Extensions.",
  'wz.coreOnly': 'Core uniquement', 'wz.coreOnlyDesc': "Rien d'autre n'est téléchargé. Recommandé pour démarrer léger.", 'wz.default': 'par défaut',
  'wz.bundles': 'Choisir des bundles', 'wz.bundlesDesc': 'Installer des groupes de langages en une fois.', 'wz.includes': 'Inclut', 'wz.fine': 'Sélection fine',
  'wz.unknownSize': 'taille inconnue', 'wz.continue': 'Continuer', 'wz.installN': 'Installer {n} langage(s)', 'wz.startCore': 'Démarrer avec le core seul',
  'wz.offline': 'Le registre est injoignable : seules les extensions intégrées peuvent être proposées.', 'wz.none': 'Aucune extension disponible.', 'wz.back': 'Retour', 'wz.total': 'Téléchargement estimé : {size}',
  'wz.working': 'Démarrage…', 'wz.later': 'Vous pourrez modifier ce choix plus tard dans Extensions.',
  'lv.none': "Aucun langage installé pour l'instant.", 'lv.browse': 'Parcourir les extensions', 'lv.default': 'défaut', 'lv.setDefault': 'Utiliser par défaut', 'lv.addVersion': '+ Ajouter une version',
  'lv.noMore': 'Aucune autre version disponible', 'lv.confirmUninstall': "Désinstaller {name} {version} ? Son image Docker sera supprimée.", 'lv.release': 'Release lines',
  'lv.loading': 'Chargement des versions…', 'lv.installVersion': 'Installer {name} {version}', 'lv.installedShort': 'installée', 'lv.running': 'actif', 'lv.ram': 'RAM',
  'tm.detected': 'détecté', 'tm.notInstalled': 'non installé', 'tm.core': 'Core (bash)', 'tm.default': 'défaut',
  'tm.copy': 'Copier', 'tm.paste': 'Coller', 'tm.selectAll': 'Tout sélectionner', 'tm.clear': 'Effacer', 'tm.find': 'Rechercher…',
  'tm.findAria': 'Rechercher dans le terminal', 'tm.findPh': 'Rechercher', 'tm.case': 'Respecter la casse', 'tm.regex': 'Expression régulière', 'tm.prev': 'Occurrence précédente (Maj+Entrée)',
  'tm.next': 'Occurrence suivante (Entrée)', 'tm.closeFind': 'Fermer (Échap)', 'tm.noMatch': 'Aucun résultat', 'tm.matches': '{i}/{n}', 'tm.fileMissing': 'Fichier introuvable : {path}',
  'tm.clipDenied': 'Accès au presse-papiers refusé', 'tm.rename': "Renommer l'onglet",
};

const dicts: Record<Lang, Record<XKey, string>> = { en, fr };
/** Translate a lazy-screen key. */
export const tx = (key: XKey, vars?: Record<string, string | number>): string => fill(dicts[lang][key], vars);
