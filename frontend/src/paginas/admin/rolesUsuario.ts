import type { Rol } from '../../api/tipos'

/** Roles que el admin puede dar a una cuenta nueva (Usuarios y su alta en modal, S-171). */
export const ROLES: Rol[] = ['admin', 'logistica', 'mostrador', 'contable']
/** Un empleado cambia entre estos roles; un admin nuevo se crea como cuenta nueva. */
export const ROLES_EMPLEADO: Rol[] = ['logistica', 'mostrador', 'contable']
export const ROL: Record<Rol, string> = { admin: 'Administrador', logistica: 'Logística', mostrador: 'Mostrador', contable: 'Contable' }
