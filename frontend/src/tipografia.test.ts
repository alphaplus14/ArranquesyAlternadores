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

  it('toda regla que le da estilo a code, pre, kbd o samp declara font-family: inherit (si no, el navegador usa su monoespaciada)', () => {
    const sinHeredar = hojas.flatMap((h) =>
      [...sinComentarios(h.css).matchAll(/([^{}]+){([^{}]*)}/g)]
        .filter((m) => m[1].split(',').some((sel) => /(^|[s>+~])(code|pre|kbd|samp)(?![w-])/.test(sel.trim())))
        .filter((m) => !/font-family:s*(inherit|var(--fuente))/.test(m[2]))
        .map((m) => `${h.archivo}: ${m[1].trim()}`),
    )
    expect(sinHeredar).toEqual([])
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
  it('admin.css no le pone ninguna regla a la barra superior ni a lo que va dentro (logo, menú, campana y usuario)', () => {
    const admin = hojas.find((h) => h.archivo === 'admin.css')!
    // Lo excluido con :not(:where(...)) no cuenta: así se deja la barra fuera de una regla general del admin.
    const selectores = [...sinComentarios(admin.css).matchAll(/([^{}]+)\{[^{}]*\}/g)]
      .flatMap((m) => m[1].split(','))
      .map((s) => s.trim().replace(/:not\(:where\((?:[^()]|\([^()]*\))*\)\)/g, ''))
    const DE_LA_BARRA = /\.(barra-superior|logo-empresa|logo-enlace|menu-usuario-boton|menu-usuario-texto|menu-usuario-nombre|menu-usuario-rol|menu-usuario-chevron|centro-boton|centro-contador|centro-marca)(?![\w-])/
    expect(selectores.filter((s) => DE_LA_BARRA.test(s))).toEqual([])
  })

  it('el alto que usa el menú lateral del admin (--alto-barra) es el de la barra de index.css', () => {
    const base = hojas.find((h) => h.archivo === HOJA_DE_LA_FUENTE)!
    const alto = sinComentarios(base.css).match(/\n\.barra-superior\s*\{[^}]*?height:\s*([^;]+);/)?.[1].trim()
    const admin = hojas.find((h) => h.archivo === 'admin.css')!
    const altosAdmin = declaraciones('admin.css', admin.css).filter((d) => d.propiedad === '--alto-barra').map((d) => d.valor)
    expect(alto).toBeTruthy()
    expect(altosAdmin).toEqual([alto])
  })
})

describe('El contenido del admin ocupa todo el ancho, como en los demás roles', () => {
  it('admin.css no le pone tope de ancho a .contenido (en pantallas anchas sobraba espacio a la derecha)', () => {
    const admin = hojas.find((h) => h.archivo === 'admin.css')!
    const topes = [...sinComentarios(admin.css).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].split(',').some((s) => /\.contenido\s*$/.test(s.trim())))
      .flatMap((m) => declaraciones('admin.css', `{${m[2]}}`))
      .filter((d) => d.propiedad === 'max-width' || d.propiedad === 'width')
    expect(topes.map(texto)).toEqual([])
  })
})

// S-186: la letra del admin es la misma escala que la del contable. Títulos, encabezados y celdas de tabla toman su tamaño,
// peso, interlineado y espaciado de index.css (h1, h2, h3, th, td y --letra-tabla*); las hojas del admin solo cambian
// colores, bordes y espaciado de distribución. Excepciones (cifras grandes de las tarjetas del Panel y de Configuración,
// insignias, avatares y chips, códigos de referencia en rojo) no son h1/h2/h3/th/td y quedan fuera de esta vigilancia.
describe('S-186: el admin usa la escala de letra común (no redefine títulos, encabezados ni celdas de tabla)', () => {
  const HOJAS_DEL_ADMIN = hojas.filter((h) => h.archivo === 'admin.css' || h.archivo.startsWith('paginas/admin/'))
  const PROPIEDADES_DE_LETRA = /^(font-size|font-weight|line-height|letter-spacing|font)$/
  // El último elemento del selector (después del último combinador) es h1, h2, h3, th o td, con o sin clases/atributos.
  const ULTIMO_ES_TEXTO_ESTRUCTURAL = /(^|[\s>+~])(h1|h2|h3|th|td)(?![\w-])[^\s>+~]*$/

  it('revisa admin.css y las hojas de paginas/admin', () => {
    expect(HOJAS_DEL_ADMIN.map((h) => h.archivo)).toEqual(expect.arrayContaining(['admin.css', 'paginas/admin/panel.css', 'paginas/admin/configuracion.css']))
  })

  it('ninguna regla del admin le fija tamaño, peso, interlineado ni espaciado de letra a h1, h2, h3, th o td', () => {
    const malas = HOJAS_DEL_ADMIN.flatMap((h) =>
      [...sinComentarios(h.css).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => !m[1].trim().startsWith('@'))
        .filter((m) => m[1].split(',').some((s) => ULTIMO_ES_TEXTO_ESTRUCTURAL.test(s.trim())))
        .flatMap((m) => declaraciones(h.archivo, `{${m[2]}}`).filter((d) => PROPIEDADES_DE_LETRA.test(d.propiedad)).map((d) => `${texto(d)}  ← ${m[1].trim().replace(/\s+/g, ' ')}`)),
    )
    expect(malas).toEqual([])
  })

  it('--letra-tabla, --letra-tabla-sec y --letra-tabla-th se definen solo en index.css', () => {
    const fuera = todas.filter((d) => /^--letra-tabla(-sec|-th)?$/.test(d.propiedad) && d.archivo !== HOJA_DE_LA_FUENTE)
    expect(fuera.map(texto)).toEqual([])
  })

  it('el tamaño de h1, h2 y h3 vive en index.css', () => {
    const base = sinComentarios(hojas.find((h) => h.archivo === HOJA_DE_LA_FUENTE)!.css)
    for (const h of ['h1', 'h2', 'h3']) expect(base).toMatch(new RegExp(`(^|[}\\n])${h}\\s*\\{[^}]*font-size:`))
  })

  it('la preferencia de tamaño de letra sigue en rem (--escala-letra): el admin no fija tamaños en px en títulos ni tablas', () => {
    const enPx = HOJAS_DEL_ADMIN.flatMap((h) =>
      [...sinComentarios(h.css).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => m[1].split(',').some((s) => ULTIMO_ES_TEXTO_ESTRUCTURAL.test(s.trim())))
        .flatMap((m) => declaraciones(h.archivo, `{${m[2]}}`).filter((d) => d.propiedad === 'font-size' && /\dpx/.test(d.valor)).map(texto)),
    )
    expect(enPx).toEqual([])
  })
})
