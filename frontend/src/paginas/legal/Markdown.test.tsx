import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Markdown from './Markdown'
import { anclaDe, indiceDe } from './anclas'

const pintar = (texto: string) => render(<MemoryRouter><Markdown texto={texto} /></MemoryRouter>).container

describe('S-159: renderer de Markdown de los textos legales', () => {
  it('escapa el HTML del texto: se ve como texto y no crea elementos', () => {
    const c = pintar([
      '# Título <b>falso</b>',
      '',
      'Antes <script>alert(1)</script> y <img src=x onerror="alert(2)"> después.',
      '',
      '| Campo | Valor |',
      '| --- | --- |',
      '| <iframe src="https://x"></iframe> | **<em>negrita</em>** |',
      '',
      '- <a href="javascript:alert(3)">lista</a>',
    ].join('\n'))
    expect(c.querySelector('script, img, b, em, iframe, a')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Título <b>falso</b>')
    expect(c.textContent).toContain('<script>alert(1)</script>')
    expect(c.textContent).toContain('<img src=x onerror="alert(2)">')
    expect(c.querySelector('td strong')?.textContent).toBe('<em>negrita</em>')
    expect(c.innerHTML).toContain('&lt;script&gt;')
  })

  it('el renderer no usa dangerouslySetInnerHTML', () => {
    const fuente = readFileSync(resolve(process.cwd(), 'src/paginas/legal/Markdown.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(fuente).not.toMatch(/dangerouslySetInnerHTML|innerHTML/)
  })

  it('solo enlaza rutas internas y http(s), mailto: o tel:; otro esquema queda como texto', () => {
    const c = pintar('[malo](javascript:alert(1)) [datos](data:text/html,x) [otro](//evil.example) [cookies](/cookies) [SIC](https://www.sic.gov.co) [correo](mailto:datos@ejemplo.co)')
    const enlaces = [...c.querySelectorAll('a')]
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/cookies', 'https://www.sic.gov.co', 'mailto:datos@ejemplo.co'])
    expect(c.innerHTML).not.toMatch(/javascript:|data:text|evil\.example/)
    expect(c.textContent).toContain('malo')
    const externo = screen.getByRole('link', { name: 'SIC' })
    expect(externo.getAttribute('target')).toBe('_blank')
    expect(externo.getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.getByRole('link', { name: 'cookies' }).getAttribute('target')).toBeNull()
  })

  it('arma listas anidadas, ordenadas y los marcadores [PENDIENTE] también dentro de negrita', () => {
    const c = pintar([
      '- Los roles:',
      '  - **Administrador:** todo.',
      '  - **Mostrador:** ventas.',
      '- Otro punto.',
      '',
      '3. tres',
      '4. cuatro',
      '',
      '**[PENDIENTE: razón social]** (la 8va)',
    ].join('\n'))
    const lista = c.querySelector('ul')!
    expect(lista.children).toHaveLength(2)
    const sub = within(lista.children[0] as HTMLElement).getByRole('list')
    expect(sub.querySelectorAll('li')).toHaveLength(2)
    expect(sub.textContent).toContain('Administrador: todo.')
    expect(c.querySelector('ol')?.getAttribute('start')).toBe('3')
    expect(c.querySelector('strong mark.legal-pendiente')?.textContent).toBe('[PENDIENTE: razón social]')
    expect(c.querySelectorAll('p')).toHaveLength(1)
  })

  it('S-177: los títulos de sección llevan ancla y el índice se arma con los «## »', () => {
    const md = ['# Título', '', '## 1. Qué datos se guardan', '', 'texto', '', '### Sub título', '', '## 2. **Con quién** se comparte'].join('\n')
    expect(anclaDe('3. Qué datos se guardan')).toBe('que-datos-se-guardan')
    expect(indiceDe(md)).toEqual([{ ancla: 'que-datos-se-guardan', titulo: '1. Qué datos se guardan' }, { ancla: 'con-quien-se-comparte', titulo: '2. Con quién se comparte' }])
    const c = pintar(md)
    expect(c.querySelector('h2#que-datos-se-guardan')).not.toBeNull()
    expect(c.querySelector('h3#sub-titulo')).not.toBeNull()
    expect(c.querySelector('h1')?.id).toBe('')
  })
})
