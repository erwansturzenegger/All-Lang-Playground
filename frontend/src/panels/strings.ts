// Strings of the lazily loaded side panels (search, processes, ports, run and debug, languages, extensions chrome).
import { defineDict } from '../i18n';

export const ps = defineDict({
  'sr.hintContent': 'Search the contents of every file in the workspace.', 'sr.hintNames': 'Find a file by its name.', 'sr.shortcut': 'Shortcut: {keys}', 'sr.mode': 'Search in',
  'sr.results': '{n} results in {f} files', 'sr.clear': 'Clear',
  'pr.pid': 'PID', 'pr.cpu': 'CPU', 'pr.mem': 'Memory', 'pr.empty': 'No processes are running.', 'pr.emptyHint': 'Processes started by your terminals and runs appear here.', 'pr.noMatch': 'No process matches.',
  'pr.kill': 'Kill (TERM)', 'pr.force': 'Force Kill (KILL)', 'pr.refresh': 'Refresh', 'pr.sent': 'Signal sent to {pid}',
  'po.emptyHint': 'Servers started in a terminal or a run appear here, with a link to open them.', 'po.openTab': 'Open in Browser', 'po.go': 'Open port', 'po.preview': 'Open in Preview', 'po.forwarded': 'Listening ports',
  'db.start': 'Start Debugging', 'db.continue': 'Continue', 'db.pause': 'Pause', 'db.stepOver': 'Step Over', 'db.stepInto': 'Step Into', 'db.stepOut': 'Step Out', 'db.restart': 'Restart', 'db.stop': 'Stop',
  'db.state': 'Debugger state', 'db.idleHint': 'Press {keys} to debug the current file, or click in the gutter to set breakpoints.',
  'lg.addVersion': 'Add Version', 'lg.running': 'Running', 'lg.installedBadge': 'Installed', 'lg.setDefault': 'Default version', 'lg.log': 'Show log',
  'ex.registry': 'Registry', 'ex.filter': 'Filter',
}, {
  'sr.hintContent': 'Recherchez dans le contenu de tous les fichiers de l’espace de travail.', 'sr.hintNames': 'Trouvez un fichier par son nom.', 'sr.shortcut': 'Raccourci : {keys}', 'sr.mode': 'Rechercher dans',
  'sr.results': '{n} résultats dans {f} fichiers', 'sr.clear': 'Effacer',
  'pr.pid': 'PID', 'pr.cpu': 'CPU', 'pr.mem': 'Mémoire', 'pr.empty': 'Aucun processus en cours.', 'pr.emptyHint': 'Les processus lancés par vos terminaux et exécutions apparaissent ici.', 'pr.noMatch': 'Aucun processus ne correspond.',
  'pr.kill': 'Arrêter (TERM)', 'pr.force': 'Forcer l’arrêt (KILL)', 'pr.refresh': 'Actualiser', 'pr.sent': 'Signal envoyé à {pid}',
  'po.emptyHint': 'Les serveurs lancés dans un terminal ou une exécution apparaissent ici, avec un lien pour les ouvrir.', 'po.openTab': 'Ouvrir dans le navigateur', 'po.go': 'Ouvrir le port', 'po.preview': 'Ouvrir dans l’aperçu', 'po.forwarded': 'Ports en écoute',
  'db.start': 'Démarrer le débogage', 'db.continue': 'Continuer', 'db.pause': 'Pause', 'db.stepOver': 'Pas à pas principal', 'db.stepInto': 'Pas à pas détaillé', 'db.stepOut': 'Pas à pas sortant', 'db.restart': 'Redémarrer', 'db.stop': 'Arrêter',
  'db.state': 'État du débogueur', 'db.idleHint': 'Appuyez sur {keys} pour déboguer le fichier courant, ou cliquez dans la marge pour placer des points d’arrêt.',
  'lg.addVersion': 'Ajouter une version', 'lg.running': 'Actif', 'lg.installedBadge': 'Installé', 'lg.setDefault': 'Version par défaut', 'lg.log': 'Afficher le journal',
  'ex.registry': 'Registre', 'ex.filter': 'Filtrer',
});
