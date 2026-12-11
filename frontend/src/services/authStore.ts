import { useSyncExternalStore } from 'react'
import type { StaffLoginResponse, StaffUser } from '@metamate/shared'

/**
 * Staff sign-in (Admin / Support), kept in localStorage so it survives reloads for the token's
 * lifetime (12h). The backend re-checks the signed token on every request: this store only decides
 * what the UI shows. Prospects never use it; their pages use a session join key instead.
 */
const STORAGE_KEY = 'metamate:staff'

interface StoredSession {
  token: string
  expiresAt: string
  user: StaffUser
}

const listeners = new Set<() => void>()
let cached: StoredSession | null | undefined

function read(): StoredSession | null {
  if (cached !== undefined) return cached
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as StoredSession) : null
    cached = parsed && Date.parse(parsed.expiresAt) > Date.now() ? parsed : null
  } catch {
    cached = null
  }
  return cached
}

function emit(): void {
  for (const listener of listeners) listener()
}

export function saveStaffSession(login: StaffLoginResponse): void {
  cached = { token: login.token, expiresAt: login.expiresAt, user: login.user }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached))
  } catch {
    // Storage disabled: signed in for this page view only.
  }
  emit()
}

export function clearStaffSession(): void {
  cached = null
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  emit()
}

export function getStaffToken(): string | null {
  const session = read()
  if (session && Date.parse(session.expiresAt) <= Date.now()) {
    clearStaffSession()
    return null
  }
  return session?.token ?? null
}

export function getStaffUser(): StaffUser | null {
  return read()?.user ?? null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cached = undefined
      listener()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** The signed-in staff user, or null. Re-renders on sign-in / sign-out (also across tabs). */
export function useStaffUser(): StaffUser | null {
  return useSyncExternalStore(subscribe, getStaffUser, () => null)
}
