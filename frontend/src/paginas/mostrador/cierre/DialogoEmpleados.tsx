import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { api, erroresCampo, mensajeError } from '../../../api/cliente'
import { etiquetaCuenta, type EmpleadoOpcion } from '../../../api/tipos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import ControlSegmentado from '../../../componentes/ControlSegmentado'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import { useCuentasPago } from '../../../hooks/useCatalogos'
import BotonCancelar from '../../../componentes/BotonCancelar'

type TipoEmpleado = 'prestamo' | 'abono'
/** Cuenta de pago del abono: una cuenta activa o el descuento de nómina (no entra a la caja). */
type CuentaAbono = number | 'nomina' | ''

const textoEmpleado = (e: EmpleadoOpcion) =>
  `${e.nombre}${e.documento ? ` · ${e.documento}` : ''} · ${Number(e.saldo) > 0 ? `debe ${pesos(e.saldo)}` : 'sin deuda'}`

/**
 * RF-27, S-81 (ajusta S-56 y S-57): préstamo o abono de un empleado desde la caja de hoy (solo
 * mostrador). El empleado se elige en un select con su saldo; el abono es parcial o total ("Pagar
 * todo") y sale por una cuenta de pago o por descuento de nómina (forma `nomina`: sin cuenta, no mueve
 * la caja). Lo de "Quedaría en" es informativo: el servidor valida el saldo con el empleado bloqueado.
 */
export function DialogoEmpleados({ esperado = null, porRegistro = false, onCerrar, onGuardado }: {
  /** S-157: sin «efectivo esperado» en los textos. */
  porRegistro?: boolean
  /** S-143: efectivo esperado de hoy, ya con la base (null si la caja abierta no es la de hoy). */
  esperado?: string | null
  onCerrar: () => void
  onGuardado: (aviso: string, avisoNegativo: boolean) => void
}) {
  const [tipo, setTipo] = useState<TipoEmpleado>('prestamo')
  const [empleadoId, setEmpleadoId] = useState<number | ''>('')
  const [valor, setValor] = useState('')
  const [cuenta, setCuenta] = useState<CuentaAbono>('')
  const [nota, setNota] = useState('')
  const empleados = useQuery({
    queryKey: ['empleados', 'activos'],
    queryFn: async () => (await api.get<{ data: EmpleadoOpcion[] }>('/empleados')).data.data,
  })
  const cuentas = useCuentasPago()
  const activas = cuentas.data ?? []
  const todos = empleados.data ?? []
  const lista = tipo === 'abono' ? todos.filter((e) => Number(e.saldo) > 0) : todos
  // En abono, un empleado sin deuda deja de estar elegido (vuelve si se pasa a préstamo).
  const elegido = lista.find((e) => e.id === empleadoId)
  const saldo = elegido ? Number(elegido.saldo) : 0
  const cuentaElegida: CuentaAbono = cuenta === 'nomina' || (cuenta !== '' && activas.some((c) => c.id === cuenta))
    ? cuenta
    : (activas.find((c) => c.tipo === 'efectivo')?.id ?? '')
  const nomina = tipo === 'abono' && cuentaElegida === 'nomina'
  const n = leerNumero(valor)
  const valorValido = n !== null && !Number.isNaN(n) && n > 0 && Number.isInteger(n)
  const supera = tipo === 'abono' && !!elegido && valorValido && n > saldo
  const valorMalo = valor.trim() !== '' && !valorValido
  const quedaria = elegido && valorValido ? (tipo === 'prestamo' ? saldo + n : saldo - n) : null
  const listo = !!elegido && valorValido && !supera && (tipo === 'prestamo' || cuentaElegida !== '')

  // S-143 (ajusta S-98): el préstamo sale de Efectivo; si deja el esperado de hoy por debajo de 0, solo avisa.
  // Con el cuadre por registro (RF-25) no se sabe cuánto efectivo hay en el cajón: no se avisa.
  const usaBase = !porRegistro && tipo === 'prestamo' && esperado !== null && valorValido && Number(esperado) - (n ?? 0) < 0

  const guardar = useMutation({
    mutationFn: async () => (await api.post<{ aviso_base?: boolean }>(`/empleados/${empleadoId}/${tipo === 'prestamo' ? 'prestamos' : 'abonos'}`, {
      valor: n,
      nota: nota.trim() || null,
      ...(tipo === 'abono' ? (nomina ? { forma: 'nomina' } : { forma: 'caja', cuenta_pago_id: cuentaElegida }) : {}),
    })).data,
    onSuccess: (r) => {
      const nombre = elegido?.nombre ?? ''
      const monto = pesos(n ?? 0)
      const resto = quedaria ?? 0
      onGuardado(
        tipo === 'prestamo' ? `Préstamo de ${monto} registrado a ${nombre}. Debe ${pesos(resto)}.`
          : nomina ? `Descuento de nómina de ${monto} registrado a ${nombre}.`
            : `Abono de ${monto} registrado a ${nombre}. ${resto > 0 ? `Debe ${pesos(resto)}.` : 'Deuda cancelada.'}`,
        r.aviso_base === true,
      )
    },
  })
  const errores = guardar.isError ? erroresCampo(guardar.error) : {}
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null
  const vacio = empleados.isSuccess && (todos.length === 0
    ? 'No hay empleados activos. El administrador debe crearlos.'
    : lista.length === 0 ? 'Ningún empleado tiene saldo pendiente.' : null)

  return (
    <Dialogo
      titulo="Cuenta de empleados"
      descripcion={tipo === 'prestamo' ? 'El préstamo sale del efectivo de la caja.' : undefined}
      variante="ancha"
      modificado={empleadoId !== '' || valor.trim() !== '' || nota.trim() !== ''}
      onCerrar={onCerrar}
      pendiente={guardar.isPending}
      onEnviar={() => { if (listo && !guardar.isPending) guardar.mutate() }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo || guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : tipo === 'prestamo' ? 'Registrar préstamo' : 'Registrar abono'}
          </button>
        </>
      )}
    >
      <DialogoSeccion>
        <ControlSegmentado<TipoEmpleado>
          id="empleado-tipo"
          etiqueta="Tipo"
          valor={tipo}
          onCambio={(t) => { setTipo(t); guardar.reset() }}
          opciones={[{ valor: 'prestamo', texto: 'Préstamo' }, { valor: 'abono', texto: 'Abono' }]}
        />
        <label>
          <span className="etiqueta-campo">Empleado<span className="obligatorio" aria-hidden="true">*</span></span>
          <select
            className="empleado-select"
            autoFocus
            required
            value={elegido ? elegido.id : ''}
            disabled={!!vacio}
            aria-describedby="empleado-saldo"
            onChange={(e) => { setEmpleadoId(e.target.value === '' ? '' : Number(e.target.value)); guardar.reset() }}
          >
            <option value="" disabled>{empleados.isLoading ? 'Cargando…' : 'Seleccione un empleado'}</option>
            {lista.map((e) => <option key={e.id} value={e.id}>{textoEmpleado(e)}</option>)}
          </select>
          <small id="empleado-saldo" className="ayuda empleado-saldo" role="status">
            {vacio ?? (elegido ? `Debe ${pesos(saldo)}${quedaria !== null && !supera ? ` · Quedaría en ${pesos(quedaria)}` : ''}` : '')}
          </small>
        </label>
        <div className="campos-dos">
          <label>
            <span className="etiqueta-campo">Valor<span className="obligatorio" aria-hidden="true">*</span></span>
            <span className="empleado-valor">
              <CampoMoneda
                entero
                required
                placeholder="Ej: 50.000"
                value={valor}
                aria-invalid={valorMalo || supera || !!errores.valor}
                aria-describedby="empleado-valor-ayuda"
                onChange={(e) => { setValor(e.target.value); guardar.reset() }}
              />
              {tipo === 'abono' && (
                <button
                  type="button"
                  className="secundario empleado-pagar-todo"
                  disabled={!elegido}
                  onClick={() => { setValor(formatoNumero(saldo)); guardar.reset() }}
                >Pagar todo</button>
              )}
            </span>
            <small id="empleado-valor-ayuda" className={valorMalo || supera || errores.valor ? 'ayuda error' : 'ayuda'}>
              {errores.valor
                ?? (valorMalo ? 'Debe ser mayor que 0.'
                  : supera ? `No puede superar lo que debe (${pesos(saldo)})`
                    : tipo === 'abono' && elegido && valorValido
                      ? (n < saldo ? `Abono parcial: el empleado seguirá debiendo ${pesos(saldo - n)}.` : 'Cancela la deuda.')
                      : '')}
            </small>
          </label>
          {tipo === 'abono' && (
            <label>
              <span className="etiqueta-campo">Cuenta de pago<span className="obligatorio" aria-hidden="true">*</span></span>
              <select
                className="empleado-select"
                value={cuentaElegida}
                aria-invalid={!!errores.cuenta_pago_id}
                aria-describedby={nomina ? 'empleado-nomina-nota' : undefined}
                onChange={(e) => { setCuenta(e.target.value === 'nomina' ? 'nomina' : e.target.value === '' ? '' : Number(e.target.value)); guardar.reset() }}
              >
                {cuentaElegida === '' && <option value="">{cuentas.isLoading ? 'Cargando…' : 'Seleccione…'}</option>}
                {activas.map((c) => <option key={c.id} value={c.id}>{etiquetaCuenta(c)}</option>)}
                <option disabled value="separador">──────────</option>
                <option value="nomina">Descuento de nómina (no entra a la caja)</option>
              </select>
              {errores.cuenta_pago_id
                ? <small className="ayuda error">{errores.cuenta_pago_id}</small>
                : nomina && <small id="empleado-nomina-nota" className="ayuda">Baja la deuda del empleado; no suma a la caja.</small>}
            </label>
          )}
        </div>
        <label>
          <span className="etiqueta-campo">Observación (opcional)</span>
          <input maxLength={255} autoComplete="off" value={nota} aria-invalid={!!errores.nota} onChange={(e) => setNota(e.target.value)} />
          {errores.nota && <small className="ayuda error">{errores.nota}</small>}
        </label>
        {usaBase && <div className="aviso atencion" role="status">Este movimiento deja el efectivo esperado por debajo de $ 0: revise el valor.</div>}
        {(general || errores.forma) && <AvisoPagina tono="error">{general ?? errores.forma}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
