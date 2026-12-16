const CROSSING_MS = 700

/**
 * Carries a booked block from the customer's times to its place in the calendar.
 * Both sides share one time axis, so on a wide screen it only moves sideways.
 */
export async function flyTo(target: HTMLElement, from: DOMRect, layer: HTMLElement): Promise<void> {
  const to = target.getBoundingClientRect()
  if (to.width === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const clone = target.cloneNode(true) as HTMLElement
  clone.removeAttribute('data-arriving')
  clone.removeAttribute('data-entry')
  clone.classList.add('is-flying')
  clone.setAttribute('aria-hidden', 'true')
  clone.inert = true
  Object.assign(clone.style, {
    position: 'fixed',
    inset: 'auto',
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
    transition: 'none',
    transformOrigin: '0 0',
  })
  layer.append(clone)
  const start = `translate(${from.left - to.left}px, ${from.top - to.top}px)`
  try {
    await clone.animate([{ transform: start }, { transform: 'none' }], {
      duration: CROSSING_MS,
      easing: 'cubic-bezier(0.6, 0, 0.15, 1)',
    }).finished
  } finally {
    clone.remove()
  }
}
