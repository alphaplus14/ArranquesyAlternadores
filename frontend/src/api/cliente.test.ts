import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import { erroresCampo, mensajeError } from './cliente'
import { leerErrorBlob } from './etiquetas'

function errorHttp(estado: number, datos: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() }
  const respuesta = { status: estado, statusText: '', headers: {}, config, data: datos } as AxiosResponse
  return new AxiosError(`Request failed with status code ${estado}`, AxiosError.ERR_BAD_REQUEST, config, {}, respuesta)
}

describe('mensajeError', () => {
  it('prefiere el primer error de validación (422) al mensaje general', () => {
    const e = errorHttp(422, { message: 'The given data was invalid.', errors: { motivo: ['El motivo es obligatorio.'] } })
    expect(mensajeError(e)).toBe('El motivo es obligatorio.')
  })
  it('muestra el mensaje de una regla de negocio', () => {
    expect(mensajeError(errorHttp(422, { message: 'La unidad ya fue vendida.' }))).toBe('La unidad ya fue vendida.')
  })
  it('un 500 nunca muestra su texto técnico', () => {
    expect(mensajeError(errorHttp(500, { message: 'SQLSTATE[HY000]: algo' }))).toBe('Error del servidor. Avise al administrador del sistema.')
  })
  it('traduce los mensajes técnicos por estado', () => {
    expect(mensajeError(errorHttp(401, { message: 'Unauthenticated.' }))).toBe('Su sesión venció; entre de nuevo.')
    expect(mensajeError(errorHttp(429, { message: 'Too Many Attempts.' }))).toBe('Demasiados intentos. Espere un momento e intente de nuevo.')
    expect(mensajeError(errorHttp(404, { message: 'No query results for model [App\\Models\\Venta] 9' }))).toBe('No se encontró la venta.')
  })
  it('419 (token CSRF vencido): avisa que la sesión venció, sin el texto técnico', () => {
    expect(mensajeError(errorHttp(419, { message: 'CSRF token mismatch.' }))).toBe('Su sesión venció; entre de nuevo.')
  })
  it('419 sin cuerpo también avisa que la sesión venció', () => {
    expect(mensajeError(errorHttp(419, undefined))).toBe('Su sesión venció; entre de nuevo.')
  })
  it('sin respuesta (red caída) avisa que no hay conexión', () => {
    const e = new AxiosError('Network Error', AxiosError.ERR_NETWORK, undefined, {})
    expect(mensajeError(e)).toBe('No hay conexión con el servidor. Avise al administrador del sistema.')
  })
  it('una petición cancelada no se cuenta como caída de red', () => {
    const e = new AxiosError('canceled', AxiosError.ERR_CANCELED, undefined, {})
    expect(mensajeError(e)).not.toMatch(/conexión/)
  })
  it('errores que no son de axios', () => {
    expect(mensajeError(new Error('Algo falló'))).toBe('Algo falló')
    expect(mensajeError('raro')).toBe('Error desconocido')
  })
})

describe('erroresCampo', () => {
  it('devuelve el primer mensaje por campo', () => {
    const e = errorHttp(422, { errors: { fecha: ['Fecha inválida.', 'otro'], valor: ['Debe ser mayor que 0.'] } })
    expect(erroresCampo(e)).toEqual({ fecha: 'Fecha inválida.', valor: 'Debe ser mayor que 0.' })
  })
  it('sin AxiosError, vacío', () => {
    expect(erroresCampo(new Error('x'))).toEqual({})
  })
})

describe('leerErrorBlob (I5: PDF de etiquetas)', () => {
  it('un 422 que llegó como Blob recupera su mensaje real', async () => {
    const cuerpo = new Blob([JSON.stringify({ message: 'Máximo 500 etiquetas por PDF.' })], { type: 'application/json' })
    const e = await leerErrorBlob(errorHttp(422, cuerpo))
    expect(mensajeError(e)).toBe('Máximo 500 etiquetas por PDF.')
  })
  it('un Blob que no es JSON conserva el error original', async () => {
    const e = await leerErrorBlob(errorHttp(500, new Blob(['<html>'])))
    expect(mensajeError(e)).toBe('Error del servidor. Avise al administrador del sistema.')
  })
  it('lo que no es un error con Blob pasa sin cambios', async () => {
    const e = new Error('x')
    expect(await leerErrorBlob(e)).toBe(e)
  })
})
