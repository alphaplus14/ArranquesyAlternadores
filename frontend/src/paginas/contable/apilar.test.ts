import { describe, expect, it } from 'vitest'
import { aplicarEtiquetas } from './apilar'

describe('S-189: etiquetas de las tarjetas del contable en celular', () => {
  it('copia el título de cada columna a su celda y marca la tabla', () => {
    const raiz = document.createElement('div')
    raiz.innerHTML = `<table><thead><tr><th>Fecha</th><th>Valor</th><th><span>Acciones</span></th></tr></thead>
      <tbody><tr><td>10/12</td><td>$ 5</td><td><button>Ver</button></td></tr><tr><td colspan="3">Sin datos</td></tr></tbody></table>`
    aplicarEtiquetas(raiz)
    const celdas = raiz.querySelectorAll('tbody tr:first-child td')
    expect(celdas[0].getAttribute('data-etiqueta')).toBe('Fecha')
    expect(celdas[1].getAttribute('data-etiqueta')).toBe('Valor')
    expect(celdas[2].hasAttribute('data-etiqueta')).toBe(false) // «Acciones» no es una etiqueta útil
    expect(raiz.querySelector('tbody tr:last-child td')?.hasAttribute('data-etiqueta')).toBe(false) // fila de una sola celda
    expect(raiz.querySelector('table')?.getAttribute('data-apilada')).toBe('1')
  })

  it('respeta una etiqueta que la celda ya traía', () => {
    const raiz = document.createElement('div')
    raiz.innerHTML = '<table><thead><tr><th>Doc</th></tr></thead><tbody><tr><td data-etiqueta="Documento">X</td></tr></tbody></table>'
    aplicarEtiquetas(raiz)
    expect(raiz.querySelector('td')?.getAttribute('data-etiqueta')).toBe('Documento')
  })
})
