// S-151: contraste AA del TEMA OSCURO sobre los tokens de index.css, con las 6 paletas de acento (S-70).
// Uso: npm run test:contraste-oscuro (sale con código 1 si algún par baja del mínimo).
// Texto normal ≥ 4,5:1; bordes, iconos, indicadores y gráficos ≥ 3:1.
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const paletas = JSON.parse(readFileSync(new URL('../src/preferencias/paletas.json', import.meta.url), 'utf8'))
const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const CLARO = vars(css.match(/^:root \{([\s\S]*?)\n\}/m)[1])
const OSCURO = vars(css.match(/html\[data-tema='oscuro'\] \{([\s\S]*?)\n\}/)[1])

const hex = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const mezcla = (a, p, b) => a.map((v, i) => Math.round(v * p + b[i] * (1 - p)))

function valor(v, ctx) {
  v = v.trim()
  let m
  if ((m = v.match(/^var\(--([\w-]+)\)$/))) return valor(ctx[m[1]], ctx)
  if ((m = v.match(/^color-mix\(in srgb, (var\(--[\w-]+\)|#[0-9A-Fa-f]{6}) (\d+)%, (var\(--[\w-]+\)|#[0-9A-Fa-f]{6})\)$/))) return mezcla(valor(m[1], ctx), +m[2] / 100, valor(m[3], ctx))
  if (/^#[0-9A-Fa-f]{6}$/.test(v)) return hex(v)
  throw new Error(`No sé resolver «${v}»`)
}

const TEXTO = 4.5
const GRAFICO = 3
// [primer plano, fondo, mínimo, descripción]
const FONDOS_TEXTO = ['fondo-app', 'fondo-tarjeta', 'fondo-elevado', 'suave-fondo', 'fila-par', 'fila-hover', 'fondo-hover', 'encabezado-tabla', 'fila-total', 'resaltada-fondo']
const PARES = [
  ...FONDOS_TEXTO.flatMap((f) => [['texto', f, TEXTO, 'texto'], ['texto-suave', f, TEXTO, 'texto secundario']]),
  ...['fondo-app', 'fondo-tarjeta', 'fondo-elevado', 'campo-fondo', 'suave-fondo', 'fila-par', 'fila-hover'].map((f) => ['texto-tenue', f, TEXTO, 'texto tenue (Asesor: …)']),
  ...['fondo-tarjeta', 'fondo-elevado', 'suave-fondo', 'fila-par', 'fila-hover', 'campo-fondo'].flatMap((f) => [
    ['marca-texto', f, TEXTO, 'enlace y texto de marca'], ['exito', f, TEXTO, 'éxito'], ['alerta', f, TEXTO, 'alerta'], ['peligro', f, TEXTO, 'peligro (Quitar, anular)'], ['peligro-texto', f, TEXTO, 'peligro-texto'],
  ]),
  ['texto', 'campo-fondo', TEXTO, 'texto en un campo'], ['texto-suave', 'campo-fondo', TEXTO, 'placeholder'], ['placeholder-login', 'campo-fondo', TEXTO, 'placeholder del login'],
  ['texto-suave', 'campo-deshabilitado-fondo', TEXTO, 'campo deshabilitado (Todos los meses)'], ['borde-fuerte', 'campo-deshabilitado-fondo', GRAFICO, 'borde del campo deshabilitado'],
  ['borde-campo', 'campo-fondo', GRAFICO, 'borde de un campo'], ['borde-fuerte', 'fondo-tarjeta', GRAFICO, 'borde fuerte e iconos'], ['foco', 'fondo-tarjeta', GRAFICO, 'anillo de foco'], ['foco', 'campo-fondo', GRAFICO, 'foco en un campo'],
  ['sobre-relleno', 'marca', TEXTO, 'texto del botón primario (Nuevo ingreso, Cerrar venta…)'], ['sobre-relleno', 'marca-hover', TEXTO, 'botón primario en hover'],
  // El relleno es oscuro para el texto blanco; lo que lo separa del fondo es su borde claro (marca-borde).
  ['marca-borde', 'fondo-tarjeta', GRAFICO, 'borde del botón primario'],
  ['marca-texto', 'marca-suave', TEXTO, 'botón primario deshabilitado y chips de marca'],
  ['marca-texto', 'fondo-activo', TEXTO, 'ítem activo del menú lateral'], ['marca-texto', 'fondo-app', TEXTO, 'ítem activo: indicador de 3 px'], ['texto', 'fondo-activo', TEXTO, 'ítem activo en hover'],
  ['sobre-relleno', 'peligro-relleno', TEXTO, 'botón de peligro'], ['sobre-relleno', 'peligro-relleno-hover', TEXTO, 'botón de peligro en hover'], ['peligro-relleno-borde', 'fondo-tarjeta', GRAFICO, 'borde del botón de peligro'],
  ['peligro-deshabilitado', 'error-fondo', TEXTO, 'botón de peligro deshabilitado'],
  ['exito', 'ok-fondo', TEXTO, 'pastilla confirmado / cerrada / disponible'], ['alerta', 'aviso-fondo', TEXTO, 'pastilla borrador / abierta / Crédito / Corregida / En corrección'],
  ['peligro', 'error-fondo', TEXTO, 'pastilla anulado / vencida / salida'], ['peligro-texto', 'error-fondo', TEXTO, 'peligro-texto sobre fondo de error'], ['peligro-texto', 'vencida-fondo', TEXTO, 'peligro-texto en antigüedad vencida'],
  ['texto-suave', 'suave-fondo', TEXTO, 'pastilla neutra (Contado, Genérico, Fino)'], ['texto', 'suave-fondo', TEXTO, 'pastilla «disponibles»'],
  ['texto', 'resaltada-fondo', TEXTO, 'fila resaltada'], ['texto', 'filtro-activo-fondo', TEXTO, 'filtro activo'], ['marca-texto', 'filtro-activo-fondo', TEXTO, 'filtro activo (marca)'],
  ...['digitado', 'referencia', 'inactiva', 'origen', 'credito'].map((c) => [`chip-${c}-texto`, `chip-${c}-fondo`, TEXTO, `pastilla ${c}`]),
  ...['al-dia', 'd1-30', 'd31-60', 'd61-90', 'mas-90'].map((t) => [`tramo-${t}`, 'fondo-tarjeta', GRAFICO, `indicador de cartera ${t}`]),
  ...['contado', 'credito', 'barra', 'barra-activa', 'a', 'b', 'alerta'].map((g) => [`grafico-${g}`, 'fondo-tarjeta', GRAFICO, `gráfico ${g}`]),
  ['grafico-a', 'grafico-b', 1.5, 'período A frente a B (además B va a rayas)'],
]

let fallas = 0
let total = 0
for (const [clave, p] of Object.entries(paletas)) {
  const ctx = { ...CLARO, ...OSCURO, acento: p.acento, 'acento-hover': p.hover, 'acento-suave': p.suave }
  for (const [fg, bg, min, desc] of PARES) {
    const r = ratio(valor(`var(--${fg})`, ctx), valor(`var(--${bg})`, ctx))
    total++
    const ok = r >= min
    if (!ok) fallas++
    if (process.argv.includes('--todo') || !ok || clave === 'azul') console.log(`${ok ? 'ok   ' : 'FALLA'} ${clave.padEnd(8)} ${r.toFixed(2).padStart(6)}:1 (mín. ${min})  ${desc}: ${fg} / ${bg}`)
  }
}
console.log(`\n${total - fallas}/${total} pares del tema oscuro cumplen (${Object.keys(paletas).length} paletas).`)
if (fallas > 0) process.exit(1)
