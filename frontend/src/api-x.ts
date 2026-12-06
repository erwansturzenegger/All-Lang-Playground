// Plugin registry, language versions and first-run API (lazily loaded). See docs/PLUGINS.md §9.
import { json, A } from './api';

export interface PluginVersion { version: string; label?: string; lts?: boolean; installed: boolean; prebuilt?: boolean }
export interface Plugin {
  id: string; type: string; name: string; icon: string; description: { en: string; fr?: string }; tags: string[]; bundles: string[]; tiobe: number | null;
  latestVersion: string; installedVersion: string | null; source: 'registry' | 'bundled'; updateAvailable: boolean; compatible: boolean; sizeMB?: number;
  language?: { id: string; defaultVersion: string; versions: PluginVersion[]; codemirror?: string };
}
export interface Registry { url: string; ok: boolean; error?: string; release?: string; fetchedAt?: string; signed?: boolean; verified?: boolean }
export interface PluginsResp { registry: Registry; firstRun: boolean; coreVersion: string; plugins: Plugin[] }
export interface LangConfig { version: string; memLimitMB?: number; default?: boolean }

const P = `${A}/plugins`;
export const px = {
  plugins: () => json<PluginsResp>('GET', P),
  refresh: () => json<PluginsResp>('POST', `${P}/refresh`),
  install: (id: string, versions?: string[]) => json<{ jobId: string }>('POST', `${P}/${id}/install`, versions?.length ? { versions } : {}),
  update: (id: string) => json<{ jobId: string }>('POST', `${P}/${id}/update`),
  uninstall: (id: string, removeImages: boolean) => json<{ ok: boolean }>('POST', `${P}/${id}/uninstall`, { removeImages }),
  firstRun: (plugins: string[]) => json<{ jobIds: string[] }>('POST', `${A}/firstrun`, { plugins }),
  langInstall: (id: string, version: string) => json<{ jobId: string }>('POST', `${A}/langs/${id}/install`, { version }),
  langUninstall: (id: string, version: string) => json<{ ok: boolean }>('POST', `${A}/langs/${id}/uninstall`, { version }),
  langStart: (id: string, version: string) => json<{ ok: boolean }>('POST', `${A}/langs/${id}/start`, { version }),
  langStop: (id: string, version: string) => json<{ ok: boolean }>('POST', `${A}/langs/${id}/stop`, { version }),
  langConfig: (id: string, c: LangConfig) => json<{ ok: boolean }>('PUT', `${A}/langs/${id}/config`, c),
  projectVersion: (path: string, lang: string, version: string) => json<{ ok?: boolean }>('POST', `${A}/project/version`, { path, lang, version }),
};
