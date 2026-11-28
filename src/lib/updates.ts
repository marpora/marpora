import { invoke } from '@tauri-apps/api/core'
export interface UpdateInfo { version: string; currentVersion: string; notes: string }
export interface UpdateProgress { downloaded: number; total: number | null; verifying: boolean }
export type UpdatePhase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'verifying' | 'ready' | 'preparing' | 'installing' | 'error'
export interface UpdateState { phase: UpdatePhase; update: UpdateInfo | null; progress: number | null; error: unknown }
export interface UpdateTransport { check(): Promise<UpdateInfo | null>; download(): Promise<void>; install(): Promise<void> }
export const nativeUpdates: UpdateTransport = {
  check: () => invoke('check_update'), download: () => invoke('download_update'), install: () => invoke('install_update'),
}
/** One state machine on all platforms; Tauri handles the native installer. */
export class UpdateController {
  state: UpdateState = { phase: 'idle', update: null, progress: null, error: null }
  private working = false
  constructor(private readonly transport: UpdateTransport, private readonly changed: (state: UpdateState) => void) {}
  private set(patch: Partial<UpdateState>) { this.state = { ...this.state, ...patch }; this.changed(this.state) }
  async check(manual = true) {
    if (this.working || ['ready','installing'].includes(this.state.phase)) return
    this.working = true; this.set({ phase: 'checking', error: null })
    try { const update = await this.transport.check(); this.set({ phase: update ? 'available' : 'current', update }) }
    catch (error) { this.set({ phase: manual ? 'error' : this.state.update ? 'available' : 'idle', error: manual ? error : null }) }
    finally { this.working = false }
  }
  progress(value: UpdateProgress) {
    if (!['downloading','verifying'].includes(this.state.phase)) return
    this.set({ phase: value.verifying ? 'verifying' : 'downloading', progress: value.total && value.total > 0 ? Math.min(100, Math.max(0, value.downloaded / value.total * 100)) : null })
  }
  async download() {
    if (this.working || !this.state.update || !['available','error'].includes(this.state.phase)) return
    this.working = true; this.set({ phase: 'downloading', error: null, progress: null })
    try { await this.transport.download(); this.set({ phase: 'ready', progress: 100 }) }
    catch (error) { this.set({ phase: 'error', error }) }
    finally { this.working = false }
  }
  async install(prepare: () => Promise<boolean>) {
    if (this.working || this.state.phase !== 'ready') return
    this.working = true; this.set({ phase: 'preparing', error: null })
    try {
      if (!await prepare()) { this.set({ phase: 'ready' }); return }
      this.set({ phase: 'installing' }); await this.transport.install()
    } catch (error) { this.set({ phase: 'error', error }) }
    finally { this.working = false }
  }
}
