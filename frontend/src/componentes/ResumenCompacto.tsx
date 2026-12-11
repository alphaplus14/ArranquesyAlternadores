import { useState, type ReactNode } from 'react'
import Icono, { type IconoNombre } from './Icono'
import './resumenCompacto.css'

/**
 * RF-29 (S-97): un indicador del resumen compacto: etiqueta pequeña, cifra y, si hace falta, un subtítulo de UNA línea
 * (con elipsis; `titulo` lleva el texto completo). `tono` conserva el color semántico de cada cifra (verde dinero,
 * rojo devoluciones…) con las variables del tema.
 */
export interface IndicadorResumen {
  etiqueta: string
  valor: ReactNode
  subtitulo?: string
  /** Texto completo del subtítulo (title); sin él, el title es el propio subtítulo. */
  titulo?: string
  tono: 'azul' | 'amarillo' | 'rojo' | 'verde'
  icono?: IconoNombre
  /** El indicador principal lleva la cifra más grande; los de apoyo, más pequeña. */
  principal?: boolean
}

/**
 * Resumen compacto de los informes del contable: UNA fila (~48–64 px) con indicadores separados por divisores sutiles y un
 * botón para ocultarla o mostrarla; la elección se recuerda en este navegador (por `clave`). `children` es el detalle que
 * acompaña a la fila (total por cuenta, variación…) y se oculta junto con ella. Pasa ordenadamente a dos filas si no cabe.
 */
export default function ResumenCompacto({ clave, etiqueta, indicadores, children }: {
  clave: string
  /** Nombre accesible de la región. */
  etiqueta: string
  indicadores: IndicadorResumen[]
  children?: ReactNode
}) {
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(clave) !== '0'
    } catch {
      return true
    }
  })
  const alternar = () => setVisible((actual) => {
    const siguiente = !actual
    try { localStorage.setItem(clave, siguiente ? '1' : '0') } catch { /* el navegador puede bloquear el almacenamiento */ }
    return siguiente
  })

  return (
    <section className={visible ? 'resumen-compacto' : 'resumen-compacto oculto'} aria-label={etiqueta}>
      <div className="resumen-compacto-fila">
        {visible ? (
          <ul className="resumen-compacto-indicadores" id={clave}>
            {indicadores.map((i) => (
              <li key={i.etiqueta} className={`indicador-resumen tono-${i.tono}${i.principal ? ' principal' : ''}`} title={i.subtitulo ? undefined : i.titulo}>
                {i.icono && <span className="indicador-icono" aria-hidden><Icono nombre={i.icono} /></span>}
                <div className="indicador-texto">
                  <span className="indicador-etiqueta" title={i.etiqueta}>{i.etiqueta}</span>
                  <div className="indicador-linea">
                    <strong className="indicador-valor">{i.valor}</strong>
                    {i.subtitulo && <small className="indicador-sub" title={i.titulo ?? i.subtitulo}>{i.subtitulo}</small>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : <span className="resumen-compacto-titulo">Resumen</span>}
        <button type="button" className="resumen-compacto-boton" aria-expanded={visible} aria-controls={visible ? clave : undefined} onClick={alternar}>
          {visible ? 'Ocultar resumen' : 'Mostrar resumen'}
          <span className="resumen-compacto-chevron" aria-hidden><Icono nombre="chevron" /></span>
        </button>
      </div>
      {visible && children}
    </section>
  )
}
