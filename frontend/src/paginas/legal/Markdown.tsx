import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * S-159: convierte el Markdown de docs/legal/ en elementos de React, sin dependencias y SIN HTML crudo: no usa
 * dangerouslySetInnerHTML; todo texto va como hijo de un elemento y React lo escapa (un `<script>` escrito en el
 * Markdown se ve como texto). Admite lo que usan esos textos: títulos, párrafos, listas (con un nivel de anidación),
 * citas, tablas, **negrita**, `código`, enlaces y los marcadores [PENDIENTE: ...] (resaltados).
 * Enlaces: solo rutas internas («/terminos») y http(s), mailto: o tel:; con cualquier otro esquema (javascript:,
 * data:, «//otro-sitio») se muestra solo el texto del enlace.
 */
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[PENDIENTE:[^\]]*\]|\[[^\]]+\]\([^)\s]+\))/g
const ENLACE = /^\[([^\]]+)\]\(([^)\s]+)\)$/
const RUTA_INTERNA = /^\/(?!\/)/
const ESQUEMA_EXTERNO = /^(https?:\/\/|mailto:|tel:)/i
const ITEM = /^(\s*)(-|\*|\d+\.)\s+(.*)$/
const TITULO = /^(#{1,6})\s+(.*)$/

function enLinea(texto: string): ReactNode[] {
  return texto.split(INLINE).map((trozo, i) => {
    if (trozo === '') return null
    if (trozo.startsWith('**') && trozo.endsWith('**') && trozo.length > 4) return <strong key={i}>{enLinea(trozo.slice(2, -2))}</strong>
    if (trozo.startsWith('`') && trozo.endsWith('`') && trozo.length > 2) return <code key={i}>{trozo.slice(1, -1)}</code>
    if (trozo.startsWith('[PENDIENTE:')) return <mark key={i} className='legal-pendiente'>{trozo}</mark>
    const enlace = ENLACE.exec(trozo)
    if (enlace) {
      const [, etiqueta, destino] = enlace
      if (RUTA_INTERNA.test(destino)) return <Link key={i} to={destino}>{etiqueta}</Link>
      if (ESQUEMA_EXTERNO.test(destino)) return <a key={i} href={destino} target='_blank' rel='noopener noreferrer'>{etiqueta}</a>
      return <Fragment key={i}>{etiqueta}</Fragment>
    }
    return <Fragment key={i}>{trozo}</Fragment>
  })
}

interface ListaMd { ordenada: boolean; inicio: number; items: { texto: string; sub?: ListaMd }[] }

const nuevaLista = (marca: string): ListaMd => ({ ordenada: /\d/.test(marca), inicio: Number.parseInt(marca, 10) || 1, items: [] })

/** Lee una lista desde `desde`: los ítems con sangría de 2 o más espacios cuelgan del ítem anterior (un nivel). */
function leerLista(lineas: string[], desde: number): [ListaMd, number] {
  const lista = nuevaLista(ITEM.exec(lineas[desde])![2])
  let i = desde
  for (let m = ITEM.exec(lineas[i]); m; m = i < lineas.length ? ITEM.exec(lineas[i]) : null) {
    const padre = lista.items[lista.items.length - 1]
    if (m[1].length >= 2 && padre) {
      padre.sub ??= nuevaLista(m[2])
      padre.sub.items.push({ texto: m[3] })
    } else {
      lista.items.push({ texto: m[3] })
    }
    i++
  }
  return [lista, i]
}

function Lista({ lista }: { lista: ListaMd }) {
  const items = lista.items.map((item, j) => <li key={j}>{enLinea(item.texto)}{item.sub && <Lista lista={item.sub} />}</li>)
  return lista.ordenada ? <ol start={lista.inicio !== 1 ? lista.inicio : undefined}>{items}</ol> : <ul>{items}</ul>
}

/** Texto plano de un título (sin **, `código` ni enlaces). */
const textoPlano = (t: string) => t.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
/** Ancla de un título: «3. Qué datos» → «que-datos». */
export const anclaDe = (titulo: string) =>
  textoPlano(titulo).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/^\d+\.\s*/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Secciones (títulos «## ») de un texto, para el índice de la página. */
export function indiceDe(texto: string): { ancla: string; titulo: string }[] {
  return texto.replace(/\r/g, '').split('\n')
    .map((l) => /^##\s+(.*)$/.exec(l)?.[1])
    .filter((t): t is string => !!t)
    .map((t) => ({ ancla: anclaDe(t), titulo: textoPlano(t) }))
}

const celdas = (fila: string) => fila.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
const iniciaBloque = (l: string) => /^(#{1,6}\s|>|\|)/.test(l) || ITEM.test(l)

export default function Markdown({ texto }: { texto: string }) {
  const lineas = texto.replace(/\r/g, '').split('\n')
  const salida: ReactNode[] = []
  let i = 0
  while (i < lineas.length) {
    const l = lineas[i]
    const clave = salida.length
    if (l.trim() === '') { i++; continue }
    const titulo = TITULO.exec(l)
    if (titulo) {
      const Etiqueta = `h${titulo[1].length}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
      salida.push(<Etiqueta key={clave} id={titulo[1].length >= 2 && titulo[1].length <= 3 ? anclaDe(titulo[2]) : undefined}>{enLinea(titulo[2])}</Etiqueta>)
      i++
    } else if (l.startsWith('>')) {
      const partes: string[] = []
      while (i < lineas.length && lineas[i].startsWith('>')) partes.push(lineas[i++].replace(/^>\s?/, ''))
      salida.push(<blockquote key={clave}>{enLinea(partes.join(' '))}</blockquote>)
    } else if (l.startsWith('|')) {
      const filas: string[][] = []
      while (i < lineas.length && lineas[i].startsWith('|')) {
        if (!/^\|[\s:|-]+\|?$/.test(lineas[i])) filas.push(celdas(lineas[i]))
        i++
      }
      const [cabeza, ...cuerpo] = filas
      if (!cabeza) continue
      salida.push(
        <div key={clave} className='legal-tabla'>
          <table>
            <thead><tr>{cabeza.map((c, j) => <th key={j} scope='col'>{enLinea(c)}</th>)}</tr></thead>
            <tbody>{cuerpo.map((f, j) => <tr key={j}>{f.map((c, k) => <td key={k}>{enLinea(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
    } else if (ITEM.test(l)) {
      const [lista, siguiente] = leerLista(lineas, i)
      salida.push(<Lista key={clave} lista={lista} />)
      i = siguiente
    } else {
      const partes: string[] = []
      while (i < lineas.length && lineas[i].trim() !== '' && (partes.length === 0 || !iniciaBloque(lineas[i]))) partes.push(lineas[i++].trim())
      salida.push(<p key={clave}>{enLinea(partes.join(' '))}</p>)
    }
  }
  return <>{salida}</>
}
