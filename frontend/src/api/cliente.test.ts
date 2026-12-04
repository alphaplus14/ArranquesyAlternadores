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
    expect(mensajeError(errorHttp(500, { message: 'SQLSTATE[HY000]: algo' }))).toBe('Ocurrió un problema en el sistema. Intente de nuevo y, si sigue, avise al administrador. (error 500)')
  })
  it('traduce los mensajes técnicos por estado', () => {
    expect(mensajeError(errorHttp(401, { message: 'Unauthenticated.' }))).toBe('Su sesión venció. Inicie sesión de nuevo.')
    expect(mensajeError(errorHttp(429, { message: 'Too Many Attempts.' }))).toBe('Demasiados intentos. Espere un momento e intente de nuevo. (error 429)')
    expect(mensajeError(errorHttp(404, { message: 'No query results for model [App\\Models\\Venta] 9' }))).toBe('No se encontró la venta.')
  })
  it('419 (token CSRF vencido): avisa que la sesión venció, sin el texto técnico', () => {
    expect(mensajeError(errorHttp(419, { message: 'CSRF token mismatch.' }))).toBe('Su sesión venció. Inicie sesión de nuevo.')
  })
  it('419 sin cuerpo también avisa que la sesión venció', () => {
    expect(mensajeError(errorHttp(419, undefined))).toBe('Su sesión venció. Inicie sesión de nuevo.')
  })
  it('sin respuesta (red caída) avisa que no hay conexión', () => {
    const e = new AxiosError('Network Error', AxiosError.ERR_NETWORK, undefined, {})
    expect(mensajeError(e)).toBe('No hay conexión con el sistema. Revise la red del equipo e intente de nuevo; si sigue, avise al administrador.')
  })
  it('una petición cancelada no se cuenta como caída de red', () => {
    const e = new AxiosError('canceled', AxiosError.ERR_CANCELED, undefined, {})
    expect(mensajeError(e)).not.toMatch(/conexión/)
  })
  it('errores que no son de axios', () => {
    expect(mensajeError(new Error('Algo falló'))).toBe('Algo falló')
    expect(mensajeError('raro')).toBe('Ocurrió un error inesperado. Intente de nuevo y, si sigue, avise al administrador.')
  })
})

describe('S-160: mensajeError habla para quien atiende, con el código HTTP solo en los genéricos', () => {
  const PROHIBIDO = /servidor|\bAPI\b|endpoint|backend|frontend|payload|JSON|token|CSRF|null|undefined|inmutable|SQLSTATE|\b[a-z]+_[a-z]+\b|\b(RF|S)-\d+|\b(The|field|Error|Request|Network|Unauthorized|Forbidden)\b/
  const casos: [string, unknown, string][] = [
    ['red caída', new AxiosError('Network Error', AxiosError.ERR_NETWORK, undefined, {}), 'No hay conexión con el sistema. Revise la red del equipo e intente de nuevo; si sigue, avise al administrador.'],
    ['500', errorHttp(500, { message: 'Server Error' }), 'Ocurrió un problema en el sistema. Intente de nuevo y, si sigue, avise al administrador. (error 500)'],
    ['502 sin cuerpo', errorHttp(502, '<html>Bad Gateway</html>'), 'Ocurrió un problema en el sistema. Intente de nuevo y, si sigue, avise al administrador. (error 502)'],
    ['503 en mantenimiento', errorHttp(503, { message: 'Service Unavailable' }), 'El sistema está en mantenimiento. Intente de nuevo en unos minutos. (error 503)'],
    ['404 técnico', errorHttp(404, { message: 'The route api/marcas could not be found.' }), 'No se encontró lo que buscaba. Puede que ya no exista. (error 404)'],
    ['403 técnico', errorHttp(403, { message: 'This action is unauthorized.' }), 'No tiene permiso para hacer esto. Si lo necesita, pídaselo al administrador. (error 403)'],
    ['429', errorHttp(429, { message: 'Too Many Attempts.' }), 'Demasiados intentos. Espere un momento e intente de nuevo. (error 429)'],
    ['419', errorHttp(419, { message: 'CSRF token mismatch.' }), 'Su sesión venció. Inicie sesión de nuevo.'],
    ['401', errorHttp(401, { message: 'Unauthenticated.' }), 'Su sesión venció. Inicie sesión de nuevo.'],
    ['422 con consulta filtrada', errorHttp(422, { message: 'SQLSTATE[23000]: Integrity constraint violation' }), 'No se pudo completar la operación. Intente de nuevo y, si sigue, avise al administrador.'],
    ['422 con validación en inglés', errorHttp(422, { message: 'x', errors: { proveedor_id: ['The proveedor id field is required.'] } }), 'No se pudo completar la operación. Intente de nuevo y, si sigue, avise al administrador.'],
    ['404 con mensaje vacío', errorHttp(404, { message: '' }), 'No se encontró lo que buscaba. Puede que ya no exista. (error 404)'],
  ]
  it.each(casos)('%s', (_caso, error, esperado) => {
    const mensaje = mensajeError(error)
    expect(mensaje).toBe(esperado)
    expect(mensaje).not.toMatch(PROHIBIDO)
  })
  it('un mensaje de negocio del sistema pasa tal cual, sin código', () => {
    const negocio = 'No se puede vender: la caja de hoy está cerrada. Pida al administrador que la reabra.'
    expect(mensajeError(errorHttp(422, { message: negocio }))).toBe(negocio)
    expect(mensajeError(errorHttp(403, { message: 'Solo el administrador puede anular abonos de días anteriores.' }))).toBe('Solo el administrador puede anular abonos de días anteriores.')
    expect(mensajeError(errorHttp(404, { message: 'No se encontró la venta.' }))).toBe('No se encontró la venta.')
  })
  it('un error de campo técnico tampoco llega junto al campo', () => {
    const e = errorHttp(422, { errors: { fecha: ['The fecha field must be a valid date.'], valor: ['El valor debe ser mayor que 0.'] } })
    expect(erroresCampo(e)).toEqual({ fecha: 'No se pudo completar la operación. Intente de nuevo y, si sigue, avise al administrador.', valor: 'El valor debe ser mayor que 0.' })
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
    expect(mensajeError(e)).toBe('Ocurrió un problema en el sistema. Intente de nuevo y, si sigue, avise al administrador. (error 500)')
  })
  it('lo que no es un error con Blob pasa sin cambios', async () => {
    const e = new Error('x')
    expect(await leerErrorBlob(e)).toBe(e)
  })
})
