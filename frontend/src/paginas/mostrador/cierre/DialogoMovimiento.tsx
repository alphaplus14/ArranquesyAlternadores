import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { api, erroresCampo, mensajeError } from '../../../api/cliente'
import { etiquetaCuenta, GRUPOS_EGRESO, NOMBRE_GRUPO_CAJA, soloEfectivo, type GrupoCaja } from '../../../api/tipos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import ControlSegmentado from '../../../componentes/ControlSegmentado'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { leerNumero } from '../../../componentes/numeros'
import { useCategoriasCaja, useCuentasPago } from '../../../hooks/useCatalogos'
import { formatearFecha } from '../../../utilidades/fechas'
import BotonCancelar from '../../../componentes/BotonCancelar'

/**
 * RF-26: agregar un egreso (S-158): Gasto, Gasto fijo (concepto opcional) y Cuota bancaria; categoría, concepto, valor,
 * cuenta (siempre efectivo, S-52) y referencia. Los ingresos se registran desde «Registrar ingreso».
 */
export function DialogoMovimiento({ fecha, esperado, porRegistro = false, onCerrar, onGuardado }: {
  /** S-157: sin «efectivo esperado» en los textos. */
  porRegistro?: boolean
  fecha: string
  /** S-143: efectivo esperado del día (ya incluye la base), para avisar si el gasto lo deja por debajo de 0. */
  esperado: string | null
  onCerrar: () => void
  onGuardado: (avisoNegativo: boolean) => void
}) {
  const [grupo, setGrupo] = useState<GrupoCaja>('vario')
  const [categoria, setCategoria] = useState<number | ''>('')
  const [concepto, setConcepto] = useState('')
  const [valor, setValor] = useState('')
  const [cuenta, setCuenta] = useState<number | ''>('')
  const [referencia, setReferencia] = useState('')
  const categorias = useCategoriasCaja()
  const cuentas = useCuentasPago()

  const delGrupo = useMemo(() => (categorias.data ?? []).filter((c) => c.grupo === grupo), [categorias.data, grupo])
  const cuentasPermitidas = useMemo(() => (cuentas.data ?? []).filter((c) => !soloEfectivo(grupo) || c.tipo === 'efectivo'), [cuentas.data, grupo])
  const cuentaElegida = cuenta !== '' && cuentasPermitidas.some((c) => c.id === cuenta) ? cuenta : (cuentasPermitidas.find((c) => c.tipo === 'efectivo')?.id ?? '')
  const n = leerNumero(valor)
  const valorMalo = valor.trim() !== '' && (n === null || Number.isNaN(n) || n <= 0)
  const listo = categoria !== '' && (grupo === 'fijo' ? concepto.trim() === '' || concepto.trim().length >= 2 : concepto.trim().length >= 2) && n !== null && !Number.isNaN(n) && n > 0 && cuentaElegida !== ''
  // S-143 (ajusta S-98): un egreso en efectivo que deje el esperado por debajo de 0 solo avisa; no bloquea. Con el cuadre por
  // registro (RF-25) el sistema no sabe cuánto efectivo hay en el cajón: no se calcula ni se avisa nada.
  const enEfectivo = (cuentas.data ?? []).find((c) => c.id === cuentaElegida)?.tipo === 'efectivo'
  const esSalida = grupo === 'vario' || grupo === 'fijo' || grupo === 'financiero'
  const usaBase = !porRegistro && esperado !== null && enEfectivo && esSalida && n !== null && !Number.isNaN(n) && n > 0 && Number(esperado) - n < 0

  const guardar = useMutation({
    mutationFn: async () => (await api.post<{ aviso_base?: boolean }>('/caja/movimientos', {
      fecha, categoria_caja_id: categoria, concepto: concepto.trim() || undefined, valor: n, cuenta_pago_id: cuentaElegida, referencia: referencia.trim() || null,
    })).data,
    onSuccess: (r) => onGuardado(r.aviso_base === true),
  })
  const errores = guardar.isError ? erroresCampo(guardar.error) : {}
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null

  return (
    <Dialogo
      titulo="Registrar gasto"
      descripcion={`Caja del ${formatearFecha(fecha)}. Un movimiento no se edita ni se borra: si hay un error, se anula con un motivo.`}
      variante="ancha"
      onCerrar={onCerrar}
      pendiente={guardar.isPending}
      onEnviar={() => { if (listo && !guardar.isPending) guardar.mutate() }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="peligro" disabled={!listo || guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Registrar gasto'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <ControlSegmentado
          id="movimiento-grupo"
          etiqueta="Tipo"
          opciones={GRUPOS_EGRESO.map((g) => ({ valor: g, texto: NOMBRE_GRUPO_CAJA[g] }))}
          valor={grupo}
          onCambio={(g) => { setGrupo(g); setCategoria(''); guardar.reset() }}
        />
        <label>
          <span className="etiqueta-campo">Categoría<span className="obligatorio" aria-hidden="true">*</span></span>
          <select value={categoria} aria-invalid={!!errores.categoria_caja_id} onChange={(e) => setCategoria(e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">{categorias.isLoading ? 'Cargando…' : 'Elija la categoría…'}</option>
            {delGrupo.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          {errores.categoria_caja_id && <small className="ayuda error">{errores.categoria_caja_id}</small>}
        </label>
        <label>
          <span className="etiqueta-campo">Concepto{grupo !== 'fijo' && <span className="obligatorio" aria-hidden="true">*</span>}{grupo === 'fijo' && ' (opcional)'}</span>
          <input maxLength={150} autoFocus value={concepto} aria-invalid={!!errores.concepto} onChange={(e) => setConcepto(e.target.value)} />
          {errores.concepto && <small className="ayuda error">{errores.concepto}</small>}
        </label>
        <div className="campos-dos">
          <label>
            <span className="etiqueta-campo">Valor<span className="obligatorio" aria-hidden="true">*</span></span>
            <CampoMoneda entero autoComplete="off" placeholder="Ej: 50.000" value={valor} aria-invalid={valorMalo || !!errores.valor} onChange={(e) => setValor(e.target.value)} />
            <small className={valorMalo || errores.valor ? 'ayuda error' : 'ayuda'}>{errores.valor ?? (valorMalo ? 'Debe ser mayor que 0.' : 'Mayor que 0.')}</small>
          </label>
          <label>
            <span className="etiqueta-campo">Cuenta<span className="obligatorio" aria-hidden="true">*</span></span>
            <select value={cuentaElegida} disabled={soloEfectivo(grupo) && cuentasPermitidas.length <= 1} onChange={(e) => setCuenta(e.target.value === '' ? '' : Number(e.target.value))}>
              {cuentaElegida === '' && <option value="">Elija la cuenta…</option>}
              {cuentasPermitidas.map((c) => <option key={c.id} value={c.id}>{etiquetaCuenta(c)}</option>)}
            </select>
            <small className={errores.cuenta_pago_id ? 'ayuda error' : 'ayuda'}>{errores.cuenta_pago_id ?? (soloEfectivo(grupo) ? 'Este tipo solo se registra en efectivo.' : 'Cualquier cuenta activa.')}</small>
          </label>
        </div>
        <label>
          <span className="etiqueta-campo">Referencia (opcional)</span>
          <input maxLength={60} placeholder="Ej: FVE-1234" value={referencia} onChange={(e) => setReferencia(e.target.value)} />
        </label>
        {usaBase && <div className="aviso atencion" role="status">Este movimiento deja el efectivo esperado por debajo de $ 0: revise el valor.</div>}
        {general && <AvisoPagina tono="error">{general}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
