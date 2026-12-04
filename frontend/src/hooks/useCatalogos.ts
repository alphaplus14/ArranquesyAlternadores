import { useQuery } from '@tanstack/react-query'
import { api } from '../api/cliente'
import type { Categoria, CategoriaCaja, CuentaPago, Propietario, Proveedor } from '../api/tipos'

// Catálogos pequeños y estables: se cachean 5 minutos.
const cincoMinutos = 5 * 60 * 1000

export const useProveedores = () =>
  useQuery({ queryKey: ['proveedores'], queryFn: async () => (await api.get<Proveedor[]>('/proveedores')).data, staleTime: cincoMinutos })

export const useCategorias = () =>
  useQuery({ queryKey: ['categorias'], queryFn: async () => (await api.get<Categoria[]>('/categorias')).data, staleTime: cincoMinutos })

/** RF-24 (S-48): cuentas de pago activas (mostrador y admin). El admin pide todas para gestionarlas. */
export const useCuentasPago = (incluirInactivas = false) =>
  useQuery({
    queryKey: ['cuentas-pago', incluirInactivas],
    queryFn: async () => (await api.get<{ data: CuentaPago[] }>('/cuentas-pago', { params: incluirInactivas ? { incluir_inactivas: 1 } : {} })).data.data,
    staleTime: cincoMinutos,
  })

/**
 * S-157 (provisional): vigencia del cuadre por registro. Desde `desde`, la venta de contado se cierra sin pagos y el dinero
 * se registra en la Caja (ingreso de mostrador). Mostrador y admin la leen. Sin dato (cargando o error) se trata como
 * desactivada, que es como funcionaba todo antes.
 */
export interface CuadrePorRegistro { desde: string | null; activo_hoy: boolean; hoy: string }
export const CLAVE_CUADRE = ['configuracion', 'cuadre-por-registro'] as const
/** S-157: ids de las cuentas que no son efectivo, de la más a la menos usada en ingresos de mostrador (30 días; lo calcula el servidor). */
export const useCuentasMasUsadas = () =>
  useQuery({
    queryKey: ['caja', 'cuentas-mas-usadas'],
    queryFn: async () => (await api.get<{ data: number[] }>('/caja/cuentas-mas-usadas')).data.data,
    staleTime: 60_000,
  })

export const useCuadrePorRegistro = () =>
  useQuery({
    queryKey: CLAVE_CUADRE,
    queryFn: async () => (await api.get<CuadrePorRegistro>('/configuracion/cuadre-por-registro')).data,
    staleTime: 60_000,
  })

/** S-110: cuentas activas habilitadas para pagar a proveedores (Efectivo, Bancolombia, Caja Social), en orden. */
export const useCuentasPagoProveedor = () =>
  useQuery({
    queryKey: ['cuentas-pago', 'pago_proveedor'],
    queryFn: async () => (await api.get<{ data: CuentaPago[] }>('/cuentas-pago', { params: { para: 'pago_proveedor' } })).data.data,
    staleTime: cincoMinutos,
  })

/** S-88: dueños de billetera (activos; el admin, con inactivos para asignarlos). */
export const usePropietarios = (incluirInactivas = false) =>
  useQuery({
    queryKey: ['propietarios', incluirInactivas],
    queryFn: async () => (await api.get<{ data: Propietario[] }>('/propietarios', { params: incluirInactivas ? { incluir_inactivas: 1 } : {} })).data.data,
    staleTime: cincoMinutos,
  })

/** RF-26: categorías de caja (activas; el admin, con inactivas para gestionarlas). */
export const useCategoriasCaja = (incluirInactivas = false) =>
  useQuery({
    queryKey: ['caja-categorias', incluirInactivas],
    queryFn: async () => (await api.get<{ data: CategoriaCaja[] }>('/caja/categorias', { params: incluirInactivas ? { incluir_inactivas: 1 } : {} })).data.data,
    staleTime: cincoMinutos,
  })
