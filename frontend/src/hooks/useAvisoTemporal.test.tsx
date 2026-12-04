import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAvisoTemporal } from './useAvisoTemporal'

// S-128: la alerta verde se retira sola; error y atención no.
interface Aviso { tipo: 'ok' | 'error' | 'atencion'; texto: string }
function useCaso() {
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const saliendo = useAvisoTemporal(aviso, setAviso, 5000, 400)
  return { aviso, setAviso, saliendo }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('S-128: alerta que se retira sola', () => {
  it('la alerta ok sale suave a los 5 s y se quita 0,4 s después', () => {
    const { result } = renderHook(useCaso)
    act(() => result.current.setAviso({ tipo: 'ok', texto: 'Digitado · 39659' }))
    act(() => { vi.advanceTimersByTime(4999) })
    expect(result.current.aviso).not.toBeNull()
    expect(result.current.saliendo).toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(result.current.saliendo).toBe(result.current.aviso)
    act(() => { vi.advanceTimersByTime(400) })
    expect(result.current.aviso).toBeNull()
  })

  it('una alerta nueva reinicia el temporizador', () => {
    const { result } = renderHook(useCaso)
    act(() => result.current.setAviso({ tipo: 'ok', texto: 'uno' }))
    act(() => { vi.advanceTimersByTime(4000) })
    act(() => result.current.setAviso({ tipo: 'ok', texto: 'dos' }))
    act(() => { vi.advanceTimersByTime(4000) })
    expect(result.current.aviso?.texto).toBe('dos')
    expect(result.current.saliendo).toBeNull()
    act(() => { vi.advanceTimersByTime(1400) })
    expect(result.current.aviso).toBeNull()
  })

  it('las de error y de atención no se quitan solas', () => {
    const { result } = renderHook(useCaso)
    act(() => result.current.setAviso({ tipo: 'error', texto: 'Sin resultados para 123.' }))
    act(() => { vi.advanceTimersByTime(60000) })
    expect(result.current.aviso?.tipo).toBe('error')
    act(() => result.current.setAviso({ tipo: 'atencion', texto: 'Unidad vendida' }))
    act(() => { vi.advanceTimersByTime(60000) })
    expect(result.current.aviso?.tipo).toBe('atencion')
  })

  it('al desmontar limpia los temporizadores', () => {
    const { result, unmount } = renderHook(useCaso)
    act(() => result.current.setAviso({ tipo: 'ok', texto: 'uno' }))
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
