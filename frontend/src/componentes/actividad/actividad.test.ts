import { describe, expect, it } from 'vitest'
import type { EventoActividad } from '../../api/tipos'
import { horaRelativa, iniciales, rutaDe } from './actividad'

// S-180: presentación de los eventos: hora relativa (en hora de Colombia), iniciales y pantalla de cada uno.
const base: EventoActividad = {
  id: 1, creado_en: '2026-12-07T20:00:00Z', usuario: null, tipo: 'venta', accion: 'cerro', resumen: 'x', detalle: null,
  tabla: 'ventas', registro_id: 5, importante: false,
}

describe('S-180: presentación de la actividad', () => {
  const ahora = new Date('2026-12-07T20:30:00Z') // 3:30 p. m. en Bogotá

  it('hora relativa: ahora, minutos, horas, ayer y fecha completa', () => {
    expect(horaRelativa('2026-12-07T20:29:40Z', ahora)).toBe('ahora')
    expect(horaRelativa('2026-12-07T20:25:00Z', ahora)).toBe('hace 5 min')
    expect(horaRelativa('2026-12-07T17:10:00Z', ahora)).toBe('hace 3 h')
    expect(horaRelativa('2026-12-06T20:40:00Z', ahora)).toMatch(/^ayer 3:40\sp\.\sm\.$/)
    expect(horaRelativa('2026-12-01T14:33:00Z', ahora)).toMatch(/^01\/12\/2026\s9:33\sa\.\sm\.$/)
  })

  it('iniciales del usuario o del sistema', () => {
    expect(iniciales('Ana María Ruiz')).toBe('AR')
    expect(iniciales('Sistema')).toBe('S')
  })

  it('cada tabla lleva a su pantalla; sin pantalla clara, null', () => {
    expect(rutaDe({ ...base, tabla: 'ingresos', registro_id: 9 })).toBe('/logistica/ingresos/9')
    expect(rutaDe({ ...base, tabla: 'clientes', tipo: 'cartera', registro_id: 3 })).toBe('/cartera/3')
    expect(rutaDe({ ...base, tabla: 'clientes', tipo: 'catalogo', registro_id: 3 })).toBe('/admin/clientes')
    expect(rutaDe({ ...base, tabla: 'proveedores', tipo: 'proveedores', registro_id: 4 })).toBe('/contable/proveedores/4')
    expect(rutaDe({ ...base, tabla: 'codigos_universales', registro_id: 2 })).toBe('/productos?universal=2')
    expect(rutaDe({ ...base, tabla: 'movimientos_caja', tipo: 'caja' })).toBe('/admin/caja?fecha=2026-12-07')
    expect(rutaDe({ ...base, tabla: 'empleados', tipo: 'empleados' })).toBe('/admin/caja?vista=empleados')
    expect(rutaDe({ ...base, tabla: 'configuraciones', tipo: 'configuracion' })).toBe('/admin/configuracion')
    expect(rutaDe(base)).toBeNull()
  })
})

describe('S-185: pantalla de un evento para el contable', () => {
  it('un recaudo SAS lleva al informe de recaudos de ese día; cualquier otra cosa, a ninguna pantalla', () => {
    const recaudo = { ...base, tipo: 'caja' as const, tabla: 'recaudos_documento', registro_id: 9 }
    expect(rutaDe(recaudo, 'contable')).toBe('/contable/recaudos?desde=2026-12-07&hasta=2026-12-07')
    expect(rutaDe({ ...base, tabla: 'movimientos_caja' }, 'contable')).toBeNull()
    // El admin sigue yendo a la Caja del día.
    expect(rutaDe(recaudo, 'admin')).toBe('/admin/caja?fecha=2026-12-07')
  })
})
