import { describe, expect, it } from 'vitest'
import {
  descripcionFinal, normalizarNombreProducto, prefijoDeCategoria, repartirDescripcion, sugerirNombreProducto, vistaPreviaDescripcion,
} from './descripcionCategoria'

// S-123 (RF-01): el nombre del producto de la categoría inicia la descripción; misma regla que el servidor.
describe('descripcionCategoria', () => {
  it('normaliza el nombre del producto: mayúscula, recortado y sin espacios repetidos', () => {
    expect(normalizarNombreProducto('  regulador   de  voltaje ')).toBe('REGULADOR DE VOLTAJE')
    expect(normalizarNombreProducto(null)).toBe('')
    expect(prefijoDeCategoria({ nombre_producto: ' regulador ' })).toBe('REGULADOR')
    expect(prefijoDeCategoria({ nombre_producto: null })).toBe('') // sin nombre del producto no hay prefijo
    expect(prefijoDeCategoria(undefined)).toBe('')
  })

  it('sugiere el singular quitando la «s» o «es» final', () => {
    expect(sugerirNombreProducto('Reguladores')).toBe('Regulador')
    expect(sugerirNombreProducto('Alternadores')).toBe('Alternador')
    expect(sugerirNombreProducto('Arranques')).toBe('Arranque')
    expect(sugerirNombreProducto('Bobinas')).toBe('Bobina')
    expect(sugerirNombreProducto('Solenoides')).toBe('Solenoide')
    expect(sugerirNombreProducto('Automáticos / solenoides')).toBe('Automático') // primera parte
    expect(sugerirNombreProducto('Reg')).toBe('Reg') // muy corta: no se toca
    expect(sugerirNombreProducto('')).toBe('')
  })

  it('arma la descripción final sin duplicar el prefijo (palabra completa) y sin prefijo deja lo escrito', () => {
    expect(descripcionFinal('REGULADOR', 'mazda 3')).toBe('REGULADOR MAZDA 3')
    expect(descripcionFinal('REGULADOR', 'regulador mazda 3')).toBe('REGULADOR MAZDA 3')
    expect(descripcionFinal('ARRANQUE', 'arranques de moto')).toBe('ARRANQUE ARRANQUES DE MOTO')
    expect(descripcionFinal('REGULADOR', '')).toBe('REGULADOR')
    expect(descripcionFinal('', ' mazda 3 ')).toBe('MAZDA 3')
  })

  it('reparte una descripción guardada: con el prefijo como chip, o completa si no empieza así (datos viejos)', () => {
    expect(repartirDescripcion('REGULADOR', 'REGULADOR MAZDA 3')).toEqual({ conPrefijo: true, detalle: 'MAZDA 3' })
    expect(repartirDescripcion('REGULADOR', 'regulador mazda 3')).toEqual({ conPrefijo: true, detalle: 'mazda 3' })
    expect(repartirDescripcion('REGULADOR', 'ALTERNADOR MAZDA 3')).toEqual({ conPrefijo: false, detalle: 'ALTERNADOR MAZDA 3' })
    expect(repartirDescripcion('REGULADOR', 'REGULADORES MAZDA')).toEqual({ conPrefijo: false, detalle: 'REGULADORES MAZDA' }) // otra palabra
    expect(repartirDescripcion('', 'ARRANQUE RENAULT 9')).toEqual({ conPrefijo: false, detalle: 'ARRANQUE RENAULT 9' })
  })

  it('la vista previa: sin categoría pide elegirla; sin nombre del producto no hay vista previa; solo el prefijo es error', () => {
    expect(vistaPreviaDescripcion('', 'x', false)?.texto).toBe('Elija la categoría y escriba el vehículo o el detalle')
    expect(vistaPreviaDescripcion('', 'mazda 3', true)).toBeNull()
    expect(vistaPreviaDescripcion('REGULADOR', '', true)?.error).toBe(false)
    expect(vistaPreviaDescripcion('REGULADOR', 'mazda 3')).toEqual({ texto: 'Se guardará como: REGULADOR MAZDA 3', error: false })
    expect(vistaPreviaDescripcion('REGULADOR', 'regulador')).toEqual({ texto: 'Agregue el vehículo o el detalle (p. ej. RENAULT 9)', error: true })
  })
})
