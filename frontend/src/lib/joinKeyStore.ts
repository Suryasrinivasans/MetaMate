/**
 * Holds demo join keys for the current browser tab only (sessionStorage: cleared when the tab
 * closes, not shared with other tabs, never sent anywhere except the join/start/end API bodies).
 * Lets a reload rejoin the same meeting. LiveKit tokens are never stored: they're fetched on join.
 */
const storageKey = (sessionId: string) => `metamate:joinKey:${sessionId}`

export function saveJoinKey(sessionId: string, joinKey: string): void {
  try {
    sessionStorage.setItem(storageKey(sessionId), joinKey)
  } catch {
    // Storage disabled: the key only lives for this page view.
  }
}

export function loadJoinKey(sessionId: string): string | null {
  try {
    return sessionStorage.getItem(storageKey(sessionId))
  } catch {
    return null
  }
}

export function forgetJoinKey(sessionId: string): void {
  try {
    sessionStorage.removeItem(storageKey(sessionId))
  } catch {
    // ignore
  }
}

/** Router state handed to /demo/:id by an in-app click (that click counts as the media gesture). */
export interface DemoRoomEntryState {
  autoJoin: true
  productName: string
}
