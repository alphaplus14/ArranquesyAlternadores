import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/cliente', () => ({ api: { patch: vi.fn() }, mensajeError: () => 'error' }))

import { api } from '../api/cliente'
import {
  efectivas, guardarPreferencias, iniciarPreferencias, preferenciasGuardadas,
  puedeElegirColorYFilas, useFilasPorPagina,
} from './preferencias'

const guardadasDeAntes = { tamano_letra: 'grande', densidad: 'compacta', acento: 'verde', filas_por_pagina: 50 } as const

afterEach(() => {
  iniciarPreferencias(null)
  document.documentElement.removeAttribute('style')
  vi.clearAllMocks()
})

describe('S-176: preferencias por rol', () => {
  it('S-176 admin: ignora el color y las filas por página guardados de antes, pero conserva lo demás', () => {
    iniciarPreferencias('admin', guardadasDeAntes)

    expect(preferenciasGuardadas()).toEqual({ tamano_letra: 'grande', densidad: 'compacta' })
    expect(efectivas().acento).toBe('rojo')
    expect(efectivas().filas_por_pagina).toBeUndefined()
    expect(puedeElegirColorYFilas()).toBe(false)
    // El color del admin no llega a la página: vuelve el rojo de siempre.
    expect(document.documentElement.style.getPropertyValue('--acento')).toBe('')
    // Sin filas guardadas, cada listado conserva su tamaño de siempre.
    const { result } = renderHook(() => useFilasPorPagina(25))
    expect(result.current).toBe(25)
  })

  it('S-176 logística y contable: conservan color y filas por página como antes', () => {
    for (const rol of ['logistica', 'contable'] as const) {
      iniciarPreferencias(rol, guardadasDeAntes)

      expect(preferenciasGuardadas()).toEqual(guardadasDeAntes)
      expect(efectivas().acento).toBe('verde')
      expect(puedeElegirColorYFilas()).toBe(true)
      const { result } = renderHook(() => useFilasPorPagina(25))
      expect(result.current).toBe(50)
    }
  })

  it('S-176 admin: al guardar, la respuesta del servidor tampoco trae de vuelta el color ni las filas', async () => {
    iniciarPreferencias('admin', {})
    vi.mocked(api.patch).mockResolvedValueOnce({ data: { preferencias: { densidad: 'compacta', acento: 'azul', filas_por_pagina: 100 } } })

    await guardarPreferencias({ densidad: 'compacta' })

    expect(preferenciasGuardadas()).toEqual({ densidad: 'compacta' })
    expect(efectivas().acento).toBe('rojo')
  })

  it('S-176 admin: quitar tamaño y densidad no toca el color ni las filas que el servidor ya tenga', async () => {
    iniciarPreferencias('admin', guardadasDeAntes)
    vi.mocked(api.patch).mockResolvedValueOnce({ data: { preferencias: {} } })

    await guardarPreferencias({ tamano_letra: null, densidad: null })

    expect(api.patch).toHaveBeenCalledWith('/me/preferencias', { tamano_letra: null, densidad: null })
    expect(preferenciasGuardadas()).toEqual({})
  })
})
