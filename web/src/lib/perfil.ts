// Perfiles de lectura. Todos ven la misma información; el perfil solo decide qué tarjetas de profundidad
// abren de entrada y qué muestra la franja "Para ti" de la General. Sale de los roles y dominios que ya trae /auth/me.
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { usePerfil } from './auth'
import type { Dominio } from './tablero'
import type { Perfil } from './tipos'

export type ClavePerfil = 'cto' | 'cro' | 'apo' | 'bai' | 'dss' | 'mea' | 'lector' | 'admin'

export interface ConfigPerfil {
  nombre: string
  dominio: Dominio | null
  enfoque: string
  /** Ids de los bloques que abren por defecto (pagina.bloque). */
  abiertas: string[]
}

export const PERFILES: Record<ClavePerfil, ConfigPerfil> = {
  cto: { nombre: 'CTO · EDM', dominio: 'EDM', enfoque: 'Decisiones pendientes, riesgos fuera del apetito y madurez global', abiertas: [] },
  cro: { nombre: 'Chief Risk Officer · gobierno de IA', dominio: null,
    enfoque: 'Dueño del scoring y presidente de su instancia de gobierno: equidad, explicación, deriva e incidentes de IA',
    abiertas: ['ia.gobernar', 'ia.medir', 'ia.gestionar'] },
  apo: { nombre: 'Riesgo de tecnología · APO', dominio: 'APO', enfoque: 'Estrategia, riesgos, seguridad y gestión de datos (APO12, APO13, APO14)',
    abiertas: ['estrategia.riesgos', 'datos.gobierno', 'cobit.cambios'] },
  bai: { nombre: 'Producto · BAI', dominio: 'BAI', enfoque: 'Avance del plan, proyectos y gestión del cambio',
    abiertas: ['estrategia.plan', 'cobit.cambios'] },
  dss: { nombre: 'Operaciones · DSS', dominio: 'DSS', enfoque: 'Operación, incidentes, continuidad y seguridad operativa',
    abiertas: ['operacion.plataforma', 'seguridad.incidentes', 'cobit.cambios'] },
  mea: { nombre: 'Cumplimiento · MEA', dominio: 'MEA', enfoque: 'Cumplimiento (Ley 1581, SFC) y verificación de la política de IA',
    abiertas: ['ia.gobernar', 'seguridad.proteccion', 'cobit.cambios'] },
  lector: { nombre: 'Lector · jurado', dominio: null, enfoque: 'Recorrido completo: BSC → COBIT → plan', abiertas: ['general.resumen', 'estrategia.mapa'] },
  admin: { nombre: 'Administración', dominio: null, enfoque: 'Operación del reloj simulado y de la automatización', abiertas: [] },
}

export function clavePerfil(p: Perfil | undefined): ClavePerfil {
  if (!p) return 'lector'
  const titular = Object.entries(p.dominios ?? {}).find(([, r]) => r === 'titular')?.[0]
  const porDominio: Record<string, ClavePerfil> = { EDM: 'cto', APO: 'apo', BAI: 'bai', DSS: 'dss', MEA: 'mea' }
  if (titular && porDominio[titular]) return porDominio[titular]
  const local = p.correo.split('@')[0].toLowerCase()
  if (['cto', 'cro', 'apo', 'bai', 'dss', 'mea'].includes(local)) return local as ClavePerfil
  if (p.roles.includes('admin')) return 'admin'
  return 'lector'
}

export function usePerfilLectura(): { clave: ClavePerfil; config: ConfigPerfil; perfil: Perfil | undefined } {
  const { data } = usePerfil()
  const clave = clavePerfil(data)
  return { clave, config: PERFILES[clave], perfil: data }
}

// ---------- estado de apertura de los bloques ----------
const CLAVE = 'addi.abiertas'
type Mapa = Record<string, boolean>
const leer = (): Mapa => { try { return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as Mapa } catch { return {} } }
const oyentes = new Set<() => void>()

/**
 * Abierto o cerrado de un bloque. Prioridad: ?abrir=a,b en la URL > lo que el lector eligió en este navegador > perfil.
 * Lo elegido se guarda por perfil para que el CTO y un aprobador en el mismo equipo no se pisen.
 */
export function useAbierto(id: string): [boolean, (v: boolean) => void] {
  const { clave, config } = usePerfilLectura()
  const [params] = useSearchParams()
  const llave = `${clave}:${id}`
  const [mapa, setMapa] = useState<Mapa>(leer)
  useEffect(() => { const f = () => setMapa(leer()); oyentes.add(f); return () => { oyentes.delete(f) } }, [])
  const enUrl = (params.get('abrir') ?? '').split(',').includes(id)
  const abierto = enUrl || (llave in mapa ? mapa[llave] : config.abiertas.includes(id))
  const fijar = useCallback((v: boolean) => {
    const m = { ...leer(), [llave]: v }
    try { localStorage.setItem(CLAVE, JSON.stringify(m)) } catch { /* sin almacenamiento */ }
    oyentes.forEach((f) => f())
  }, [llave])
  return [abierto, fijar]
}

/** Bloques montados en la página actual (los registra cada Bloque al montarse) para "Abrir todo / Cerrar todo". */
export const montados = new Set<string>()

export function fijarTodos(clave: ClavePerfil, v: boolean) {
  const m = leer()
  montados.forEach((i) => { m[`${clave}:${i}`] = v })
  try { localStorage.setItem(CLAVE, JSON.stringify(m)) } catch { /* sin almacenamiento */ }
  oyentes.forEach((f) => f())
}
