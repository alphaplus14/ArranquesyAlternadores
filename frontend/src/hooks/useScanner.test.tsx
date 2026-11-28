import { renderHook } from '@testing-library/react'
import type { KeyboardEvent } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useScanner } from './useScanner'

/** Teclea `texto` con `pausa` ms entre teclas (reloj simulado) y termina con `final`. */
function teclear(hook: ReturnType<typeof useScanner>, entrada: HTMLInputElement, texto: string, pausa: number, final = 'Enter') {
  let t = 1000
  const ahora = vi.spyOn(performance, 'now')
  const tecla = (key: string) => {
    ahora.mockReturnValue(t)
    t += pausa
    hook.onKeyDown({ key, preventDefault: () => {}, currentTarget: entrada } as unknown as KeyboardEvent<HTMLInputElement>)
  }
  for (const c of texto) tecla(c)
  entrada.value = texto
  tecla(final)
}

function preparar() {
  const alCodigo = vi.fn()
  const { result } = renderHook(() => useScanner(alCodigo))
  return { alCodigo, hook: result.current, entrada: document.createElement('input') }
}

describe('useScanner (RF-12)', () => {
  it('ráfaga < 30 ms terminada en Enter = escaneado', () => {
    const { alCodigo, hook, entrada } = preparar()
    teclear(hook, entrada, 'A8000001', 5)
    expect(alCodigo).toHaveBeenCalledWith('A8000001', 'escaneado')
  })
  it('tecleo humano (≥ 30 ms entre teclas) = digitado', () => {
    const { alCodigo, hook, entrada } = preparar()
    teclear(hook, entrada, 'A8000001', 120)
    expect(alCodigo).toHaveBeenCalledWith('A8000001', 'digitado')
  })
  it('una sola pausa de 30 ms o más en la ráfaga la vuelve digitada', () => {
    const { alCodigo, hook, entrada } = preparar()
    teclear(hook, entrada, 'AB', 5)
    alCodigo.mockClear()
    // 30 ms exactos no es ráfaga (el umbral es estricto)
    teclear(hook, entrada, 'ABCD', 30)
    expect(alCodigo).toHaveBeenCalledWith('ABCD', 'digitado')
  })
  it('un código de menos de 3 caracteres es digitado aunque llegue rápido', () => {
    const { alCodigo, hook, entrada } = preparar()
    teclear(hook, entrada, 'AB', 5)
    expect(alCodigo).toHaveBeenCalledWith('AB', 'digitado')
  })
  it('corregir con Backspace o pegar lo vuelve digitado', () => {
    const { alCodigo, hook, entrada } = preparar()
    hook.onKeyDown({ key: 'Backspace', preventDefault: () => {}, currentTarget: entrada } as unknown as KeyboardEvent<HTMLInputElement>)
    teclear(hook, entrada, 'A8000001', 5)
    expect(alCodigo).toHaveBeenCalledWith('A8000001', 'digitado')

    alCodigo.mockClear()
    hook.onPaste()
    teclear(hook, entrada, 'A8000002', 5)
    expect(alCodigo).toHaveBeenCalledWith('A8000002', 'digitado')
  })
  it('Enter con el campo vacío no envía nada', () => {
    const { alCodigo, hook, entrada } = preparar()
    hook.onKeyDown({ key: 'Enter', preventDefault: () => {}, currentTarget: entrada } as unknown as KeyboardEvent<HTMLInputElement>)
    expect(alCodigo).not.toHaveBeenCalled()
  })
  it('después de enviar, el siguiente código se mide desde cero', () => {
    const { alCodigo, hook, entrada } = preparar()
    teclear(hook, entrada, 'ABCD', 120)
    teclear(hook, entrada, 'EFGH', 5)
    expect(alCodigo).toHaveBeenNthCalledWith(1, 'ABCD', 'digitado')
    expect(alCodigo).toHaveBeenNthCalledWith(2, 'EFGH', 'escaneado')
  })
})
