// Session history of the toasts (last 50), read by the notifications popover of the status bar.
export type NoteKind = 'info' | 'ok' | 'err';
export interface Note { id: number; kind: NoteKind; msg: string; at: number }

let list: Note[] = []; let unseenErr = false; let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Newest first. */
export const notifications = (): readonly Note[] => list;
export const hasUnseenErrors = () => unseenErr;
export const onNotifications = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function recordNote(kind: NoteKind, msg: string): void {
  list = [{ id: ++seq, kind, msg, at: Date.now() }, ...list].slice(0, 50); if (kind === 'err') unseenErr = true; emit();
}
export function markNotificationsSeen(): void { if (unseenErr) { unseenErr = false; emit(); } }
export function clearNotifications(): void { list = []; unseenErr = false; emit(); }
