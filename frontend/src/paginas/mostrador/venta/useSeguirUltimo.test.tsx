import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSeguirUltimo } from './useSeguirUltimo'

// RF-06: la lista de ítems sigue a la última unidad escaneada, salvo que la persona haya subido a propósito.
const ALTO = 100
const ALTO_FILA = 20

function Lista({ ventaId, tick, ultima, filas }: { ventaId: number; tick: number; ultima: number; filas: number }) {
  const { caja, onScroll } = useSeguirUltimo(ventaId, tick)
  return (
    <div ref={caja} onScroll={onScroll} data-testid="caja">
      <table><tbody>{Array.from({ length: filas }, (_, k) => <tr key={k} data-ultima={k === ultima || undefined}><td>{k}</td></tr>)}</tbody></table>
    </div>
  )
}

/** jsdom no mide: se le dan las medidas de un contenedor de 100 px con filas de 20 px. */
function medir(caja: HTMLElement, filas: number) {
  Object.defineProperty(caja, 'clientHeight', { configurable: true, value: ALTO })
  Object.defineProperty(caja, 'scrollHeight', { configurable: true, value: filas * ALTO_FILA })
  caja.getBoundingClientRect = () => ({ top: 0, bottom: ALTO, height: ALTO }) as DOMRect
  caja.querySelectorAll('tr').forEach((tr, k) => {
    tr.getBoundingClientRect = () => ({ top: k * ALTO_FILA - caja.scrollTop, bottom: (k + 1) * ALTO_FILA - caja.scrollTop }) as DOMRect
  })
}

function montar(filas = 10) {
  const r = render(<Lista ventaId={1} tick={0} ultima={-1} filas={filas} />)
  const caja = r.getByTestId('caja')
  medir(caja, filas)
  const escanear = (tick: number, ultima: number, n = filas, ventaId = 1) => {
    r.rerender(<Lista ventaId={ventaId} tick={0} ultima={ultima} filas={n} />)
    medir(caja, n)
    r.rerender(<Lista ventaId={ventaId} tick={tick} ultima={ultima} filas={n} />)
  }
  const subir = (a: number) => { caja.scrollTop = a; fireEvent.scroll(caja) }
  return { caja, escanear, subir }
}

describe('useSeguirUltimo', () => {
  it('baja hasta la fila que acaba de entrar y sube si la cantidad subió en una de arriba', () => {
    const { caja, escanear } = montar()
    escanear(1, 9)
    expect(caja.scrollTop).toBe(100)
    fireEvent.scroll(caja) // el scroll que provoca el propio movimiento no cuenta como de la persona
    escanear(2, 0)
    expect(caja.scrollTop).toBe(0)
    fireEvent.scroll(caja)
    escanear(3, 9)
    expect(caja.scrollTop).toBe(100)
  })

  it('si la persona subió, no la mueve; al volver al final sigue de nuevo', () => {
    const { caja, escanear, subir } = montar()
    escanear(1, 9)
    fireEvent.scroll(caja)
    subir(40)
    escanear(2, 10, 11)
    expect(caja.scrollTop).toBe(40)
    subir(120) // final de 11 filas
    escanear(3, 11, 12)
    expect(caja.scrollTop).toBe(140)
  })

  it('otra venta empieza siguiendo otra vez', () => {
    const { caja, escanear, subir } = montar()
    escanear(1, 9)
    fireEvent.scroll(caja)
    subir(40)
    escanear(2, 9, 10, 2)
    expect(caja.scrollTop).toBe(100)
  })
})
