import { prefijoDeCategoria, vistaPreviaDescripcion } from '../../utilidades/descripcionCategoria'
import { useEffect, useRef, useState } from 'react'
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

  // S-108: solo al crear. La descripción NO se prellena: el servidor le antepone el prefijo de la categoría; aquí se escribe
  // solo el vehículo o el detalle y se muestra la vista previa. En edición el campo trae la descripción completa y no cambia.
  const crear = id === null
  const campoReferencia = useRef<HTMLInputElement>(null)
  const campoDescripcion = useRef<HTMLInputElement>(null)
  // El foco empieza en el primer campo (dentro de un portal `autoFocus` no lo toma).
  useEffect(() => {
    if (!crear) return
    const cuadro = requestAnimationFrame(() => campoReferencia.current?.focus())
    return () => cancelAnimationFrame(cuadro)
  }, [crear])
  const prefijo = prefijoDeCategoria(categoria)
  const vistaPrevia = vistaPreviaDescripcion(prefijo, f.descripcion)
  const descripcionIncompleta = crear && (f.categoria_id === '' || f.descripcion.trim() === '' || vistaPrevia.error)

  const bloqueCategoria = (
    <>
      <SelectorCategoria
        value={f.categoria_id}
        alElegir={crear ? () => campoDescripcion.current?.focus() : undefined}
        onChange={(categoria_id) => setF((v) => ({ ...v, categoria_id }))}
      />
      {admiteUniversal && (
        // S-59: elegir o crear el universal en línea, con la categoría de la referencia.
        <SelectorUniversal categoriaId={f.categoria_id} value={f.codigo_universal_id} onChange={(codigo_universal_id) => setF((v) => ({ ...v, codigo_universal_id }))} />
      )}
    </>
  )
  const bloqueDescripcion = crear ? (
    <>
      <label>Descripción (vehículo o detalle)
        <input
          ref={campoDescripcion}
          required
          maxLength={255}
          autoComplete="off"
          placeholder="Ej.: RENAULT 9"
          aria-describedby="descripcion-vista-previa"
          value={f.descripcion}
          onChange={(e) => setF({ ...f, descripcion: e.target.value })}
        />
      </label>
      <p id="descripcion-vista-previa" aria-live="polite" className={vistaPrevia.error ? 'ayuda error' : 'ayuda'}>{vistaPrevia.texto}</p>
    </>
  ) : (
    <label>Descripción<input required {...campo('descripcion')} /></label>
  )
  const bloqueCodigos = (
    <>
      <label>Referencia del proveedor
        <input ref={crear ? campoReferencia : undefined} required={f.codigo_fabricante.trim() === ''} maxLength={80} aria-describedby={f.codigo_fabricante.trim() ? 'referencia-ayuda' : undefined} onBlur={consultar} {...campo('codigo_referencia')} />
      </label>
      {f.codigo_fabricante.trim() !== '' && (
        <p id="referencia-ayuda" className="ayuda">Si el producto no trae otra referencia, déjela vacía y se usará el código de barras.</p>
      )}
      <label>Código de barras o QR del producto (si lo trae)
        <input maxLength={120} autoComplete="off" onBlur={consultar} {...campo('codigo_fabricante')} />
      </label>
      <AvisoCoincidencias codigos={consultados} proveedorId={f.proveedor_id || null} accion={id ? 'guardarla' : 'crearla'} />
    </>
  )
  const bloqueCalidad = (
    <label>Calidad
      <select {...campo('calidad')}>
        <option value="">—</option>
        <option value="fino">Fino</option>
        <option value="generico">Genérico</option>
      </select>
    </label>
  )
  const bloqueProveedor = (
    <label>Proveedor
      <SelectorProveedor required permitirCrear value={f.proveedor_id} onChange={(proveedor_id) => setF((v) => ({ ...v, proveedor_id }))} />
    </label>
  )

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
          <button type="submit" className="primario" disabled={guardar.isPending || descripcionIncompleta || errorPrecioVenta !== null || (!universalElegido && errorMinimo !== null)}>Guardar</button>
        </>
      )}
    >
      <DialogoSeccion>
        {/* S-108: al CREAR el orden es Referencia → Código de barras → Categoría → Descripción → Calidad → Proveedor; al editar, el de siempre. */}
        {crear
          ? <>{bloqueCodigos}{bloqueCategoria}{bloqueDescripcion}{bloqueCalidad}{bloqueProveedor}</>
          : <>{bloqueCodigos}{bloqueDescripcion}{bloqueCalidad}{bloqueProveedor}{bloqueCategoria}</>}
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

