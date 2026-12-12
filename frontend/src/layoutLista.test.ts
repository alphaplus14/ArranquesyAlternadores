import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// S-124: las listas usan el layout flex (sin scroll de ventana); reemplaza las tablas altas de S-172 y S-173.
const leer = (...ruta: string[]) => readFileSync(join(process.cwd(), 'src', ...ruta), 'utf8').replace(/\r\n/g, '\n')
const css = leer('index.css')

describe('S-124: layout de lista sin scroll de ventana', () => {
  it('el marco mide la ventana solo en las páginas que lo piden, y solo en escritorio', () => {
    const inicio = css.indexOf('S-124 (ajusta S-91 y reemplaza S-172)')
    const bloque = css.slice(inicio, css.indexOf('\n}\n', inicio) + 3)
    expect(bloque).toContain('@media (min-width: 769px) and (min-height: 601px)')
    expect(bloque).toMatch(/\.marco:has\(\.contenido > \.pagina-tabla-fija\) \{[^}]*height: 100dvh;[^}]*overflow: hidden;/)
    expect(bloque).toContain('.marco .contenido > .pagina-tabla-fija { flex: 1 1 0; }')
  })

  it('ninguna lista calcula su alto con números fijos ni alarga la tabla por encima de la ventana', () => {
    const hojas = (css + leer('paginas', 'logistica', 'historial.css') + leer('paginas', 'consulta', 'costos.css')).replace(/\/\*[\s\S]*?\*\//g, '')
    expect(hojas).not.toMatch(/pagina-tabla-fija[^{}]*\{[^}]*(?<![-\w])(max-)?height:\s*(calc|max)\(/)
  })

  it('Inventario y Compras piden el layout de lista', () => {
    expect(leer('paginas', 'Productos.tsx')).toContain('pagina-tabla-fija pagina-inventario')
    expect(leer('paginas', 'logistica', 'Ingresos.tsx')).toContain('pagina-tabla-fija pagina-compras')
  })
})
