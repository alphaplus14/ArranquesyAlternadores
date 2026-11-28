import { descripcionAlElegirCategoria } from '../../utilidades/descripcionCategoria'
import { useState } from 'react'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import { useMutation } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import { type Referencia } from '../../api/tipos'
import type { Formulario } from './formulario'
import { errorStockMinimo } from '../../utilidades/stockMinimo'
import SelectorProveedor from '../../componentes/SelectorProveedor'
import SelectorCategoria from '../../componentes/SelectorCategoria'
import SelectorUniversal from '../../componentes/SelectorUniversal'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import CampoMoneda from '../../componentes/CampoMoneda'
import { leerNumero } from '../../componentes/numeros'
import AvisoCoincidencias from '../../componentes/AvisoCoincidencias'
import { useCategorias } from '../../hooks/useCatalogos'
import BotonCancelar from '../../componentes/BotonCancelar'
import '../consulta/costos.css'

export function FormularioReferencia({ id, inicial, onListo, onCerrar }: { id: number | null; inicial: Formulario; onListo: (guardada: Referencia | undefined) => void; onCerrar: () => void }) {
  const [f, setF] = useState(inicial)
  /** S-25: códigos consultados al salir del campo (aviso si existen con otro proveedor). */
  const [consultados, setConsultados] = useState<string[]>([])
  const consultar = () => setConsultados([f.codigo_referencia, f.codigo_fabricante])
  const categorias = useCategorias()
  const categoria = categorias.data?.find((c) => String(c.id) === f.categoria_id)
  const admiteUniversal = categoria?.admite_codigo_universal ?? false

  const guardar = useMutation({
    mutationFn: async () => {
      const conUniversal = admiteUniversal && f.codigo_universal_id !== ''
      const datos = {
        ...f,
        precio_venta: leerNumero(f.precio_venta), // S-67: sin el formato
        codigo_fabricante: f.codigo_fabricante.trim() || null,
        calidad: f.calidad || null,
        codigo_universal_id: conUniversal ? Number(f.codigo_universal_id) : null,
        // RF-22: con universal, el mínimo es del universal; la referencia no lleva uno propio.
        stock_minimo: conUniversal || f.stock_minimo.trim() === '' ? null : Number(f.stock_minimo),
      }
      const r = id ? await api.put<Referencia | { data: Referencia }>(`/referencias/${id}`, datos) : await api.post<Referencia | { data: Referencia }>('/referencias', datos)
      return 'data' in r.data ? r.data.data : r.data
    },
    onSuccess: (guardada) => onListo(guardada),
  })

  const errorPrecioVenta = f.precio_venta === '' ? null : (leerNumero(f.precio_venta) ?? 0) > 0 ? null : 'El precio de venta debe ser mayor que 0.'
  const universalElegido = admiteUniversal && f.codigo_universal_id !== ''
  const errorMinimo = errorStockMinimo(f.stock_minimo)
  const campo = (k: keyof Formulario) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })

  return (
    // Marco compartido: X de cerrar, Escape, foco atrapado y bloqueo del scroll.
    <Dialogo
      titulo={id ? 'Editar referencia' : 'Nueva referencia'}
      pendiente={guardar.isPending}
      onCerrar={onCerrar}
      onEnviar={() => guardar.mutate()}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={guardar.isPending || errorPrecioVenta !== null || (!universalElegido && errorMinimo !== null)}>Guardar</button>
        </>
      )}
    >
      <DialogoSeccion>
        <label>Referencia del proveedor
          <input required={f.codigo_fabricante.trim() === ''} maxLength={80} aria-describedby={f.codigo_fabricante.trim() ? 'referencia-ayuda' : undefined} onBlur={consultar} {...campo('codigo_referencia')} />
        </label>
        {f.codigo_fabricante.trim() !== '' && (
          <p id="referencia-ayuda" className="ayuda">Si el producto no trae otra referencia, déjela vacía y se usará el código de barras.</p>
        )}
        <label>Código de barras o QR del producto (si lo trae)
          <input maxLength={120} autoComplete="off" onBlur={consultar} {...campo('codigo_fabricante')} />
        </label>
        <AvisoCoincidencias codigos={consultados} proveedorId={f.proveedor_id || null} accion={id ? 'guardarla' : 'crearla'} />
        <label>Descripción<input required {...campo('descripcion')} /></label>
        <label>Calidad
          <select {...campo('calidad')}>
            <option value="">—</option>
            <option value="fino">Fino</option>
            <option value="generico">Genérico</option>
          </select>
        </label>
        <label>Proveedor
          <SelectorProveedor required permitirCrear value={f.proveedor_id} onChange={(proveedor_id) => setF((v) => ({ ...v, proveedor_id }))} />
        </label>
        <SelectorCategoria value={f.categoria_id} onChange={(categoria_id) => setF((v) => {
          // S-106: solo al crear; al editar no se toca la descripción.
          const nombre = (x: string) => categorias.data?.find((c) => String(c.id) === x)?.nombre
          return { ...v, categoria_id, descripcion: id === null ? descripcionAlElegirCategoria(v.descripcion, nombre(v.categoria_id), nombre(categoria_id)) : v.descripcion }
        })} />
        {admiteUniversal && (
          // S-59: elegir o crear el universal en línea, con la categoría de la referencia.
          <SelectorUniversal categoriaId={f.categoria_id} value={f.codigo_universal_id} onChange={(codigo_universal_id) => setF((v) => ({ ...v, codigo_universal_id }))} />
        )}
        <label>Precio de venta
          <CampoMoneda required aria-invalid={errorPrecioVenta !== null} aria-describedby="precio-venta-ayuda" {...campo('precio_venta')} />
        </label>
        <p id="precio-venta-ayuda" className={errorPrecioVenta ? 'ayuda error' : 'ayuda'}>
          {errorPrecioVenta ?? 'Con IVA incluido. Mayor que 0: una referencia sin precio no se puede vender.'}
        </p>
        {universalElegido ? (
          <p className="ayuda">Stock mínimo: se define en el código universal y se evalúa sobre la suma de sus referencias.</p>
        ) : (
          <>
            <label>Stock mínimo (opcional)
              <input type="number" min="0" max="9999" step="1" inputMode="numeric" aria-invalid={errorMinimo !== null} aria-describedby="stock-minimo-ayuda" {...campo('stock_minimo')} />
            </label>
            <p id="stock-minimo-ayuda" className={errorMinimo ? 'ayuda error' : 'ayuda'}>
              {errorMinimo ?? 'Vacío = usa el general; 0 = este producto no maneja stock mínimo.'}
            </p>
          </>
        )}
        {guardar.isError && <AvisoPagina tono="error">{mensajeError(guardar.error)}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}

