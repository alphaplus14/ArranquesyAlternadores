import { useCallback } from 'react'

/** Títulos de columna que no sirven como etiqueta de una tarjeta (solo lectores de pantalla o botones). */
const SIN_ETIQUETA = new Set(['', 'acción', 'acciones'])

/**
 * S-189 (presentación en celulares): a ≤ 767 px las tablas del contable se ven como tarjetas apiladas (`movil.css`).
 * Cada celda necesita la etiqueta de su columna; en vez de repetirla en cada fila, se copia desde el encabezado.
 * No cambia ningún dato ni texto: solo agrega `data-etiqueta` a las celdas y `data-apilada` a la tabla.
 */
export function aplicarEtiquetas(raiz: HTMLElement) {
  raiz.querySelectorAll('table').forEach((tabla) => {
    const cabeza = tabla.querySelectorAll(':scope > thead > tr:last-child > th')
    if (cabeza.length === 0) return
    const nombres: string[] = []
    cabeza.forEach((th) => {
      const texto = (th.textContent ?? '').replace(/\s+/g, ' ').trim()
      const span = (th as HTMLTableCellElement).colSpan || 1
      for (let i = 0; i < span; i++) nombres.push(SIN_ETIQUETA.has(texto.toLowerCase()) ? '' : texto)
    })
    tabla.querySelectorAll(':scope > tbody > tr').forEach((fila) => {
      let col = 0
      Array.from(fila.children).forEach((celda) => {
        const c = celda as HTMLTableCellElement
        const span = c.colSpan || 1
        const nombre = nombres[col]
        if (span === 1 && nombre && c.getAttribute('data-etiqueta') !== nombre && !c.hasAttribute('data-etiqueta')) c.setAttribute('data-etiqueta', nombre)
        col += span
      })
    })
    if (tabla.dataset.apilada !== '1') tabla.dataset.apilada = '1'
  })
}

/** Ref para el contenedor de una pantalla: etiqueta las tablas que contiene, también las que cargan después. */
export function useApilarTablas() {
  return useCallback((raiz: HTMLElement | null) => {
    if (!raiz) return
    let cuadro = 0
    const pasar = () => { cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(() => aplicarEtiquetas(raiz)) }
    pasar()
    const observador = new MutationObserver(pasar)
    observador.observe(raiz, { childList: true, subtree: true })
    return () => { observador.disconnect(); cancelAnimationFrame(cuadro) }
  }, [])
}
