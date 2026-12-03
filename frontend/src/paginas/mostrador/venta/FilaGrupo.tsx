import { Fragment, memo, useEffect, useRef, useState } from 'react'
import ChipCalidad from '../../../componentes/ChipCalidad'
import Icono from '../../../componentes/Icono'
import { formatoNumero, pesos } from '../../../componentes/numeros'
import { formatearHora } from '../../../utilidades/fechas'
import type { Venta as TVenta, VentaItem } from '../../../api/tipos'
import ConfirmarEnFila from './ConfirmarEnFila'
import { CeldaPrecio } from './FilaItem'
import { subtotalDe, type GrupoItems } from './agrupar'

/** Cuánto dura resaltada una fila cuya cantidad subió (S-153). */
export const MS_RESALTE = 1000

/**
 * S-153 (RF-06, RF-07, RF-11, RF-12): una fila de la venta ABIERTA por referencia + precio, con su Cantidad. Solo
 * presentación: cada unidad sigue siendo su venta_item (con su código de barras, usuario y método de captura);
 * al expandir se ve cada una y se puede quitar una por una. «−» quita la más reciente y «Quitar todas» las N, con
 * confirmación de dos pasos en la fila (`confirmando` es la clave pendiente de ESTE grupo: `clave#uno`,
 * `clave#todas` o `clave#u<id>`); cada unidad quitada es un reverso individual (S-152), todas o ninguna.
 */
export default memo(function FilaGrupo({ grupo, ventaId, editable, editandoPrecio, onEditar, onTerminar, onGuardado, confirmando, quitando, onPedir, onCancelar, onQuitar, resaltar, tick }: {
  grupo: GrupoItems
  ventaId: number
  editable: (i: VentaItem) => boolean
  editandoPrecio: number | null
  onEditar: (id: number) => void
  onTerminar: (id: number) => void
  onGuardado: (nueva: TVenta, item: VentaItem, precio: number) => void
  confirmando: string | null
  quitando: boolean
  onPedir: (clave: string) => void
  onCancelar: (clave: string) => void
  onQuitar: (ids: number[]) => void
  /** El último escaneo cayó en este grupo (`tick` cambia en cada escaneo nuevo). */
  resaltar: boolean
  tick: number
}) {
  const { items, ultimo, precio, clave } = grupo
  const n = items.length
  const ref = ultimo.unidad.referencia
  const codigo = ref?.codigo_referencia ?? ultimo.unidad.codigo_barras
  const nombre = [ref?.codigo_referencia, ref?.descripcion].filter(Boolean).join(' ') || ultimo.unidad.codigo_barras
  const [abierto, setAbierto] = useState(false)
  const [resaltada, setResaltada] = useState(false)
  const fila = useRef<HTMLTableRowElement>(null)
  const idDetalle = `grupo-${ventaId}-${clave.replace(/\W/g, '_')}`

  // La fila que acaba de subir de cantidad (o nació) se resalta ~1 s y se asoma en la tabla con scroll.
  useEffect(() => {
    if (!resaltar) return
    setResaltada(true)
    fila.current?.scrollIntoView?.({ block: 'nearest' })
    const t = setTimeout(() => setResaltada(false), MS_RESALTE)
    return () => clearTimeout(t)
  }, [resaltar, tick])

  const capturas = [...new Set(items.map((i) => i.metodo_captura))].join('/')
  const primera = formatearHora(items[0].created_at)
  const ultima = formatearHora(ultimo.created_at)
  const horas = primera === ultima ? primera : `${primera} – ${ultima}`
  const sub = subtotalDe(grupo)
  const pide = (sufijo: string) => onPedir(`${clave}#${sufijo}`)
  const cancela = (sufijo: string) => () => onCancelar(`${clave}#${sufijo}`)
  const sufijoActual = confirmando?.startsWith(`${clave}#`) ? confirmando.slice(clave.length + 1) : null
  const enGrupo = sufijoActual === 'uno' || sufijoActual === 'todas'

  return (
    <>
      <tr ref={fila} className={`fila-grupo${resaltada ? ' fila-resaltada' : ''}`}>
        <td data-etiqueta="Código">
          <button
            type="button"
            className={`chevron-fila${abierto ? ' abierto' : ''}`}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            aria-label={`${abierto ? 'Ocultar' : 'Ver'} las unidades de ${codigo}`}
            onClick={() => setAbierto((a) => !a)}
          ><Icono nombre="chevron" /></button>
          <span className="mono codigo-unidad codigo-gris">{ultimo.unidad.codigo_barras}</span>
          {n === 1 && ultimo.origen_codigo === 'referencia' && <> <span className="chip por-referencia" title="Se vendió con el código del proveedor; el sistema eligió esta unidad">por referencia</span></>}
        </td>
        <td data-etiqueta="Referencia">
          <span className="celda-referencia-venta">
            <span className="ref-linea1" title={nombre}><strong>{ref?.codigo_referencia}</strong> {ref?.descripcion}</span>
            <small className="fila-detalle-venta ref-linea2">{[ref?.proveedor?.nombre].filter(Boolean).join('')}<ChipCalidad calidad={ref?.calidad} />{' · '}{capturas}{' · '}{horas}</small>
          </span>
        </td>
        <td data-etiqueta="Cantidad" className="col-centro"><strong>{n}</strong></td>
        <td data-etiqueta="Precio unit. (IVA incl.)" className="col-numero">
          {precio === null ? '—' : formatoNumero(precio)}
          {ultimo.iva_porcentaje !== null && Number(ultimo.iva_porcentaje) !== 19 && <> <small>{Number(ultimo.iva_porcentaje) === 0 ? 'sin IVA' : `IVA ${Number(ultimo.iva_porcentaje)} %`}</small></>}
        </td>
        <td data-etiqueta="Subtotal" className="col-numero">{sub === null ? '—' : pesos(sub)}</td>
        <td className="celda-accion">
          <ConfirmarEnFila
            confirmando={enGrupo}
            pendiente={quitando}
            nombre={sufijoActual === 'todas' ? `¿Quitar las ${n} unidades de ${nombre}?` : n > 1 ? `¿Quitar 1 unidad de ${nombre}?` : `¿Quitar ${nombre}?`}
            pregunta={sufijoActual === 'todas'
              ? <>¿Quitar las {n} de <strong>{codigo}</strong>{ref?.descripcion ? <small> {ref.descripcion}</small> : null}?</>
              : <>¿Quitar {n > 1 ? '1 de ' : ''}<strong>{codigo}</strong>{ref?.descripcion ? <small> {ref.descripcion}</small> : null}?</>}
            onCancelar={cancela(sufijoActual ?? 'uno')}
            onConfirmar={() => onQuitar(sufijoActual === 'todas' ? items.map((i) => i.id) : [ultimo.id])}
            boton={(
              <span className="acciones-grupo">
                <button type="button" className="boton secundario boton-fila boton-fila-compacto boton-neutro" aria-label={n > 1 ? `Quitar una unidad · ${codigo}` : `Quitar · ${codigo}`} onClick={() => pide('uno')}>
                  <Icono nombre="menos" /><span>{n > 1 ? 'Quitar 1' : 'Quitar'}</span>
                </button>
                {n > 1 && (
                  <button type="button" className="icono-accion boton-neutro" aria-label="Quitar todas las unidades" title="Quitar todas las unidades" onClick={() => pide('todas')}>
                    <Icono nombre="papelera" />
                  </button>
                )}
              </span>
            )}
          />
        </td>
      </tr>
      {abierto && items.map((i) => (
        <Fragment key={i.id}>
          <tr id={items[0].id === i.id ? idDetalle : undefined} className="fila-unidad">
            <td data-etiqueta="Código">
              <span className="mono codigo-unidad">{i.unidad.codigo_barras}</span>
              {i.origen_codigo === 'referencia' && <> <span className="chip por-referencia" title="Se vendió con el código del proveedor; el sistema eligió esta unidad">por referencia</span></>}
            </td>
            <td data-etiqueta="Captura">
              <small className="fila-detalle-venta"><span className={`chip ${i.metodo_captura}`}>{i.metodo_captura}</span>{' · '}{i.usuario.name} · {formatearHora(i.created_at)}</small>
            </td>
            <td data-etiqueta="Cantidad" className="col-numero">1</td>
            <td data-etiqueta="Precio unit. (IVA incl.)" className="col-numero">
              {editable(i) && editandoPrecio === i.id ? (
                <CeldaPrecio ventaId={ventaId} item={i} onGuardado={(nueva, p) => onGuardado(nueva, i, p)} onTerminar={() => onTerminar(i.id)} />
              ) : editable(i) ? (
                <button type="button" className="enlace" title="Cambiar el precio de esta unidad" onClick={() => onEditar(i.id)}>
                  {i.precio_unitario === null ? '—' : formatoNumero(i.precio_unitario)}
                </button>
              ) : (i.precio_unitario === null ? '—' : formatoNumero(i.precio_unitario))}
            </td>
            <td data-etiqueta="Subtotal" className="col-numero">{i.precio_unitario === null ? '—' : pesos(i.precio_unitario)}</td>
            <td className="celda-accion">
              <ConfirmarEnFila
                confirmando={sufijoActual === `u${i.id}`}
                pendiente={quitando}
                nombre={`¿Quitar la unidad ${i.unidad.codigo_barras} de ${nombre}?`}
                pregunta={<>¿Quitar <strong>{i.unidad.codigo_barras}</strong>?</>}
                onCancelar={cancela(`u${i.id}`)}
                onConfirmar={() => onQuitar([i.id])}
                boton={(
                  <button type="button" className="boton secundario boton-fila boton-fila-compacto boton-neutro" aria-label={`Quitar la unidad ${i.unidad.codigo_barras}`} onClick={() => pide(`u${i.id}`)}>
                    <Icono nombre="menos" /><span>Quitar</span>
                  </button>
                )}
              />
            </td>
          </tr>
        </Fragment>
      ))}
    </>
  )
})
