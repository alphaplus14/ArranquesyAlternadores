import Medida from '../Medida'
import Resumen from '../Resumen'
import { pesos } from '../numeros'
import { fechaCorta } from '../fechas'
import { textoSaldo } from '../../utilidades/cartera'

/**
 * S-124: resumen de los detalles de cartera y cuentas por pagar: una línea (Saldo, Vencido, Próximo vencimiento) y,
 * desplegado, cuatro tarjetas compactas. Solo muestra lo que le pasan.
 */
export default function ResumenCuenta({ clave, saldo, pieSaldo, vencido, vencidaDesde, proximo, cuarta }: {
  clave: string
  saldo: string
  pieSaldo: string
  vencido: string
  vencidaDesde?: string | null
  proximo?: string | null
  cuarta: { etiqueta: string; valor: number }
}) {
  const valor = Number(saldo)
  const fechaProximo = proximo ? fechaCorta(proximo) : '—'

  return (
    <Resumen
      clave={clave}
      linea
      bajo
      compacto={(
        <>
          <span>Saldo <strong>{textoSaldo(saldo)}</strong></span>
          <span className={Number(vencido) > 0 ? 'resumen-agotados' : ''}>Vencido <strong>{pesos(vencido)}</strong></span>
          <span>Próximo vencimiento <strong>{fechaProximo}</strong></span>
        </>
      )}
    >
      <Medida etiqueta={valor < 0 ? 'Saldo a favor' : 'Saldo'} valor={pesos(Math.abs(valor))} pie={pieSaldo} tono="azul" icono="billetera" />
      <Medida etiqueta="Vencido" valor={pesos(vencido)} pie={vencidaDesde ? `desde ${fechaCorta(vencidaDesde)}` : undefined} tono="rojo" icono="agotados" />
      <Medida etiqueta="Próximo vencimiento" valor={fechaProximo} tono="amarillo" icono="auditoria" />
      <Medida etiqueta={cuarta.etiqueta} valor={cuarta.valor} tono="verde" icono="venta" />
    </Resumen>
  )
}
