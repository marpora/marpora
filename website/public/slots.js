// Optional screenshot replacement hook. The site works without JavaScript.
window.hallmarkSlots = replacements => {
  for (const [name, value] of Object.entries(replacements)) {
    const slot = document.querySelector(`[data-slot="${CSS.escape(name)}"]`)
    const image = slot?.querySelector('img')
    if (!image) continue
    image.src = typeof value === 'string' ? value : value.src
    image.alt = typeof value === 'object' && value.alt || slot.dataset.alt || ''
  }
}
