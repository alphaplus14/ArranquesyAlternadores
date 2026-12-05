import { StrictMode, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AvisosProvider, useAviso } from './Avisos'
import { Alerta, type TonoAlerta } from './CentroAlertas'
import Dialogo from './Dialogo'

const boton = () => document.querySelector<HTMLButtonElement>('.centro-boton')!
const raiz = () => document.querySelector<HTMLElement>('.centro-alertas')!
const regionError = () => screen.getByRole('alert', { hidden: true })
const regionEstado = () => screen.getByRole('status', { hidden: true })
const avanzar = (ms: number) => act(async () => { vi.advanceTimersByTime(ms) })
const clic = (nombre: string) => fireEvent.click(screen.getByText(nombre))

interface Item { id: string; tono: TonoAlerta; texto: string }

function Lista({ inicial = [] }: { inicial?: Item[] }) {
  const [items, setItems] = useState(inicial)
  const aviso = useAviso()
  const agregar = (tono: TonoAlerta, texto: string) => setItems((a) => [...a, { id: `i${a.length}`, tono, texto }])
  return (
    <div>
      <button onClick={() => agregar('error', 'Fallo 0')}>fallo0</button>
      <button onClick={() => agregar('error', 'Fallo 1')}>fallo1</button>
      <button onClick={() => agregar('ok', 'Hecho')}>hecho</button>
      <button onClick={() => aviso.mostrar('ok', 'Mensaje del provider')}>mensaje</button>
      {items.map((i) => <Alerta key={i.id} tono={i.tono}>{i.texto}</Alerta>)}
    </div>
  )
}

/** Una sola <Alerta> que cambia de texto o de tono sin desmontarse (patrón `{aviso && <Alerta tono={aviso.tipo}>}`). */
function Cambiante() {
  const [aviso, setAviso] = useState<{ tipo: TonoAlerta; texto: string } | null>(null)
  return (
    <div>
      <button onClick={() => setAviso({ tipo: 'ok', texto: 'Guardado' })}>ok</button>
      <button onClick={() => setAviso({ tipo: 'ok', texto: 'Guardado otra vez' })}>ok2</button>
      <button onClick={() => setAviso({ tipo: 'error', texto: 'Guardado otra vez' })}>error</button>
      {aviso && <Alerta tono={aviso.tipo}>{aviso.texto}</Alerta>}
    </div>
  )
}

const envolver = (ui: React.ReactNode, sesion?: string) => <MemoryRouter><AvisosProvider sesion={sesion}>{ui}</AvisosProvider></MemoryRouter>

beforeEach(() => { sessionStorage.clear(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('centro de alertas: robustez', () => {
  it('dos errores con menos de 120 ms de diferencia se anuncian los dos', async () => {
    render(envolver(<Lista />))
    clic('fallo0')
    await avanzar(50)
    clic('fallo1')
    await avanzar(300)
    expect(regionError().textContent).toContain('Fallo 0')
    expect(regionError().textContent).toContain('Fallo 1')
    expect(raiz().classList.contains('abierto')).toBe(true)
  })

  it('una <Alerta> que cambia de texto sin desmontarse se anuncia de nuevo', async () => {
    render(envolver(<Cambiante />))
    clic('ok')
    await avanzar(300)
    expect(regionEstado().textContent).toContain('Guardado')
    clic('ok2')
    await avanzar(300)
    expect(regionEstado().textContent).toContain('Guardado otra vez')
  })

  it('una <Alerta> que pasa a error sin desmontarse abre el panel', async () => {
    render(envolver(<Cambiante />))
    clic('ok2')
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(false)
    clic('error')
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(true)
    expect(regionError().textContent).toContain('Guardado otra vez')
  })

  it('un solo anuncio por alerta: un render ajeno no la repite', async () => {
    render(envolver(<Lista />))
    clic('fallo0')
    await avanzar(300)
    const region = regionError()
    const antes = region.textContent
    clic('hecho')
    await avanzar(300)
    expect(regionError()).toBe(region)
    expect(regionError().textContent).toBe(antes)
  })

  it('las regiones vivas existen desde el principio, fuera del contenedor oculto', () => {
    render(envolver(<Lista />))
    expect(raiz().classList.contains('vacio')).toBe(true)
    expect(raiz().contains(regionError())).toBe(false)
    expect(raiz().contains(regionEstado())).toBe(false)
    expect(regionError().textContent).toBe('')
  })

  it('cambiar de usuario descarta el mensaje, las alertas y lo recordado de la sesión anterior', async () => {
    const { rerender } = render(envolver(<Lista />, '1'))
    clic('mensaje')
    clic('fallo0')
    await avanzar(300)
    fireEvent.click(boton())
    expect(sessionStorage.getItem('centro-alertas-abierto')).toBe('0')
    fireEvent.click(boton())
    expect(sessionStorage.getItem('centro-alertas-abierto')).toBe('1')
    rerender(envolver(<Lista />, '2'))
    await avanzar(300)
    expect(sessionStorage.getItem('centro-alertas-abierto')).toBeNull()
    expect(raiz().classList.contains('vacio')).toBe(true)
    expect(raiz().classList.contains('abierto')).toBe(false)
    expect(document.querySelectorAll('.alerta')).toHaveLength(0)
    expect(regionError().textContent).toBe('')
    expect(screen.queryByText('Mensaje del provider')).toBeNull()
  })

  it('StrictMode: una alerta cuenta una vez y no deja temporizadores', async () => {
    render(<StrictMode>{envolver(<Lista inicial={[{ id: 'a', tono: 'ok', texto: 'Hecho' }]} />)}</StrictMode>)
    await avanzar(500)
    expect(boton().getAttribute('aria-label')).toBe('Alertas, 1 activa')
    expect(document.querySelectorAll('.centro-lista > li')).toHaveLength(1)
    await avanzar(2000)
    expect(boton().getAttribute('aria-label')).toBe('Alertas, 1 activa')
    await avanzar(900)
    expect(raiz().classList.contains('vacio')).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('una espera NaN, infinita o enorme no cierra la alerta de inmediato', async () => {
    const cerrar = vi.fn()
    function Esperas() {
      return <>{[Number.NaN, Infinity, 1e12].map((e, i) => <Alerta key={i} tono="ok" espera={e} alCerrar={cerrar}>{`Espera ${i}`}</Alerta>)}</>
    }
    render(envolver(<Esperas />))
    fireEvent.click(boton())
    await avanzar(1000)
    expect(cerrar).not.toHaveBeenCalled()
  })

  it('una alerta de atención persistente nueva abre el panel una sola vez', async () => {
    function Atencion() {
      const [n, setN] = useState(0)
      return <div><button onClick={() => setN(n + 1)}>render</button><Alerta tono="atencion">Hay ventas abiertas</Alerta></div>
    }
    render(envolver(<Atencion />))
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(true)
    fireEvent.click(boton())
    expect(raiz().classList.contains('abierto')).toBe(false)
    clic('render')
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(false)
  })

  it('una alerta que ya salió no vuelve a abrir el panel al recargar la página', async () => {
    function Aviso({ texto }: { texto: string }) {
      return <Alerta tono="atencion">{texto}</Alerta>
    }
    const { unmount } = render(envolver(<Aviso texto="Hay ventas abiertas" />))
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(true)
    await avanzar(3400)
    expect(raiz().classList.contains('vacio')).toBe(true)
    unmount()
    const recarga = render(envolver(<Aviso texto="Hay ventas abiertas" />))
    await avanzar(300)
    expect(raiz().classList.contains('vacio')).toBe(true)
    expect(raiz().classList.contains('abierto')).toBe(false)
    recarga.unmount()
    render(envolver(<Aviso texto="Hay otra venta abierta" />))
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(true)
  })

  it('cargar el usuario al abrir no borra las alertas ya vistas; cambiar de usuario sí', async () => {
    sessionStorage.setItem('centro-alertas-vistas', JSON.stringify(['atencion|Atención. Hay ventas abiertas']))
    const { rerender } = render(envolver(<Alerta tono="atencion">Hay ventas abiertas</Alerta>))
    await avanzar(300)
    expect(raiz().classList.contains('vacio')).toBe(true)
    rerender(envolver(<Alerta tono="atencion">Hay ventas abiertas</Alerta>, '1'))
    await avanzar(300)
    expect(raiz().classList.contains('vacio')).toBe(true)
    expect(sessionStorage.getItem('centro-alertas-vistas')).not.toBeNull()
    rerender(envolver(<Alerta tono="atencion">Hay ventas abiertas</Alerta>, '2'))
    await avanzar(300)
    expect(sessionStorage.getItem('centro-alertas-vistas')).toBeNull()
    expect(raiz().classList.contains('abierto')).toBe(true)
  })

  it('con un diálogo abierto un error nuevo no abre el panel solo: muestra la vista previa', async () => {
    render(envolver(<><Dialogo titulo="Abono" onCerrar={() => {}}><p>cuerpo</p></Dialogo><Lista /></>))
    clic('fallo0')
    await avanzar(300)
    expect(raiz().classList.contains('abierto')).toBe(false)
    expect(document.querySelector('.centro-vista')?.textContent).toContain('Fallo 0')
    expect(regionError().textContent).toContain('Fallo 0')
  })

  it('Escape dentro del centro cierra el panel y no el diálogo que está debajo', () => {
    const cerrarDialogo = vi.fn()
    render(envolver(<><Dialogo titulo="Abono" onCerrar={cerrarDialogo}><p>cuerpo</p></Dialogo><Lista inicial={[{ id: 'a', tono: 'ok', texto: 'Hecho' }]} /></>))
    fireEvent.click(boton())
    expect(raiz().classList.contains('abierto')).toBe(true)
    boton().focus()
    fireEvent.keyDown(boton(), { key: 'Escape' })
    expect(raiz().classList.contains('abierto')).toBe(false)
    expect(cerrarDialogo).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(boton())
  })

  it('con un Dialogo, Tab pasa del último control al centro y vuelve al primero', () => {
    render(envolver(<><Dialogo titulo="Abono" onCerrar={() => {}}><button>uno</button><button>dos</button></Dialogo><Lista inicial={[{ id: 'a', tono: 'ok', texto: 'Hecho' }]} /></>))
    const dos = screen.getByText('dos')
    dos.focus()
    fireEvent.keyDown(dos, { key: 'Tab' })
    expect(document.activeElement).toBe(boton())
    fireEvent.keyDown(boton(), { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cerrar' }))
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(boton())
  })
})
