import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * Convierte el Markdown de docs/legal/ en elementos de React sin dependencias ni HTML crudo.
 * Admite lo que esos textos usan: títulos, párrafos, listas, citas, tablas, **negrita**, `código`,
 * enlaces y los marcadores [PENDIENTE: ...] (resaltados para que no pasen inadvertidos).
 */
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[PENDIENTE:[^\]]*\]|\[[^\]]+\]\([^)]+\))/g

function enLinea(texto: string): ReactNode[] {
  return texto.split(INLINE).map((trozo, i) => {
    if (trozo.startsWith('**')) return <strong key={i}>{trozo.slice(2, -2)}</strong>
    if (trozo.startsWith('`')) return <code key={i}>{trozo.slice(1, -1)}</code>
    if (trozo.startsWith('[PENDIENTE:')) return <mark key={i} className="legal-pendiente">{trozo}</mark>
    const enlace = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(trozo)
    if (enlace) {
      return enlace[2].startsWith('/')
        ? <Link key={i} to={enlace[2]}>{enlace[1]}</Link>
        : <a key={i} href={enlace[2]} target="_blank" rel="noopener noreferrer">{enlace[1]}</a>
    }
    return <Fragment key={i}>{trozo}</Fragment>
  })
}

const celdas = (fila: string) => fila.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
const esItem = (l: string) => /^(-|\d+\.)\s/.test(l)

export default function Markdown({ texto }: { texto: string }) {
  const lineas = texto.replace(/\r/g, '').split('\n')
  const salida: ReactNode[] = []
  let i = 0
  while (i < lineas.length) {
    const l = lineas[i]
    const clave = salida.length
    if (l.trim() === '') { i++; continue }
    const titulo = /^(#{1,3})\s+(.*)$/.exec(l)
    if (titulo) {
      const Etiqueta = `h${titulo[1].length}` as 'h1' | 'h2' | 'h3'
      salida.push(<Etiqueta key={clave}>{enLinea(titulo[2])}</Etiqueta>)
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
      salida.push(
        <div key={clave} className="legal-tabla">
          <table>
            <thead><tr>{cabeza.map((c, j) => <th key={j} scope="col">{enLinea(c)}</th>)}</tr></thead>
            <tbody>{cuerpo.map((f, j) => <tr key={j}>{f.map((c, k) => <td key={k}>{enLinea(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
    } else if (esItem(l)) {
      const ordenada = /^\d/.test(l)
      const items: string[] = []
      while (i < lineas.length && lineas[i].trim() !== '' && esItem(lineas[i])) {
        items.push(lineas[i].replace(/^(-|\d+\.)\s+/, ''))
        i++
      }
      const Lista = ordenada ? 'ol' : 'ul'
      salida.push(<Lista key={clave}>{items.map((t, j) => <li key={j}>{enLinea(t)}</li>)}</Lista>)
    } else {
      const partes: string[] = []
      while (i < lineas.length && lineas[i].trim() !== '' && !/^(#|>|\|)/.test(lineas[i]) && !esItem(lineas[i])) partes.push(lineas[i++])
      salida.push(<p key={clave}>{enLinea(partes.join(' '))}</p>)
    }
  }
  return <>{salida}</>
}
