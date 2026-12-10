import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import BotonFila from '../../componentes/BotonFila'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import type { ListaCartera, ResumenCartera } from '../../api/tipos'
import { useListaPaginada } from '../../hooks/useListaPaginada'
import ErrorCarga from '../../componentes/ErrorCarga'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import BarraFiltros from '../../componentes/BarraFiltros'
import type { AtajoPeriodo } from '../../utilidades/atajosPeriodo'
import Medida from '../../componentes/Medida'
import Resumen from '../../componentes/Resumen'
import Paginacion from '../../componentes/Paginacion'
import BarraAntiguedad from '../../componentes/cartera/BarraAntiguedad'
import DialogoRegistrarAbono from '../../componentes/cartera/DialogoRegistrarAbono'
import Icono from '../../componentes/Icono'
import { pesos } from '../../componentes/numeros'
import { fechaCorta } from '../../componentes/fechas'
import { textoSaldo } from '../../utilidades/cartera'
import { hoyEnBogota } from '../../utilidades/periodos'
import { rangoAtajo } from '../../utilidades/atajosPeriodo'
import { TituloOculto } from '../../componentes/TituloOculto'

/** S-102: «Este mes» arranca el día 1 y termina HOY (no el último día del mes); «Todo» deja las fechas vacías. */
const ATAJOS_CARTERA: { valor: Exclude<AtajoPeriodo, 'personalizado'>; texto: string }[] = [
  { valor: 'este_mes', texto: 'Este mes' },
  { valor: 'mes_anterior', texto: 'Mes anterior' },
  { valor: 'ultimos_90', texto: 'Últimos 90 días' },
  { valor: 'este_anio', texto: 'Este año' },
  { valor: 'todos', texto: 'Todo' },
]

const CERO = { al_dia: '0.00', d1_30: '0.00', d31_60: '0.00', d61_90: '0.00', mas_90: '0.00' }

/**
 * RF-15 / RF-18 (S-30): cartera de clientes. Saldo, vencido y próximo vencimiento por cliente,
 * mayor saldo primero, con la antigüedad del conjunto. Mostrador y admin. Solo en pantalla.
 */
export default function Cartera() {
  const qc = useQueryClient()
  const { search: filtrosLista } = useLocation() // la miga de la ficha vuelve con estos filtros
  // S-89: filtros en la URL (se conservan al entrar a un cliente y volver).
  // Período: arranca en el mes actual (Bogotá) ya en la primera consulta; si el usuario vacía una fecha, queda vacía (`?desde=`).
  const mes = rangoAtajo('este_mes')
  const { filtros: f, fijar, activos, limpiar } = useFiltrosUrl({ q: '', saldo: '1', vencidos: '0', desde: mes.desde, hasta: mes.hasta }, '', 'pagina', ['desde', 'hasta'])
  const q = f.q
  const soloConSaldo = f.saldo === '1'
  const soloVencidos = f.vencidos === '1'
  const { desde, hasta } = f // RF-15: ventas a crédito cerradas dentro del período
  const [abonando, setAbonando] = useState<ResumenCartera | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const disparador = useRef<HTMLButtonElement | null>(null)
  const enPeriodo = Boolean(desde || hasta)
  const termino = q.trim() // el buscador de BarraFiltros ya espera 300 ms

  const filtros = { termino, soloConSaldo, soloVencidos, desde, hasta }
  const { filas, resultado, irA, cargando, error, reintentar } = useListaPaginada<ResumenCartera>({
    clave: ['cartera', filtros],
    filtros: { q, soloConSaldo, soloVencidos, desde, hasta },
    porPagina: { defecto: 25 }, // S-70
    traer: async (page, porPagina) => (await api.get<ListaCartera>('/cartera', {
      params: {
        busqueda: termino || undefined,
        solo_con_saldo: soloConSaldo ? 1 : 0,
        solo_vencidos: soloVencidos ? 1 : 0,
        desde: desde || undefined,
        hasta: hasta || undefined,
        page,
        por_pagina: porPagina,
      },
    })).data,
  })
  const lista = resultado as ListaCartera | undefined
  const t = lista?.totales
  // S-102: la columna «Ventas del período» solo se muestra si algún valor de la consulta actual es > 0 (los saldos cargados no cuentan).
  const columnaPeriodo = enPeriodo && filas.some((f) => Number(f.ventas_periodo ?? 0) > 0)

  const cerrarAbono = () => {
    setAbonando(null)
    setTimeout(() => disparador.current?.focus(), 0)
  }

  return (
    <div className="pila pagina-tabla-fija pagina-cartera">
      <TituloOculto>Cartera</TituloOculto>
      <Resumen
        clave="cartera-resumen"
        compacto={(
          <>
            <span>Cartera <strong>{t ? pesos(t.cartera_total) : '—'}</strong></span>
            <span className={t && Number(t.vencido_total) > 0 ? 'resumen-agotados' : ''}>Vencido <strong>{t ? pesos(t.vencido_total) : '—'}</strong></span>
            <span>Clientes con saldo <strong>{t ? t.clientes_con_saldo : '—'}</strong></span>
          </>
        )}
      >
        <Medida etiqueta="Cartera total" valor={t ? pesos(t.cartera_total) : '—'} pie={t && Number(t.saldo_a_favor) > 0 ? `${pesos(t.saldo_a_favor)} a favor de clientes` : undefined} tono="azul" icono="billetera" />
        <Medida etiqueta="Vencido" valor={t ? pesos(t.vencido_total) : '—'} pie={t ? `${t.clientes_vencidos} cliente(s)` : undefined} tono="rojo" icono="agotados" />
        <Medida etiqueta="Clientes con saldo" valor={t ? t.clientes_con_saldo : '—'} tono="amarillo" icono="persona" />
        {enPeriodo && <Medida etiqueta="Ventas del período" valor={t?.ventas_periodo_total ? pesos(t.ventas_periodo_total) : '—'} pie="a crédito, cerradas en el rango" tono="azul" icono="billetera" />}
        <Medida etiqueta="Corte" valor={fechaCorta(lista?.corte ?? hoyEnBogota())} pie="hoy" tono="verde" icono="auditoria" />
      </Resumen>

      <section className="tarjeta-pagina tarjeta-tabla">
        <BarraFiltros
          busqueda={{ valor: q, onCambio: (v) => fijar({ q: v }), placeholder: 'Cliente, NIT, n.º de venta o factura', etiqueta: 'Buscar' }}
          periodo={{ desde, hasta, onCambio: (d, h) => fijar({ desde: d, hasta: h }), atajos: ATAJOS_CARTERA, etiqueta: 'Ventas del período', agruparRango: true }}
          activos={0} // «Limpiar» propio de Cartera (abajo): botón de ancho reservado, sin contador
          onLimpiar={limpiar}
          clase="barra-lista barra-cartera"
        >
          {/* Botones que se encienden (reemplazan las casillas); «Con saldo» arranca activo y no cuenta como filtro. */}
          {/* S-124: activos con tinte de acento (no el relleno de «Abonar»). «Con saldo» es el predeterminado: sin ×. Los demás se quitan solos con su ×. */}
          <button type="button" className={soloConSaldo ? 'chip-cuenta chip-filtro chip-tinte activa' : 'chip-cuenta chip-filtro chip-tinte'} aria-pressed={soloConSaldo} onClick={() => fijar({ saldo: soloConSaldo ? '0' : '1' })}>
            {soloConSaldo && <span className="chip-check" aria-hidden>✓</span>}Con saldo
          </button>
          <span className={soloVencidos ? 'chip-filtro-grupo activa' : 'chip-filtro-grupo'}>
            <button type="button" className={soloVencidos ? 'chip-cuenta chip-filtro chip-tinte activa' : 'chip-cuenta chip-filtro chip-tinte'} aria-pressed={soloVencidos} onClick={() => fijar({ vencidos: soloVencidos ? '0' : '1' })}>
              {soloVencidos && <span className="chip-check" aria-hidden>✓</span>}Vencidos
            </button>
            {soloVencidos && <button type="button" className="chip-quitar" aria-label="Quitar el filtro Vencidos" onClick={() => fijar({ vencidos: '0' })}><Icono nombre="quitar" /></button>}
          </span>
          {/* Siempre ocupa su lugar (ancho fijo): la fila no se mueve al aparecer; oculto y fuera del orden de tabulación si no hay nada que limpiar. */}
          <span className="limpiar-reserva">
            <button type="button" className="ghost-limpiar" aria-label="Limpiar los filtros y volver a los predeterminados" hidden={activos === 0} onClick={limpiar}>
              <Icono nombre="filtro-limpiar" /><span>Limpiar</span>
            </button>
          </span>
        </BarraFiltros>

        <BarraAntiguedad valores={t?.antiguedad ?? CERO} />
        {aviso && <div className="aviso ok" role="status">{aviso}</div>}

        {filas.length === 0 && error ? (
          <ErrorCarga onReintentar={reintentar} />
        ) : filas.length === 0 ? (
          <p className="vacio vacio-recuadro">{cargando ? 'Cargando…' : 'Ningún cliente con esos filtros.'}</p>
        ) : (
          <div role="region" aria-label="Cartera (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena tabla-cartera-caja">
          <table className={cargando ? 'tabla-apilable tabla-cartera actualizando' : 'tabla-apilable tabla-cartera'}>
            <caption className="solo-lector">Clientes con su saldo, mayor saldo primero</caption>
            <thead><tr><th>Cliente</th>{columnaPeriodo && <th className="col-numero">Ventas del período</th>}<th className="col-numero">Saldo</th><th className="col-numero">Vencido</th><th>Próximo vencimiento</th><th className="boton-fila-columna boton-fila-doble">Acciones</th></tr></thead>
            <tbody>
              {filas.map((f) => f.cliente && (
                <tr key={f.cliente.id}>
                  <td data-etiqueta="Cliente">
                    <span>
                      <strong className="nombre-fila">{f.cliente.nombre}</strong>{f.cliente.documento && <small className="bloque">{f.cliente.documento}</small>}
                      {f.coincidencia && (
                        <small className="bloque coincidencia-venta">
                          Venta #{f.coincidencia.venta_id}{f.coincidencia.factura_contapyme ? ` · factura ${f.coincidencia.factura_contapyme}` : ''}
                        </small>
                      )}
                    </span>
                  </td>
                  {columnaPeriodo && <td data-etiqueta="Ventas del período" className="col-numero">{pesos(f.ventas_periodo ?? '0')}</td>}
                  <td data-etiqueta="Saldo" className="col-numero">
                    {f.saldo_a_favor ? <span className="chip saldo-favor">{textoSaldo(f.saldo)}</span> : <strong>{pesos(f.saldo)}</strong>}
                    {/* S-140: saldo a favor por aplicar a facturas (recibos con excedente). */}
                    {Number(f.a_favor_disponible ?? 0) > 0 && <small className="bloque"><span className="chip saldo-favor">A favor {pesos(f.a_favor_disponible ?? 0)}</span></small>}
                  </td>
                  <td data-etiqueta="Vencido" className={Number(f.vencido) > 0 ? 'col-numero agotado' : 'col-numero'}>{pesos(f.vencido)}</td>
                  <td data-etiqueta="Próximo vencimiento">{f.proximo_vencimiento ? fechaCorta(f.proximo_vencimiento) : '—'}</td>
                  <td className="celda-accion boton-fila-columna boton-fila-doble">
                    <div className="acciones-fila boton-fila-acciones">
                      <BotonFila
                        variante="ver"
                        state={{ lista: filtrosLista }}
                        to={f.coincidencia ? `/cartera/${f.cliente.id}?q=${encodeURIComponent(`#${f.coincidencia.venta_id}`)}` : `/cartera/${f.cliente.id}`}
                        descripcion={f.coincidencia ? `Ver la venta #${f.coincidencia.venta_id} de ${f.cliente.nombre}` : `Ver la cartera de ${f.cliente.nombre}`}
                      />
                      <BotonFila
                        variante="pagar"
                        etiqueta="Abonar"
                        // S-79: el abono va a una venta con saldo; sin saldo no hay a cuál.
                        disabled={!f.cliente.activo || Number(f.saldo) <= 0}
                        title={!f.cliente.activo ? 'Cliente inactivo' : Number(f.saldo) <= 0 ? 'Este cliente no tiene facturas con saldo.' : undefined}
                        descripcion={`Abonar a ${f.cliente.nombre}`}
                        onClick={(e) => { disparador.current = e.currentTarget; setAviso(null); setAbonando(f) }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
        <Paginacion pagina={resultado} onCambiar={irA} />
      </section>

      {abonando?.cliente && (
        <DialogoRegistrarAbono
          cliente={abonando.cliente}
          saldo={abonando.saldo}
          onCerrar={cerrarAbono}
          onGuardado={(recibo, resumen) => {
            qc.invalidateQueries({ queryKey: ['cartera'] })
            qc.invalidateQueries({ queryKey: ['cartera-cliente', recibo.cliente_id] })
            qc.invalidateQueries({ queryKey: ['caja'] })
            const favor = recibo.aplicaciones.filter((a) => a.saldo_a_favor).reduce((s, a) => s + Number(a.valor), 0)
            setAviso(`Abono de ${pesos(recibo.valor)} registrado a ${resumen.cliente?.nombre}${favor > 0 ? ` (${pesos(favor)} quedan como saldo a favor)` : ''}. Saldo: ${textoSaldo(resumen.saldo)}.`)
            cerrarAbono()
          }}
        />
      )}
    </div>
  )
}
