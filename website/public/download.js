// Resolve only when someone opens a download link; the homepage stays static.
async function downloadLatest() {
  const fallback = document.getElementById('download-fallback')
  try {
    const response = await fetch('https://api.github.com/repos/marpora/marpora/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('Release lookup unavailable')
    const release = await response.json()
    if (release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) throw new Error('Invalid stable release')
    const name = document.body.dataset.installer.replace('{version}', release.tag_name.slice(1))
    const asset = release.assets?.find(item => item.name === name && item.state === 'uploaded' && item.size > 0)
    const expected = `https://github.com/marpora/marpora/releases/download/${release.tag_name}/${name}`
    if (!asset || asset.browser_download_url !== expected) throw new Error('Installer unavailable')
    fallback.href = expected
    fallback.textContent = name
    document.getElementById('download-status').textContent = name
    window.location.assign(expected)
  } catch {
    // GitHub outages, missing assets, rate limits and disabled JS all leave a
    // working latest-release link instead of sending visitors to a stale file.
    fallback.focus()
  }
}
void downloadLatest()
