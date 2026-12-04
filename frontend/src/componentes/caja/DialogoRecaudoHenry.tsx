import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import type { ListaCartera, Recibo, ResumenCartera } from '../../api/tipos'
import { useDebounce } from '../../hooks/useDebounce'
import BotonCancelar from '../BotonCancelar'
import DialogoRegistrarAbono from '../cartera/DialogoRegistrarAbono'
import Dialogo, { DialogoSeccion } from '../Dialogo'
import Icono from '../Icono'
import { pesos } from '../numeros'

/** Letras mínimas para buscar (S-72: igual que el buscador de clientes). */
const MINIMO = 2

interface ClienteConSaldo { id: number; nombre: string; documento: string | null; saldo: string }

/**
 * S-105 (RF-15; S-77, S-104): «Recaudo de cartera Henry», el abono REAL de un cliente con cartera en el
 * sistema, hecho desde la Caja. Paso 1: elegir el cliente (activo y con saldo). Paso 2 (y 3): se abre el
 * mismo diálogo «Registrar abono» del módulo Cartera encima (S-140: un recibo repartido en las facturas con
 * saldo, con el excedente como saldo a favor) con sus validaciones. «Atrás» vuelve aquí
 * con el cliente y la búsqueda intactos. Aquí no hay lógica de abonos: el servidor valida todo.
 */
export default function DialogoRecaudoHenry({ onCerrar, onGuardado }: {
  onCerrar: () => void
  onGuardado: (recibo: Recibo, resumen: ResumenCartera) => void
}) {
  const base = useId()
  const [texto, setTexto] = useState('')
  const [elegido, setElegido] = useState<ClienteConSaldo | null>(null)
  const [abonando, setAbonando] = useState(false)
  const [activa, setActiva] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  // El foco va al buscador al abrir (después de montar: dentro de un portal, `autoFocus` no lo toma).
  useEffect(() => { entrada.current?.focus() }, [])
  const termino = useDebounce(texto.trim(), 300)
  const puedeBuscar = texto.trim().length >= MINIMO

  const busqueda = useQuery({
    queryKey: ['cartera', 'selector-caja', termino],
    enabled: termino.length >= MINIMO,
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<ListaCartera>('/cartera', { params: { busqueda: termino, solo_con_saldo: 1, por_pagina: 20 } })).data,
  })
  // Solo clientes activos con saldo a favor del negocio (> 0): sin saldo no hay a qué abonar.
  const clientes: ClienteConSaldo[] = (busqueda.data?.data ?? []).flatMap((f) => (
    f.cliente && f.cliente.activo && Number(f.saldo) > 0
      ? [{ id: f.cliente.id, nombre: f.cliente.nombre, documento: f.cliente.documento, saldo: f.saldo }]
      : []
  ))
  const buscando = puedeBuscar && (busqueda.isFetching || termino !== texto.trim())
  const indice = Math.min(activa, Math.max(clientes.length - 1, 0))
  const listaId = `${base}-lista`

  const elegir = (c: ClienteConSaldo) => {
    setElegido(c)
    setAbonando(true)
  }

  const alPulsar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiva(Math.min(indice + 1, clientes.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiva(Math.max(indice - 1, 0))
    } else if (e.key === 'Enter' && clientes[indice] && !buscando) {
      e.preventDefault() // elige la opción marcada; no envía el formulario del diálogo
      elegir(clientes[indice])
    }
  }

  return (
    <>
      {/* S-141: un solo diálogo a la vez; «Atrás» vuelve aquí con el cliente conservado (el estado vive en este componente). */}
      {!abonando && <Dialogo
        titulo="Recaudo de cartera Henry"
        descripcion="Abono de un cliente con cartera en el sistema: baja su saldo y entra a la caja de hoy."
        variante="ancha"
        modificado={elegido !== null || texto.trim() !== ''}
        onCerrar={onCerrar}
        onEnviar={() => { if (elegido) setAbonando(true) }}
        pie={(
          <>
            <BotonCancelar />
            <button type="submit" className="primario" disabled={!elegido}>Continuar</button>
          </>
        )}
      >
        <DialogoSeccion>
          <label className="henry-buscar">
            <span className="etiqueta-campo">Cliente<span className="obligatorio" aria-hidden="true">*</span></span>
            <span className="busca">
              <Icono nombre="buscar" />
              <input
                ref={entrada}
                role="combobox"
                aria-expanded={clientes.length > 0}
                aria-controls={listaId}
                aria-autocomplete="list"
                aria-activedescendant={clientes.length > 0 ? `${listaId}-${indice}` : undefined}
                aria-describedby={`${base}-ayuda`}
                autoComplete="off"
                maxLength={60}
                placeholder="Nombre o documento"
                value={texto}
                onChange={(e) => { setTexto(e.target.value); setActiva(0); setElegido(null) }}
                onKeyDown={alPulsar}
              />
            </span>
          </label>
          <small id={`${base}-ayuda`} className={busqueda.isError ? 'ayuda error' : 'ayuda'} role="status">
            {!puedeBuscar ? `Escriba al menos ${MINIMO} letras del nombre o del documento.`
              : busqueda.isError ? mensajeError(busqueda.error)
                : buscando ? 'Buscando…'
                  : clientes.length === 0 ? 'Ningún cliente con saldo coincide'
                    : `${clientes.length} ${clientes.length === 1 ? 'cliente con saldo' : 'clientes con saldo'}. Elija uno.`}
          </small>
          {puedeBuscar && clientes.length > 0 && (
            <ul className="henry-lista" role="listbox" id={listaId} aria-label="Clientes con saldo">
              {clientes.map((c, i) => (
                <li
                  key={c.id}
                  id={`${listaId}-${i}`}
                  role="option"
                  aria-selected={elegido?.id === c.id}
                  className={`henry-opcion${i === indice ? ' activa' : ''}${elegido?.id === c.id ? ' elegida' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => { if (i !== indice) setActiva(i) }}
                  onClick={() => elegir(c)}
                >
                  <span className="henry-opcion-linea">
                    <strong>{elegido?.id === c.id && <span aria-hidden>✓ </span>}{c.nombre}</strong>
                    <strong className="henry-opcion-saldo">debe {pesos(c.saldo)}</strong>
                  </span>
                  <small>{c.documento ?? 'Sin documento'}</small>
                </li>
              ))}
            </ul>
          )}
          {elegido && (
            <p className="henry-elegido" role="status">
              Cliente elegido: <strong>{elegido.nombre}</strong> · debe <strong>{pesos(elegido.saldo)}</strong>
            </p>
          )}
        </DialogoSeccion>
      </Dialogo>}

      {abonando && elegido && (
        <DialogoRegistrarAbono
          cliente={{ id: elegido.id, nombre: elegido.nombre }}
          saldo={elegido.saldo}
          onAtras={() => setAbonando(false)}
          onCerrar={onCerrar}
          onGuardado={onGuardado}
        />
      )}
    </>
  )
}
