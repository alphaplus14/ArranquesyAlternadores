import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import BotonRegresar from '../../componentes/BotonRegresar'
import { useQuery } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import { useAvisoTexto } from '../../componentes/Avisos'
import type { Unidad } from '../../api/tipos'
import ChipCalidad from '../../componentes/ChipCalidad'
import { useImprimirEtiquetas, useTamanosEtiqueta } from '../../hooks/useEtiquetas'
import { TituloOculto } from '../../componentes/TituloOculto'

/** RF-03: una etiqueta por unidad, en el tamaño que elige quien imprime y pega. */
export default function Etiquetas() {
  const [params, setParams] = useSearchParams()
  const ingresoId = params.get('ingreso') ?? ''
  const [seleccion, setSeleccion] = useState<Set<number>>(new Set())
  const [tamano, setTamano] = useState('pequeno')

  const tamanos = useTamanosEtiqueta()

  const unidades = useQuery({
    queryKey: ['ingreso', ingresoId, 'unidades'],
    queryFn: async () => (await api.get<Unidad[]>(`/ingresos/${ingresoId}/unidades`)).data,
    enabled: ingresoId !== '',
  })

  // RF-28: con ?pendientes=1 (tras corregir un ingreso) se preseleccionan solo las disponibles sin
  // etiqueta impresa; si no, todas, como siempre.
  const soloPendientes = params.get('pendientes') === '1'
  useEffect(() => {
    if (!unidades.data) return
    const elegibles = soloPendientes ? unidades.data.filter((u) => u.estado === 'disponible' && u.etiqueta_impresa === false) : unidades.data
    setSeleccion(new Set(elegibles.map((u) => u.id)))
  }, [unidades.data, soloPendientes])

  const imprimir = useImprimirEtiquetas()
  useAvisoTexto(unidades.isError ? mensajeError(unidades.error) : null)
  useAvisoTexto(imprimir.isError ? mensajeError(imprimir.error) : null)

  const alternar = (id: number) => {
    const s = new Set(seleccion)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    setSeleccion(s)
  }

  return (
    <div className="pila pagina-tabla-fija">
      <TituloOculto>Etiquetas</TituloOculto>
    <div className="panel tarjeta-tabla">
      <div className="fila-titulo">
        <div className="fila-titulo-inicio">
          {ingresoId !== '' && <BotonRegresar soloConHistorial alternativa={`/logistica/ingresos/${ingresoId}`} destino="la compra" />}
          <h2>Unidades del ingreso</h2>
        </div>
      </div>
      <form className="formulario en-linea" onSubmit={(e) => {
        e.preventDefault()
        setParams({ ingreso: String(new FormData(e.currentTarget).get('ingreso') ?? '') })
      }}>
        <label>Ingreso #<input name="ingreso" defaultValue={ingresoId} required /></label>
        <button className="primario">Cargar unidades</button>
      </form>

      {unidades.data && (
        <>
          <fieldset className="tamanos">
            <legend>Tamaño de etiqueta</legend>
            {tamanos.data?.map((t) => (
              <label key={t.clave}>
                <input type="radio" name="tamano" checked={tamano === t.clave} onChange={() => setTamano(t.clave)} /> {t.nombre} ({t.ancho}×{t.alto} mm)
              </label>
            ))}
          </fieldset>

          <div role="region" aria-label="Etiquetas por imprimir (desplazable)" tabIndex={0} className="tabla-viva llena">
          <table className="tabla-etiquetas">
            <thead><tr><th></th><th>Código</th><th>Referencia</th><th>Proveedor</th><th>Estado</th></tr></thead>
            <tbody>
              {unidades.data.map((u) => (
                <tr key={u.id}>
                  <td><input type="checkbox" checked={seleccion.has(u.id)} onChange={() => alternar(u.id)} /></td>
                  <td className="mono">{u.codigo_barras}</td>
                  <td>{u.referencia?.codigo_referencia} <small>{u.referencia?.descripcion}</small></td>
                  <td>{u.referencia?.proveedor?.nombre} <ChipCalidad calidad={u.referencia?.calidad} /></td>
                  <td>{u.estado}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <div className="acciones">
            <button className="primario" disabled={seleccion.size === 0 || imprimir.isPending} onClick={() => imprimir.mutate({ unidad_ids: [...seleccion], tamano })}>
              Generar PDF ({seleccion.size} etiquetas)
            </button>
            {imprimir.enlace && <a className="enlace" href={imprimir.enlace} target="_blank" rel="noreferrer">Abrir PDF</a>}
          </div>
        </>
      )}
    </div>
    </div>
  )
}
