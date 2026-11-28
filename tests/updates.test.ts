import { describe, expect, it, vi } from 'vitest'
import { UpdateController } from '../src/lib/updates'
const info = { version: '0.7.0', currentVersion: '0.6.0', notes: 'A new release' }
function setup() {
  const transport = { check: vi.fn().mockResolvedValue(info), download: vi.fn().mockResolvedValue(undefined), install: vi.fn().mockResolvedValue(undefined) }
  const changed = vi.fn(), controller = new UpdateController(transport, changed)
  return { controller, transport }
}
describe('shared update lifecycle', () => {
  it('checks, downloads, verifies, saves documents, then installs in order', async () => {
    const { controller: c, transport } = setup()
    await c.check(); expect(c.state.phase).toBe('available')
    const download = c.download()
    c.progress({ downloaded: 50, total: 100, verifying: false }); expect(c.state.progress).toBe(50)
    c.progress({ downloaded: 100, total: null, verifying: true }); expect(c.state.phase).toBe('verifying')
    await download; expect(c.state.phase).toBe('ready')
    const prepare = vi.fn(async () => { expect(transport.install).not.toHaveBeenCalled(); return true })
    await c.install(prepare)
    expect(prepare).toHaveBeenCalledOnce(); expect(transport.install).toHaveBeenCalledOnce(); expect(c.state.phase).toBe('installing')
  })
  it('canceling Save as preserves the downloaded update and never installs', async () => {
    const { controller: c, transport } = setup(); await c.check(); await c.download()
    await c.install(async () => false)
    expect(c.state.phase).toBe('ready'); expect(transport.install).not.toHaveBeenCalled()
    await c.install(async () => true); expect(transport.install).toHaveBeenCalledOnce()
  })
  it('failed signature/download or document save blocks installation', async () => {
    const { controller: c, transport } = setup(); await c.check()
    transport.download.mockRejectedValueOnce(new Error('Invalid signature'))
    await c.download(); await c.install(async () => true)
    expect(c.state.phase).toBe('error'); expect(transport.install).not.toHaveBeenCalled()
    await c.download(); await c.install(async () => { throw new Error('Disk full') })
    expect(c.state.phase).toBe('error'); expect(transport.install).not.toHaveBeenCalled()
  })
  it('offline automatic checks stay quiet and manual checks display errors', async () => {
    const { controller: c, transport } = setup(); transport.check.mockRejectedValue(new Error('offline'))
    await c.check(false); expect(c.state.phase).toBe('idle'); expect(c.state.error).toBeNull()
    await c.check(); expect(c.state.phase).toBe('error')
  })
  it('does not overlap checks or discard a verified download', async () => {
    const { controller: c, transport } = setup(); const first = c.check(); await c.check(); await first
    expect(transport.check).toHaveBeenCalledOnce()
    await c.download(); await c.check(); expect(transport.check).toHaveBeenCalledOnce()
    c.progress({ downloaded: 0, total: 0, verifying: false }); expect(c.state.phase).toBe('ready')
  })
})
