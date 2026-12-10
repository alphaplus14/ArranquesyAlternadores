import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// S-172: solo Inventario y Compras alargan su tabla; las demás pantallas con `.pagina-tabla-fija` no cambian.
const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(/\r\n/g, '\n')
const bloque = css.slice(css.indexOf('S-172: Inventario y Compras'))
const fuente = (ruta: string) => readFileSync(join(process.cwd(), 'src', 'paginas', ...ruta.split('/')), 'utf8')

describe('S-172: tablas grandes en Inventario y Compras', () => {
  it('la regla va acotada a esas dos pantallas y solo en escritorio', () => {
    expect(bloque).toContain('@media (min-width: 769px) and (min-height: 601px)')
    expect(bloque).toContain('.pagina-inventario.pagina-tabla-fija > .tarjeta-tabla > .tabla-contenedor > .tabla-viva.llena')
    expect(bloque).toContain('.pagina-compras.pagina-tabla-fija > .tarjeta-tabla > .tabla-viva.llena')
    expect(bloque).toMatch(/height:\s*max\(88dvh,\s*28rem\)/)
    expect(bloque).not.toMatch(/^\s*\.pagina-tabla-fija/m)
  })

  it('los contenedores de las dos pantallas llevan su clase', () => {
    expect(fuente('Productos.tsx')).toContain('pagina-tabla-fija pagina-inventario')
    expect(fuente('logistica/Ingresos.tsx')).toContain('pagina-tabla-fija pagina-compras')
  })
})
