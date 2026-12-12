import { useState } from 'react'
import type { GrupoBilleteraCaja, Pagina } from '../../api/tipos'
import Paginacion from '../Paginacion'
import { pesos } from '../numeros'

const POR_PAGINA = 5

/**
 * S-88: saldos de billeteras agrupados por dueño. `etiquetaNeto` es "Movimiento del día" o
 * "Movimiento del mes". El saldo es calculado (anterior + movimiento); no es el efectivo del cajón.
 */
export default function TablaBilleteras({ grupos, etiquetaNeto }: { grupos: GrupoBilleteraCaja[]; etiquetaNeto: string }) {
  const [pagina, setPagina] = useState(1)
  if (grupos.length === 0) return null
  const total = grupos.length
  const ultima = Math.max(1, Math.ceil(total / POR_PAGINA))
  const actual = Math.min(Math.max(1, pagina), ultima)
  const corte = grupos.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA)
  const paginaLista: Pagina<GrupoBilleteraCaja> = { data: corte, current_page: actual, last_page: ultima, total }

  return (
    <div className="billeteras-saldo">
      <h3>Billeteras por dueño</h3>
      <p className="ayuda">El saldo es la suma de lo que ha entrado y salido de cada billetera. No mueve el efectivo de la caja.</p>
      <div role="region" aria-label="Saldos por billetera (desplazable)" tabIndex={0} className="tabla-desplazable caja-tabla-marco">
      <table className="tabla-caja tabla-apilable">
        <caption className="solo-lector">Saldos de billeteras por dueño</caption>
        <thead>
          <tr>
            <th>Dueño</th>
            <th>Billetera</th>
            <th className="col-numero">Saldo anterior</th>
            <th className="col-numero">{etiquetaNeto}</th>
            <th className="col-numero">Saldo</th>
          </tr>
        </thead>
        {corte.map((g) => (
          <tbody key={g.propietario_id ?? 'sin'}>
            <tr className="fila-total">
              <td data-etiqueta="Dueño">{g.propietario}</td>
              <td data-etiqueta="Billetera">{g.cuentas.length === 1 ? g.cuentas[0].nombre : `${g.cuentas.length} billeteras`}</td>
              <td className="col-numero" data-etiqueta="Saldo anterior">{pesos(g.saldo_anterior)}</td>
              <td className="col-numero" data-etiqueta={etiquetaNeto}>{pesos(g.neto)}</td>
              <td className="col-numero" data-etiqueta="Saldo"><strong>{pesos(g.saldo)}</strong></td>
            </tr>
            {g.cuentas.length > 1 && g.cuentas.map((c) => (
              <tr key={c.cuenta_pago_id}>
                <td />
                <td data-etiqueta="Billetera">{c.nombre}</td>
                <td className="col-numero" data-etiqueta="Saldo anterior">{pesos(c.saldo_anterior)}</td>
                <td className="col-numero" data-etiqueta={etiquetaNeto}>{pesos(c.neto)}</td>
                <td className="col-numero" data-etiqueta="Saldo">{pesos(c.saldo)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      </div>
      {ultima > 1 && <Paginacion pagina={paginaLista} onCambiar={setPagina} />}
    </div>
  )
}
