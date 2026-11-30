import type { CorreccionIngreso, LineaCorreccionFoto } from '../../api/tipos'
import { formatearFechaHora } from '../../utilidades/fechas'
import { formatoNumero, pesos } from '../numeros'
import { cambiosDeCorreccion } from './DetalleCorreccion'

/** Partes de una línea: cantidad × costo, descuento e IVA. Cada una se compara por separado para resaltar solo la que cambió. */
function partes(l: LineaCorreccionFoto) {
  return {
    valor: `${l.cantidad} × ${pesos(l.costo_unitario)}`,
    descuento: Number(l.descuento_porcentaje) ? `−${formatoNumero(l.descuento_porcentaje)} %` : 'Sin descuento',
    iva: `IVA ${formatoNumero(l.iva_porcentaje)} %`,
  }
}

function LadoLinea({ lado, otro, resaltar }: { lado: LineaCorreccionFoto | null; otro: LineaCorreccionFoto | null; resaltar: boolean }) {
  if (!lado) return <span className="correccion-linea-vacia">Ítem nuevo</span>
  const p = partes(lado)
  const q = otro ? partes(otro) : null
  const celda = (clave: 'valor' | 'descuento' | 'iva') => {
    const cambia = resaltar && (q === null || q[clave] !== p[clave])
    return cambia ? <mark className="correccion-cambio">{p[clave]}</mark> : <span>{p[clave]}</span>
  }
  return <span className="correccion-linea-partes">{celda('valor')}{celda('descuento')}{celda('iva')}</span>
}

/**
 * RF-28 (solo presentación): una corrección del historial de un ingreso como tarjeta. Encabezado con el motivo,
 * quién y cuándo, las unidades y el cambio del total; cuerpo con el «Antes → Después» del documento y de los
 * ítems modificados. Los datos son los mismos de siempre: nada se calcula aquí salvo el sentido del total.
 */
export default function TarjetaCorreccion({ correccion: c, numero, total }: { correccion: CorreccionIngreso; numero: number; total: number }) {
  const { encabezado, lineas } = cambiosDeCorreccion(c.antes, c.despues)
  const nombre = c.usuario?.name ?? '—'
  const anterior = c.total_anterior === null ? null : Number(c.total_anterior)
  const nuevo = Number(c.total_nuevo)
  const sentido = anterior === null || anterior === nuevo ? 'igual' : nuevo < anterior ? 'baja' : 'sube'
  const textoSentido = sentido === 'baja' ? 'Baja' : sentido === 'sube' ? 'Sube' : null
  const explicacion = sentido === 'igual'
    ? 'El total no cambió'
    : sentido === 'baja'
      ? `El total bajó ${pesos(String(anterior! - nuevo))}: de ${pesos(c.total_anterior!)} a ${pesos(c.total_nuevo)}`
      : `El total subió ${pesos(String(nuevo - (anterior ?? 0)))}: de ${pesos(c.total_anterior ?? '0')} a ${pesos(c.total_nuevo)}`

  return (
    <li className="correccion-tarjeta">
      <header className="correccion-cabeza">
        <div className="correccion-quien">
          <span className="correccion-numero">Corrección {numero} de {total}</span>
          <h3 className="correccion-motivo">{c.motivo}</h3>
          <p className="correccion-meta">
            <span>{formatearFechaHora(c.created_at)}</span>
            <span className="correccion-usuario"><span className="avatar pequeno" aria-hidden>{nombre.trim().charAt(0).toUpperCase() || '?'}</span>{nombre}</span>
          </p>
        </div>
        <div className="correccion-resumen">
          <span className="correccion-etiquetas">
            <span className="correccion-etiqueta" title="Unidades que la corrección agregó al inventario">+{c.unidades_creadas} unidades</span>
            <span className="correccion-etiqueta" title="Unidades que la corrección retiró del inventario">−{c.unidades_retiradas} unidades</span>
          </span>
          <span className={`correccion-total ${sentido}`} title={explicacion} aria-label={explicacion} tabIndex={0}>
            <span>{c.total_anterior === null ? '—' : pesos(c.total_anterior)}</span>
            <span aria-hidden>→</span>
            <strong>{pesos(c.total_nuevo)}</strong>
            {textoSentido && <span className="correccion-sentido">{sentido === 'baja' ? '▼' : '▲'} {textoSentido}</span>}
          </span>
        </div>
      </header>

      <div className="correccion-cuerpo">
        {encabezado.length > 0 && (
          <table className="correccion-tabla">
            <caption className="solo-lector">Cambios del documento en la corrección {numero}</caption>
            <thead><tr><th scope="col">Concepto</th><th scope="col" className="col-numero">Antes</th><th scope="col" className="col-numero">Después</th></tr></thead>
            <tbody>
              {encabezado.map(([campo, antes, despues]) => (
                <tr key={campo}>
                  <th scope="row">{campo}</th>
                  <td className="col-numero correccion-antes">{antes}</td>
                  <td className="col-numero correccion-despues">{despues}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {lineas.length > 0 && (
          <section className="correccion-items" aria-label={`Ítems modificados en la corrección ${numero}`}>
            <h4>Ítems modificados</h4>
            <ul>
              {lineas.map(({ antes, despues, k }) => (
                <li key={k}>
                  <strong className="correccion-ref">{despues.codigo_referencia ?? `#${despues.referencia_id}`}</strong>
                  <div className="correccion-par">
                    <div>
                      <span className="correccion-lado">Antes</span>
                      <LadoLinea lado={antes} otro={despues} resaltar={false} />
                    </div>
                    <div>
                      <span className="correccion-lado">Después</span>
                      {despues.cantidad === 0
                        ? <strong>Ítem quitado</strong>
                        : <LadoLinea lado={despues} otro={antes} resaltar />}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {encabezado.length === 0 && lineas.length === 0 && <p className="ayuda">Sin cambios visibles.</p>}
      </div>
    </li>
  )
}
