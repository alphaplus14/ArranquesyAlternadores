import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { api } from '../../api/cliente'
import type { Referencia } from '../../api/tipos'

/** S-132: mínimo de caracteres, espera tras la última tecla y máximo de sugerencias (el backend también lo limita). */
export const MIN_BUSQUEDA = 2
export const ESPERA_BUSQUEDA_MS = 250

const CALIDAD: Record<string, string> = { fino: 'Fino', generico: 'Genérico' }

interface Opciones {
  /** Proveedor del documento: solo se sugieren sus referencias activas. Sin él no se busca. */
  proveedorId: number | undefined
  /** El input del lector (no controlado: lo lee el escáner al recibir Enter). */
  entrada: RefObject<HTMLInputElement | null>
  /** Una sugerencia elegida: se agrega igual que un código leído. El input ya quedó vacío y con foco. */
  alElegir: (r: Referencia) => void
  /** «Crear referencia nueva» (proveedor ya elegido) con el texto escrito. Sin esto no se ofrece. */
  alCrear?: (texto: string) => void
}

/**
 * S-132 (RF-20, RF-28): el lector también busca. SUMA al input; no cambia el escaneo: Enter sin una sugerencia
 * marcada con las flechas sigue yendo al lector (`delegado`), que decide escaneado/digitado, agrega o ofrece crear.
 *
 * Para no estorbar a la ráfaga del escáner no hay estado de React por tecla: el temporizador (250 ms) y la petición
 * viven en refs, Enter los cancela y una respuesta tardía se descarta si el texto del input ya cambió.
 */
export function useBuscadorReferencias({ proveedorId, entrada, alElegir, alCrear }: Opciones) {
  const idLista = useId()
  const [resultados, setResultados] = useState<Referencia[] | null>(null)
  const [abierto, setAbierto] = useState(false)
  /** Índice marcado con las flechas; -1 = ninguno (Enter va al lector). Con cero resultados, 0 = «Crear». */
  const [activo, setActivo] = useState(-1)
  const [texto, setTexto] = useState('')
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const control = useRef<AbortController | null>(null)

  const detener = useCallback(() => {
    clearTimeout(temporizador.current)
    temporizador.current = undefined
    control.current?.abort()
    control.current = null
  }, [])
  const cerrar = useCallback(() => {
    detener()
    setAbierto(false)
    setActivo(-1)
    setResultados(null)
  }, [detener])
  useEffect(() => detener, [detener])

  const consultar = useCallback(async (q: string) => {
    if (proveedorId === undefined) return
    const peticion = new AbortController()
    control.current = peticion
    try {
      const { data } = await api.get<Referencia[]>('/referencias/buscar-proveedor', { params: { proveedor_id: proveedorId, q }, signal: peticion.signal })
      // Un Enter, un borrado o una tecla nueva ya cancelaron esta petición o cambiaron el texto: no se abre nada.
      if (peticion.signal.aborted || (entrada.current?.value.trim() ?? '') !== q) return
      setTexto(q)
      setResultados(data)
      setActivo(-1)
      setAbierto(true)
    } catch {
      // La sugerencia es una ayuda: si falla (o se cancela) el lector sigue funcionando igual.
      if (!peticion.signal.aborted) cerrar()
    }
  }, [proveedorId, entrada, cerrar])

  const alEscribir = () => {
    detener()
    const q = entrada.current?.value.trim() ?? ''
    if (q.length < MIN_BUSQUEDA || proveedorId === undefined) { cerrar(); return }
    temporizador.current = setTimeout(() => { void consultar(q) }, ESPERA_BUSQUEDA_MS)
  }

  const elegir = (r: Referencia) => {
    if (entrada.current) entrada.current.value = ''
    cerrar()
    alElegir(r)
    entrada.current?.focus()
  }
  const crear = () => {
    const t = texto
    if (entrada.current) entrada.current.value = ''
    cerrar()
    alCrear?.(t)
  }

  const sinResultados = abierto && resultados !== null && resultados.length === 0
  const hayFilas = abierto && resultados !== null && (resultados.length > 0 || (sinResultados && alCrear !== undefined))
  const total = resultados?.length ?? 0

  /** Envuelve el onKeyDown del lector: flechas, Esc y Enter sobre la sugerencia marcada; todo lo demás, al lector. */
  const alTeclear = (e: KeyboardEvent<HTMLInputElement>, delegado: (e: KeyboardEvent<HTMLInputElement>) => void) => {
    if (abierto && resultados !== null) {
      const filas = total > 0 ? total : alCrear ? 1 : 0
      if (e.key === 'ArrowDown' && filas > 0) { e.preventDefault(); setActivo((a) => (a + 1) % filas); return }
      if (e.key === 'ArrowUp' && filas > 0) { e.preventDefault(); setActivo((a) => (a <= 0 ? filas - 1 : a - 1)); return }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); return }
      if (e.key === 'Enter' && activo >= 0) {
        e.preventDefault()
        if (total > 0) elegir(resultados[activo])
        else crear()
        return
      }
    } else if (e.key === 'ArrowDown' && resultados !== null && !abierto) {
      e.preventDefault()
      setAbierto(true)
      return
    }
    // Enter sin sugerencia marcada = escaneo o texto digitado de siempre: no queda nada pendiente ni lista abierta.
    if (e.key === 'Enter') cerrar()
    delegado(e)
  }

  const propsEntrada = {
    role: 'combobox' as const,
    'aria-autocomplete': 'list' as const,
    'aria-expanded': hayFilas,
    'aria-controls': idLista,
    'aria-activedescendant': hayFilas && activo >= 0 ? `${idLista}-${activo}` : undefined,
    onInput: alEscribir,
  }

  const panel = hayFilas && resultados ? (
    <div className="buscador-ref-lista">
      <p className="solo-lector" role="status">{total === 0 ? 'Sin resultados de este proveedor' : `${total} ${total === 1 ? 'resultado' : 'resultados'}`}</p>
      {total > 0 && <ul id={idLista} role="listbox" aria-label="Referencias de este proveedor">
        {resultados.map((r, n) => (
          <li
            key={r.id}
            id={`${idLista}-${n}`}
            role="option"
            aria-selected={n === activo}
            className={n === activo ? 'activa' : undefined}
            // mousedown (no click): el input no pierde el foco y el lector sigue listo.
            onMouseDown={(e) => { e.preventDefault(); elegir(r) }}
            onMouseEnter={() => setActivo(n)}
          >
            <strong className="buscador-ref-codigo">{r.codigo_referencia}</strong>
            {r.calidad && <span className="chip calidad">{CALIDAD[r.calidad] ?? r.calidad}</span>}
            <span className="buscador-ref-desc">{r.descripcion}</span>
            <span className="buscador-ref-existencia" title="Existencia actual">Exist. {r.existencia}</span>
          </li>
        ))}
      </ul>}
      {total === 0 && (
        <div id={idLista} className="buscador-ref-vacio" role="listbox" aria-label="Sin resultados">
          <p>Sin resultados de este proveedor</p>
          {alCrear && (
            <button
              type="button"
              id={`${idLista}-0`}
              role="option"
              aria-selected={activo === 0}
              className={`secundario${activo === 0 ? ' activa' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); crear() }}
            >
              Crear referencia nueva
            </button>
          )}
        </div>
      )}
    </div>
  ) : null

  return { propsEntrada, alTeclear, cerrar, panel }
}
