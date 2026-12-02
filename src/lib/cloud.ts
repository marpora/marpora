// Marpora Cloud: optional teacher account. Desktop only for now; the sign-in
// token lives in the OS keychain through native commands, never in browser
// storage. Editing, presenting and live sessions work without an account.
// Service: cloud/README.md. Design: docs/accounts-design.md.
import { desktop } from './files'

export const cloudServiceUrl: string = (import.meta.env.VITE_MARPORA_CLOUD_URL as string | undefined) || 'https://api.marpora.com'
/** Sign-in is offered in the desktop app only. */
export const cloudAvailable = desktop

export interface CloudDevice { id: string; name: string; createdAt: string; lastUsedAt: string; expiresAt: string; current: boolean }
export interface CloudAccount { email: string; createdAt: string; devices: CloudDevice[] }

/** A service refusal (`code` from the API) or `offline` when it could not be reached. */
export class CloudError extends Error {
  constructor(readonly code: string, readonly status: number) { super(`MARPORA_CLOUD:${code}`) }
}

async function call<T>(method: string, path: string, options: { body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (options.token) headers.authorization = `Bearer ${options.token}`
  let response: Response
  try {
    response = await fetch(`${cloudServiceUrl}/v1${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body), cache: 'no-store' })
  } catch { throw new CloudError('offline', 0) }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok) throw new CloudError(data?.error || 'internal', response.status)
  return data as T
}

export const requestCode = (email: string, invite: string, language: string) =>
  call<{ ok: true }>('POST', '/auth/code', { body: { email, invite: invite.trim() || undefined, language } })
export const verifyCode = (email: string, code: string, device: string) =>
  call<{ token: string; email: string; expiresAt: string }>('POST', '/auth/verify', { body: { email, code, device } })
export const fetchAccount = (token: string) => call<CloudAccount>('GET', '/me', { token })
export const signOutToken = (token: string) => call<void>('POST', '/auth/logout', { token })
export const revokeDevice = (token: string, id: string) => call<void>('DELETE', `/me/devices/${encodeURIComponent(id)}`, { token })
export const deleteCloudAccount = (token: string, code: string) => call<void>('DELETE', '/me', { token, body: { code } })

export interface CloudCourse { id: string; name: string; createdAt: string; archived: boolean; records: number }
export const listCourses = (token: string) => call<{ courses: CloudCourse[] }>('GET', '/courses', { token }).then(result => result.courses)
export const createCourse = (token: string, name: string) => call<CloudCourse>('POST', '/courses', { token, body: { name } })
export const putRecord = (token: string, id: string, course: string | null, record: unknown) =>
  call<{ id: string }>('PUT', `/records/${encodeURIComponent(id)}`, { token, body: { course, record } })

export interface CloudRecordSummary {
  id: string; course: string | null; title: string | null; deckFile: string | null
  startedAt: string; endedAt: string; participants: number; polls: number; signals: number; lost: number; fast: number; uploadedAt: string
}
/** One page of records, newest first; `next` is the `before` value for the following page. */
export const listRecords = (token: string, course: string | 'none', before?: string | null) => {
  const query = new URLSearchParams({ course, limit: '50', ...(before ? { before } : {}) })
  return call<{ records: CloudRecordSummary[]; next: string | null }>('GET', `/records?${query}`, { token })
}
export const getRecord = (token: string, id: string) => call<CloudRecordSummary & { record: unknown }>('GET', `/records/${encodeURIComponent(id)}`, { token })
export const deleteRecord = (token: string, id: string) => call<void>('DELETE', `/records/${encodeURIComponent(id)}`, { token })

async function native<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(command, args)
}
export const storedToken = () => native<string | null>('account_token_get')
export const storeToken = (token: string) => native<void>('account_token_set', { token })
export const forgetToken = () => native<void>('account_token_delete')

/** A label for this installation in the device list; no host names or user names. */
export function deviceLabel(userAgent = navigator.userAgent): string {
  const system = /Mac OS X|Macintosh/.test(userAgent) ? 'Mac' : /Windows/.test(userAgent) ? 'Windows' : /Linux/.test(userAgent) ? 'Linux' : 'Desktop'
  return `${system} · Marpora`
}

// Shown while offline so a signed-in teacher still sees who they are. Not secret.
const emailKey = 'marpora.cloud.email'
export function rememberedEmail(): string | null { try { return localStorage.getItem(emailKey) } catch { return null } }
export function rememberEmail(email: string | null) {
  try { if (email) localStorage.setItem(emailKey, email); else localStorage.removeItem(emailKey) } catch { /* Optional. */ }
}

/** Message key for a cloud failure. */
export function cloudErrorKey(error: unknown): 'accountErrorCode' | 'accountErrorInvite' | 'accountErrorEmail' | 'accountErrorLimit' | 'accountErrorOffline' | 'accountErrorSignedOut' | 'accountErrorFailed' {
  const code = error instanceof CloudError ? error.code : ''
  if (code === 'invalid_code') return 'accountErrorCode'
  if (code === 'invalid_invite') return 'accountErrorInvite'
  if (code === 'invalid_email') return 'accountErrorEmail'
  if (code === 'too_many_requests') return 'accountErrorLimit'
  if (code === 'offline') return 'accountErrorOffline'
  if (code === 'unauthorized') return 'accountErrorSignedOut'
  return 'accountErrorFailed'
}
