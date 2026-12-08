import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// S-170: tipografía y aspecto común. Todos los roles (admin, logística, mostrador y contable) usan UNA sola familia
// de letra: `--fuente`, definida una vez en el :root de index.css. Ninguna otra hoja la redefine ni escribe nombres
// de fuente: las declaraciones usan var(--fuente) o inherit. Tampoco se cargan fuentes propias (@font-face,
// @fontsource). La barra superior del admin es la de los demás roles: sin líneas ni sombras propias.
// vitest no procesa CSS: se leen los archivos y se revisan sus declaraciones.

const SRC = resolve(process.cwd(), 'src')
const HOJA_DE_LA_FUENTE = 'index.css'

function archivos(dir: string, extension: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name)
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : archivos(ruta, extension)
    return extension.test(e.name) ? [ruta] : []
  })
}
const nombre = (ruta: string) => relative(SRC, ruta).replace(/\\/g, '/')
const sinComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

interface Declaracion { archivo: string; propiedad: string; valor: string }

/** Declaraciones de los bloques más internos (reglas, también dentro de @media o @container). */
function declaraciones(archivo: string, css: string): Declaracion[] {
  return [...sinComentarios(css).matchAll(/\{([^{}]*)\}/g)].flatMap((bloque) =>
    bloque[1].split(';').flatMap((d) => {
      const i = d.indexOf(':')
      if (i < 0) return []
      return [{ archivo, propiedad: d.slice(0, i).trim().toLowerCase(), valor: d.slice(i + 1).replace(/\s+/g, ' ').trim() }]
    }),
  )
}

// Un nombre de fuente escrito a mano: familias genéricas o nombres conocidos (con o sin comillas).
const NOMBRE_DE_FUENTE = /(?<![\w-])(sans-serif|serif|monospace|ui-monospace|ui-sans-serif|ui-serif|ui-rounded|system-ui|-apple-system|cursive|fantasy|Segoe UI|Inter|Inter Variable|Barlow|Barlow Semi Condensed|Roboto|Arial|Helvetica|Consolas|Menlo|Cascadia Mono|SFMono-Regular)(?![\w-])/
const PALABRA_CLAVE = /^(inherit|initial|unset|revert|revert-layer)$/
const VAR_FUENTE = /^var\(--fuente(-[\w-]+)?\)$/

const hojas = archivos(SRC, /\.css$/).map((ruta) => ({ archivo: nombre(ruta), css: readFileSync(ruta, 'utf8') }))
const todas = hojas.flatMap((h) => declaraciones(h.archivo, h.css))
const texto = (d: Declaracion) => `${d.archivo}: ${d.propiedad}: ${d.valor}`
const esLaFuente = (d: Declaracion) => d.archivo === HOJA_DE_LA_FUENTE && d.propiedad === '--fuente'

describe('S-170: una sola tipografía para todos los roles', () => {
  it('revisa todas las hojas de src, también admin.css y las de cada pantalla', () => {
    const nombres = hojas.map((h) => h.archivo)
    expect(nombres).toEqual(expect.arrayContaining(['index.css', 'admin.css', 'paginas/admin/panel.css', 'paginas/contable/comparativo.css']))
    expect(todas.length).toBeGreaterThan(1000)
  })

  it('--fuente se define una sola vez, en el :root de index.css, con la letra de logística (Segoe UI)', () => {
    const definiciones = todas.filter((d) => d.propiedad === '--fuente')
    expect(definiciones.map(texto)).toHaveLength(1)
    expect(definiciones[0].archivo).toBe(HOJA_DE_LA_FUENTE)
    expect(definiciones[0].valor).toMatch(/^'Segoe UI'/)
  })

  it('ninguna hoja escribe un nombre de fuente fuera de --fuente en index.css', () => {
    const conNombre = todas.filter((d) => !esLaFuente(d) && NOMBRE_DE_FUENTE.test(d.valor))
    expect(conNombre.map(texto)).toEqual([])
  })

  it('font-family solo usa var(--fuente) o inherit', () => {
    const malas = todas.filter((d) => d.propiedad === 'font-family' && !PALABRA_CLAVE.test(d.valor) && !VAR_FUENTE.test(d.valor))
    expect(malas.map(texto)).toEqual([])
  })

  it('el atajo font: solo hereda o termina en var(--fuente)', () => {
    const malas = todas.filter((d) => d.propiedad === 'font' && !PALABRA_CLAVE.test(d.valor) && !/(^| )var\(--fuente(-[\w-]+)?\)$/.test(d.valor))
    expect(malas.map(texto)).toEqual([])
  })

  it('un alias como --fuente-nombre vale exactamente var(--fuente) (no hay --fuente-titulo ni --fuente-codigo)', () => {
    const alias = todas.filter((d) => d.propiedad.startsWith('--fuente-'))
    expect(alias.filter((d) => d.valor !== 'var(--fuente)').map(texto)).toEqual([])
    // Todo var(--fuente-…) que se use tiene que existir como alias.
    const definidos = new Set(alias.map((d) => d.propiedad))
    const usados = todas.flatMap((d) => [...d.valor.matchAll(/var\((--fuente-[\w-]+)/g)].map((m) => ({ d, nombre: m[1] })))
    expect(usados.filter((u) => !definidos.has(u.nombre)).map((u) => texto(u.d))).toEqual([])
  })

  it('no se cargan fuentes propias: sin @font-face ni @import de fuentes en las hojas', () => {
    const conFuentes = hojas.filter((h) => /@font-face|@import[^;]*(font|fontsource)/i.test(sinComentarios(h.css))).map((h) => h.archivo)
    expect(conFuentes).toEqual([])
  })

  it('ningún componente fija una fuente en línea ni importa @fontsource o archivos de fuente', () => {
    const codigo = archivos(SRC, /\.(ts|tsx)$/).filter((ruta) => !/\.test\.(ts|tsx)$/.test(ruta))
    const malos = codigo.flatMap((ruta) =>
      readFileSync(ruta, 'utf8').split('\n').flatMap((linea, i) => {
        const enLinea = /fontFamily|font-family/.test(linea) && !/var\(--fuente\)|inherit/.test(linea)
        const importa = /@fontsource|\.(woff2?|ttf|otf)['"?]/.test(linea)
        return enLinea || importa ? [`${nombre(ruta)}:${i + 1}: ${linea.trim()}`] : []
      }),
    )
    expect(malos).toEqual([])
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).not.toMatch(/font-family|fonts\.googleapis|fontsource|\.woff/i)
  })
})

describe('S-170: la barra superior del admin es la de los demás roles', () => {
  it('admin.css no le pone bordes, sombra ni fondo propios a la barra superior', () => {
    const admin = hojas.find((h) => h.archivo === 'admin.css')!
    const reglas = [...sinComentarios(admin.css).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].split(',').some((s) => /\.barra-superior\s*$/.test(s.trim())))
    expect(reglas.length).toBeGreaterThan(0)
    const propias = reglas.flatMap((m) => declaraciones('admin.css', `{${m[2]}}`))
      .filter((d) => /^(border|box-shadow|background|outline)/.test(d.propiedad))
    expect(propias.map(texto)).toEqual([])
  })
})
