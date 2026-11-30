import { useState } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { AvisosProvider, useAviso } from './Avisos'
import { Alerta, type TonoAlerta } from './CentroAlertas'

interface Item { id: string; tono: TonoAlerta; texto: string }

function Pantalla({ inicial }: { inicial: Item[] }) {
  const [items, setItems] = useState(inicial)
  const aviso = useAviso()
  return (
    <div>
      <button onClick={() => setItems((a) => [...a, { id: `n${a.length}`, tono: 'ok', texto: `Nueva ${a.length}` }])}>agregar</button>
      <button onClick={() => setItems((a) => [...a, { id: `e${a.length}`, tono: 'error', texto: 'No se pudo guardar' }])}>fallar</button>
      <button onClick={() => setItems((a) => [...a, { id: `d${a.length}`, tono: 'atencion', texto: 'Caja cerrada' }])}>duplicar</button>
      <button onClick={() => setItems([])}>vaciar</button>
      <button onClick={() => aviso.mostrar('ok', 'Guardado')}>avisar</button>
      {items.map((i) => <Alerta key={i.id} tono={i.tono}>{i.texto}</Alerta>)}
    </div>
  )
}

function montar(inicial: Item[] = []) {
  render(<MemoryRouter><AvisosProvider><Pantalla inicial={inicial} /></AvisosProvider></MemoryRouter>)
  return userEvent.setup()
}

const boton = () => document.querySelector<HTMLButtonElement>('.centro-boton')!
const raiz = () => document.querySelector<HTMLElement>('.centro-alertas')!
const textos = () => [...document.querySelectorAll('.centro-lista > li:not([hidden]) .alerta-cuerpo')].map((e) => e.textContent?.replace(/^\S+\. /, ''))

describe('centro de alertas', () => {
  beforeEach(() => { sessionStorage.clear() })

  it('sin alertas queda oculto y con alertas muestra el conteo en el nombre del botón', () => {
    const { unmount } = render(<MemoryRouter><AvisosProvider><Pantalla inicial={[]} /></AvisosProvider></MemoryRouter>)
    expect(raiz().classList.contains('vacio')).toBe(true)
    unmount()
    montar([{ id: 'a', tono: 'atencion', texto: 'Caja cerrada' }, { id: 'b', tono: 'info', texto: 'Filtro activo' }])
    expect(boton().getAttribute('aria-label')).toBe('Alertas, 2 activas')
  })

  it('abre y cierra con clic en el icono, con aria-expanded y panel como región con nombre', async () => {
    const u = montar([{ id: 'a', tono: 'atencion', texto: 'Caja cerrada' }])
    expect(boton().getAttribute('aria-expanded')).toBe('false')
    expect(raiz().classList.contains('abierto')).toBe(false)
    await u.click(boton())
    expect(boton().getAttribute('aria-expanded')).toBe('true')
    expect(raiz().classList.contains('abierto')).toBe(true)
    expect(boton().getAttribute('aria-controls')).toBe(screen.getByRole('region', { name: 'Alertas activas' }).id)
    expect(sessionStorage.getItem('centro-alertas-abierto')).toBe('1')
    await u.click(boton())
    expect(boton().getAttribute('aria-expanded')).toBe('false')
    expect(sessionStorage.getItem('centro-alertas-abierto')).toBe('0')
  })

  it('Escape cierra el panel y devuelve el foco al botón', async () => {
    const u = montar([{ id: 'a', tono: 'atencion', texto: 'Caja cerrada' }])
    await u.click(boton())
    await u.keyboard('{Escape}')
    expect(boton().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(boton())
  })

  it('una alerta nueva sube el contador y desmontarla la quita', async () => {
    const u = montar([{ id: 'a', tono: 'atencion', texto: 'Caja cerrada' }])
    await u.click(screen.getByText('agregar'))
    expect(boton().getAttribute('aria-label')).toBe('Alertas, 2 activas')
    await u.click(screen.getByText('vaciar'))
    expect(raiz().classList.contains('vacio')).toBe(true)
    expect(document.querySelectorAll('.alerta')).toHaveLength(0)
  })

  it('las repetidas (mismo tono y texto) cuentan y se ven una sola vez', async () => {
    const u = montar([{ id: 'a', tono: 'atencion', texto: 'Caja cerrada' }])
    await u.click(screen.getByText('duplicar'))
    expect(boton().getAttribute('aria-label')).toBe('Alertas, 1 activa')
    expect(textos()).toEqual(['Caja cerrada'])
  })

  it('ordena por gravedad: el error antes que la atención y el ok al final', async () => {
    const u = montar([{ id: 'o', tono: 'ok', texto: 'Listo A' }, { id: 'a', tono: 'atencion', texto: 'Ojo' }])
    await u.click(screen.getByText('fallar'))
    expect(textos()).toEqual(['No se pudo guardar', 'Ojo', 'Listo A'])
  })

  it('un error nuevo abre el panel y se anuncia una sola vez en la región de alerta', async () => {
    const u = montar()
    await u.click(screen.getByText('fallar'))
    await waitFor(() => expect(raiz().classList.contains('abierto')).toBe(true))
    const region = await screen.findByRole('alert')
    expect(region.textContent).toBe('Error. No se pudo guardar')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    // El error no persiste el estado abierto: fue automático.
    expect(sessionStorage.getItem('centro-alertas-abierto')).toBeNull()
  })

  it('una alerta que no es error solo avisa por el contador y la región de estado', async () => {
    const u = montar()
    await u.click(screen.getByText('agregar'))
    await waitFor(() => expect(within(raiz()).getByRole('status').textContent).toContain('Nueva 0'))
    expect(raiz().classList.contains('abierto')).toBe(false)
  })

  it('useAviso entrega al centro y se cierra con su botón', async () => {
    const u = montar()
    await u.click(screen.getByText('avisar'))
    expect(boton().getAttribute('aria-label')).toBe('Alertas, 1 activa')
    await u.click(boton())
    await u.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(raiz().classList.contains('vacio')).toBe(true)
    await act(async () => {})
  })

  it('recuerda abierto en la sesión', () => {
    sessionStorage.setItem('centro-alertas-abierto', '1')
    montar([{ id: 'a', tono: 'info', texto: 'Algo' }])
    expect(boton().getAttribute('aria-expanded')).toBe('true')
  })
})
