const gallery = document.getElementById('template-gallery')
if (gallery) {
  const controls = document.querySelector('.template-controls')
  const previous = controls.querySelector('[data-gallery-previous]')
  const next = controls.querySelector('[data-gallery-next]')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const move = direction => {
    const card = gallery.querySelector('.template')
    const distance = card.getBoundingClientRect().width + parseFloat(getComputedStyle(gallery).columnGap)
    gallery.scrollBy({ left: direction * distance, behavior: reduced.matches ? 'instant' : 'smooth' })
  }
  const update = () => {
    previous.disabled = gallery.scrollLeft <= 5
    next.disabled = gallery.scrollLeft >= gallery.scrollWidth - gallery.clientWidth - 5
  }
  controls.hidden = false
  previous.addEventListener('click', () => move(-1))
  next.addEventListener('click', () => move(1))
  gallery.addEventListener('scroll', update, { passive: true })
  gallery.addEventListener('keydown', event => {
    if (event.target !== gallery || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    move(event.key === 'ArrowRight' ? 1 : -1)
  })
  new ResizeObserver(update).observe(gallery)
  update()
}
