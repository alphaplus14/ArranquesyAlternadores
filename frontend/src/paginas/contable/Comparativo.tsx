import { useQuery } from '@tanstack/react-query'
import './movil.css'
import { api, mensajeError } from '../../api/cliente'
import ErrorCarga from '../../componentes/ErrorCarga'
import Icono from '../../componentes/Icono'
import LeyendaPeriodos from '../../componentes/graficos/LeyendaPeriodos'
import LineasComparadas from '../../componentes/graficos/LineasComparadas'
import ProveedoresComparados from '../../componentes/graficos/ProveedoresComparados'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { pesos } from '../../componentes/numeros'
import Bloque, { Destacado, Detalle } from './comparativo/Bloque'
import { idBloque } from './comparativo/navegacion'
import Cifra, { CifraPrincipal, Fila, FilaComparada } from './comparativo/Cifra'
import ComoLeer from './comparativo/ComoLeer'
import Esqueleto from './comparativo/Esqueleto'
import { dias, etiquetaMes, mesActual, nombreMes, rango } from './comparativo/meses'
import { TramaPeriodoB } from './comparativo/Muestra'
import PeriodosComparados from './comparativo/PeriodosComparados'
import SelectorPeriodo, { type FiltrosComparativo } from './comparativo/SelectorPeriodo'
import { SIN_DATOS } from './comparativo/TextoVariacion'
import './comparativo.css'

/**
 * S-147 (RF-29, RF-30): «Comparativo» del contable (el admin también lo ve). Solo lectura: todas las cifras, variaciones
 * y series las calcula el servidor (ComparativoService); aquí solo se muestran. Los controles viven en la URL.
 * S-175 (presentación y uso, sin cambiar cálculos ni permisos). Recorrido de lectura:
 * controles y los dos meses que se comparan → resumen de 5 cifras (cada una lleva a su bloque) → dos grupos:
 * «Ventas y cobros» (Ventas, Devoluciones, Cartera) y «Compras y pagos» (Compras, Proveedores). Cada bloque: qué mide,
 * su cifra principal con la proporción entre meses, el detalle alineado por columnas, su gráfico de apoyo y, al pie,
 * «Ver datos en tabla» y «Ver informe de …». Los componentes de presentación viven en `./comparativo/`.
 */

/** La pastilla de variación se mantiene exportada aquí con la misma firma (la usa también la pantalla Devoluciones). */
export { TextoVariacion } from './comparativo/TextoVariacion'

type EstadoVariacion = 'normal' | 'nuevo' | 'sin_base' | 'sin_datos'
export interface Variacion { absoluta: string | null; porcentaje: number | null; estado: EstadoVariacion }
export interface Valor { a: string; b: string | null; variacion: Variacion }
interface Periodo { mes: string; desde: string; hasta: string; dias: number; con_datos: boolean }
export interface Comparativo {
  periodos: { a: Periodo; b: Periodo; comparar: string; alcance: 'hasta_hoy' | 'mes_completo'; alcance_solicitado: string }
  compras: { total: Valor; documentos: Valor; contado: Valor; credito: Valor; proveedores: { nombre: string; a: string; b: string | null }[] }
  ventas: { total: Valor; contado: Valor; credito: Valor; ventas: Valor; acumulado: { dia: number; a: string | null; b: string | null }[] }
  /** S-149: del informe «Devoluciones» (mismo servicio); `tasa` en % con 1 decimal, null = sin ventas. */
  devoluciones: { valor: Valor; unidades: Valor; devoluciones: Valor; tasa: { a: number | null; b: number | null; puntos: number | null } }
  cartera: { recaudo: Valor; recaudo_sas: Valor; por_cobrar: Valor; vencida: Valor }
  proveedores: { pagado: Valor; por_pagar: Valor; vencido: Valor }
}

const numero = (v: string | null) => (v === null ? 0 : Number(v))
const porcentaje = (t: number | null) => (t === null ? '—' : `${t.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`)
const sinFormato = (n: string) => n
const pesosB = (v: string | null) => (v === null ? SIN_DATOS : pesos(v))

/** El servidor ya entrega los 5 mayores y «Otros»; si llegara la lista completa, se limita igual: 5 y el resto sumado en «Otros». */
function limitarProveedores(lista: Comparativo['compras']['proveedores']) {
  const normal = lista.filter((p) => p.nombre !== 'Otros')
  const otros = [...normal.slice(5), ...lista.filter((p) => p.nombre === 'Otros')]
  const filas = normal.slice(0, 5).map((p) => ({ nombre: p.nombre, a: numero(p.a), b: p.b === null ? null : numero(p.b) }))
  if (otros.length > 0) {
    filas.push({ nombre: 'Otros', a: otros.reduce((s, p) => s + numero(p.a), 0), b: otros.some((p) => p.b === null) ? null : otros.reduce((s, p) => s + numero(p.b), 0) })
  }
  return filas
}

const POR_DEFECTO: FiltrosComparativo = { periodo: '', comparar: 'mes_anterior', mes_b: '', alcance: '' }

export default function ComparativoContable() {
  const { filtros, fijar } = useFiltrosUrl(POR_DEFECTO)
  const parametros = {
    periodo: filtros.periodo || undefined,
    comparar: filtros.comparar === 'mes' ? (filtros.mes_b || undefined) : filtros.comparar,
    alcance: filtros.alcance || undefined,
  }
  const consulta = useQuery({
    queryKey: ['comparativo', parametros],
    queryFn: async () => (await api.get<Comparativo>('/contable/comparativo', { params: parametros })).data,
    placeholderData: (previo) => previo,
    enabled: filtros.comparar !== 'mes' || filtros.mes_b !== '',
  })
  const d = consulta.data
  // Mientras llegan las cifras de otro mes se siguen viendo las anteriores: se atenúan y se avisa.
  const actualizando = consulta.isFetching && consulta.isPlaceholderData
  const mesA = d ? etiquetaMes(d.periodos.a.mes) : ''
  const mesB = d ? etiquetaMes(d.periodos.b.mes) : ''
  const anioA = mesA.slice(-4)
  const anioB = mesB.slice(-4)
  const conDatos = !!d && (d.periodos.a.con_datos || d.periodos.b.con_datos)
  const enMesActual = !filtros.periodo || filtros.periodo === mesActual()
  const comun = { a: mesA, b: mesB }

  return (
    <div className="pila comparativo movil-contable">
      <div className="pagina-encabezado">
        <h1>Comparativo</h1>
        <p>Compare dos meses en ventas, devoluciones, cartera, compras y pagos a proveedores. Se consulta solo en pantalla.</p>
      </div>

      <div className="panel comp-filtros">
        <SelectorPeriodo filtros={filtros} fijar={fijar} mesB={d?.periodos.b.mes} />
        {d && (
          <div className="comp-meses">
            <PeriodosComparados
              a={{ nombre: nombreMes(d.periodos.a.mes), dias: dias(d.periodos.a) }}
              b={{ nombre: nombreMes(d.periodos.b.mes), dias: dias(d.periodos.b) }}
              actualizando={actualizando}
            />
            <p className="solo-lector" role="status">
              {[
                `Comparando ${rango(d.periodos.a)}${anioA === anioB ? '' : ` ${anioA}`} contra ${rango(d.periodos.b)}${anioA === anioB ? '' : ` ${anioB}`}`,
                d.periodos.alcance_solicitado === 'hasta_hoy' && d.periodos.alcance === 'mes_completo' ? ' (un mes cerrado se compara completo)' : '',
              ].join('')}.
            </p>
            {!d.periodos.b.con_datos && (
              <p className="ayuda comp-aviso-datos"><Icono nombre="info" /><span>{mesB}: {SIN_DATOS.toLowerCase()} (es anterior al primer registro del sistema).</span></p>
            )}
          </div>
        )}
        <ComoLeer />
      </div>

      {consulta.isError && <ErrorCarga texto={mensajeError(consulta.error)} onReintentar={() => consulta.refetch()} />}
      {consulta.isPending && consulta.fetchStatus !== 'idle' && <Esqueleto />}
      {d && !conDatos && (
        <div className="vacio vacio-con-accion comp-vacio" role="status">
          <p><strong>Sin datos para este período.</strong></p>
          <p>No hay registros en {nombreMes(d.periodos.a.mes)} ni en {nombreMes(d.periodos.b.mes)}. Elija otro mes con las flechas o en la lista «Mes».</p>
          {!enMesActual && <button type="button" className="boton secundario" onClick={() => fijar({ periodo: '' })}>Volver a este mes</button>}
        </div>
      )}

      {d && conDatos && (
        <div className="comp-resultados" data-actualizando={actualizando || undefined} aria-busy={actualizando || undefined}>
          <TramaPeriodoB />
          <h2 className="solo-lector">Resumen</h2>
          <div className="comp-resumen">
            <Cifra area="ventas" titulo="Ventas" valor={d.ventas.total} destino={idBloque('ventas')} {...comun} />
            <Cifra area="devoluciones" titulo="Devoluciones" valor={d.devoluciones.valor} destino={idBloque('devoluciones')} {...comun} />
            <Cifra area="cartera" titulo="Recaudo de cartera" valor={d.cartera.recaudo} destino={idBloque('cartera')} {...comun} />
            <Cifra area="compras" titulo="Compras" valor={d.compras.total} destino={idBloque('compras')} {...comun} />
            <Cifra area="proveedores" titulo="Pagado a proveedores" valor={d.proveedores.pagado} destino={idBloque('proveedores')} {...comun} />
          </div>

          <div className="comp-grupos">
            <div className="comp-grupo">
              <h2 className="comp-grupo-titulo">Ventas y cobros</h2>

              <Bloque area="ventas" titulo="Ventas" informe="ventas-credito" nombreInforme="ventas a crédito" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
                descripcion="Ventas netas: ya restan las devoluciones de ventas cerradas. Con IVA, por la fecha de cierre de la venta."
                resumen={`Ventas: ${mesA} ${pesos(d.ventas.total.a)}, ${mesB} ${pesosB(d.ventas.total.b)}.`}
                tabla={{ cabeza: ['Día', mesA, mesB], filas: d.ventas.acumulado.map((p) => [`Día ${p.dia}`, p.a === null ? '—' : pesos(p.a), p.b === null ? (d.periodos.b.con_datos ? '—' : SIN_DATOS) : pesos(p.b)]) }}>
                <Destacado cifra={<CifraPrincipal titulo="Total vendido (con IVA)" valor={d.ventas.total} {...comun} />}>
                  <Detalle {...comun}>
                    <Fila titulo="De contado" valor={d.ventas.contado} {...comun} />
                    <Fila titulo="A crédito" valor={d.ventas.credito} {...comun} />
                    <Fila titulo="Ventas cerradas" valor={d.ventas.ventas} formato={sinFormato} {...comun} />
                  </Detalle>
                </Destacado>
                <div className="comp-seccion">
                  <h4>Acumulado por día</h4>
                  <LeyendaPeriodos {...comun} />
                  <LineasComparadas
                    a={mesA} b={mesB} nombre="Ventas acumuladas"
                    puntos={d.ventas.acumulado.map((p) => ({ dia: p.dia, a: p.a === null ? null : numero(p.a), b: p.b === null ? null : numero(p.b) }))}
                    resumen={`Ventas acumuladas por día: ${mesA} ${pesos(d.ventas.total.a)}; ${mesB} ${pesosB(d.ventas.total.b)}`}
                  />
                </div>
              </Bloque>

              <Bloque area="devoluciones" titulo="Devoluciones" informe="devoluciones" nombreInforme="devoluciones" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
                descripcion="Lo devuelto de ventas ya cerradas, con IVA, por la fecha de la devolución."
                resumen={`Devoluciones: ${mesA} ${pesos(d.devoluciones.valor.a)}, tasa ${porcentaje(d.devoluciones.tasa.a)}; ${mesB} ${pesosB(d.devoluciones.valor.b)}, tasa ${porcentaje(d.devoluciones.tasa.b)}.`}
                tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                  ['Valor devuelto (con IVA)', pesos(d.devoluciones.valor.a), pesosB(d.devoluciones.valor.b)],
                  ['Unidades devueltas', d.devoluciones.unidades.a, d.devoluciones.unidades.b ?? SIN_DATOS],
                  ['Devoluciones', d.devoluciones.devoluciones.a, d.devoluciones.devoluciones.b ?? SIN_DATOS],
                  ['Tasa de devolución', porcentaje(d.devoluciones.tasa.a), d.periodos.b.con_datos ? porcentaje(d.devoluciones.tasa.b) : SIN_DATOS],
                ] }}>
                <Destacado cifra={<CifraPrincipal titulo="Valor devuelto" valor={d.devoluciones.valor} {...comun} />}>
                  <Detalle {...comun}>
                    <Fila titulo="Devoluciones" valor={d.devoluciones.devoluciones} formato={sinFormato} {...comun} />
                    <Fila titulo="Unidades" valor={d.devoluciones.unidades} formato={sinFormato} {...comun} />
                    <FilaComparada
                      titulo="Tasa de devolución" {...comun}
                      textoA={porcentaje(d.devoluciones.tasa.a)}
                      textoB={d.devoluciones.tasa.b === null ? (d.periodos.b.con_datos ? '—' : SIN_DATOS) : porcentaje(d.devoluciones.tasa.b)}
                      cambio={d.devoluciones.tasa.puntos !== null && <span className="variacion neutra">{d.devoluciones.tasa.puntos > 0 ? '↑ +' : d.devoluciones.tasa.puntos < 0 ? '↓ −' : '→ '}{Math.abs(d.devoluciones.tasa.puntos).toLocaleString('es-CO', { minimumFractionDigits: 1 })} puntos</span>}
                    />
                  </Detalle>
                </Destacado>
                <p className="ayuda">Tasa = valor devuelto ÷ valor vendido (bruto) del mismo período.</p>
              </Bloque>

              <Bloque area="cartera" titulo="Cartera" informe="recaudo-cartera" nombreInforme="recaudo de cartera" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
                descripcion="Abonos de clientes registrados en el período, sin los anulados. Los saldos son los del último día de cada período."
                resumen={`Recaudo de cartera: ${mesA} ${pesos(d.cartera.recaudo.a)}, ${mesB} ${pesosB(d.cartera.recaudo.b)}.`}
                tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                  ['Recaudo de cartera (abonos)', pesos(d.cartera.recaudo.a), pesosB(d.cartera.recaudo.b)],
                  ['Recaudo SAS (anotación)', pesos(d.cartera.recaudo_sas.a), pesosB(d.cartera.recaudo_sas.b)],
                  ['Cartera por cobrar al cierre', pesos(d.cartera.por_cobrar.a), pesosB(d.cartera.por_cobrar.b)],
                  ['Cartera vencida al cierre', pesos(d.cartera.vencida.a), pesosB(d.cartera.vencida.b)],
                ] }}>
                <Destacado cifra={<CifraPrincipal titulo="Recaudo (abonos)" valor={d.cartera.recaudo} {...comun} />}>
                  <Detalle {...comun}>
                    <Fila titulo="Recaudo SAS (anotación)" valor={d.cartera.recaudo_sas} {...comun} />
                    <Fila titulo="Por cobrar al cierre" valor={d.cartera.por_cobrar} {...comun} />
                    <Fila titulo="Vencida al cierre" valor={d.cartera.vencida} {...comun} />
                  </Detalle>
                </Destacado>
              </Bloque>
            </div>

            <div className="comp-grupo">
              <h2 className="comp-grupo-titulo">Compras y pagos</h2>

              <Bloque area="compras" titulo="Compras" informe="compras" nombreInforme="compras" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
                descripcion="Compras confirmadas, por la fecha del documento. Una remisión ya cubierta por una factura no se cuenta dos veces."
                resumen={`Compras: ${mesA} ${pesos(d.compras.total.a)}, ${mesB} ${pesosB(d.compras.total.b)}.`}
                tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                  ['Total comprado', pesos(d.compras.total.a), pesosB(d.compras.total.b)],
                  ['Documentos', d.compras.documentos.a, d.compras.documentos.b ?? SIN_DATOS],
                  ['De contado', pesos(d.compras.contado.a), pesosB(d.compras.contado.b)],
                  ['A crédito', pesos(d.compras.credito.a), pesosB(d.compras.credito.b)],
                  ...d.compras.proveedores.map((p) => [p.nombre, pesos(p.a), pesosB(p.b)]),
                ] }}>
                <Destacado cifra={<CifraPrincipal titulo="Total comprado" valor={d.compras.total} {...comun} />}>
                  <Detalle {...comun}>
                    <Fila titulo="Documentos" valor={d.compras.documentos} formato={sinFormato} {...comun} />
                    <Fila titulo="De contado" valor={d.compras.contado} {...comun} />
                    <Fila titulo="A crédito" valor={d.compras.credito} {...comun} />
                  </Detalle>
                </Destacado>
                <div className="comp-seccion">
                  <h4>Por proveedor</h4>
                  <LeyendaPeriodos {...comun} />
                  <ProveedoresComparados {...comun} resumen="Compras por proveedor, los 5 mayores y otros" filas={limitarProveedores(d.compras.proveedores)} />
                </div>
              </Bloque>

              <Bloque area="proveedores" titulo="Proveedores" informe="pagos-proveedores" nombreInforme="pagos a proveedores" desde={d.periodos.a.desde} hasta={d.periodos.a.hasta}
                descripcion="Pagos a proveedores registrados en el período, sin los anulados. Los saldos son los del último día de cada período."
                resumen={`Pagado a proveedores: ${mesA} ${pesos(d.proveedores.pagado.a)}, ${mesB} ${pesosB(d.proveedores.pagado.b)}.`}
                tabla={{ cabeza: ['Concepto', mesA, mesB], filas: [
                  ['Pagado a proveedores', pesos(d.proveedores.pagado.a), pesosB(d.proveedores.pagado.b)],
                  ['Por pagar al cierre', pesos(d.proveedores.por_pagar.a), pesosB(d.proveedores.por_pagar.b)],
                  ['Vencido al cierre', pesos(d.proveedores.vencido.a), pesosB(d.proveedores.vencido.b)],
                ] }}>
                <Destacado cifra={<CifraPrincipal titulo="Pagado" valor={d.proveedores.pagado} {...comun} />}>
                  <Detalle {...comun}>
                    <Fila titulo="Por pagar al cierre" valor={d.proveedores.por_pagar} {...comun} />
                    <Fila titulo="Vencido al cierre" valor={d.proveedores.vencido} {...comun} />
                  </Detalle>
                </Destacado>
              </Bloque>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
