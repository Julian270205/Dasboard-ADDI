// Simulador de brechas (DMMA, COBIT e IA): Monte Carlo con semilla fija que corre en el navegador.
// Los insumos salen de GET /simulador (addi.api_simulador): criterios y procesos, con las acciones del plan que los mueven
// y el mes de fin de cada acción en el calendario maestro (mes 0 = corte operativo inicial, nov 2026).
//
// Regla: una acción cierra en round(mes_fin × e^(σ·z)) con probabilidad p; si no, no cierra en el horizonte.
//   DMMA  un criterio sube a su objetivo en la evaluación trimestral en que ya cerró alguna de sus acciones.
//   COBIT un proceso sube un nivel por cada acción ligada que cerró, con tope en su nivel objetivo.
//   IA    cada pregunta de la evaluación de 29 sube un escalón (0 → 25 → 50 → 100 %) en la evaluación trimestral en que
//         ya cerró alguna de sus acciones (plan de gobierno de IA del documento, GIA-01 a GIA-16, y S-07). Escala en %.

import type { Simulador } from './tipos'

export type Modo = 'dmma' | 'cobit' | 'ia'

export interface Supuestos {
  probTermina: number      // 0 a 1
  variabilidad: number     // σ del retraso (log)
  nuevas: boolean          // incluir las acciones de la propuesta (por aprobar)
  atrasoMl?: number        // prueba de estrés: meses de atraso de las acciones a cargo del líder de Machine Learning
  n?: number               // futuros simulados
}

export interface Resultado {
  meses: string[]          // 'YYYY-MM' desde el mes 0
  p10: number[]
  p50: number[]
  p90: number[]
  base: number
  meta: number
  fechaMeta: string
  techo: number            // valor al final del horizonte si todo cierra a tiempo
  muestras: Float64Array[] // valores por mes (para probabilidades en cualquier fecha)
}

/** Generador pseudoaleatorio con semilla (mulberry32) y normal estándar por Box-Muller. */
export function rng(semilla: number) {
  let a = semilla >>> 0
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const normal = () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u())
  return { u, normal }
}

export function sumarMeses(ym: string, k: number): string {
  const [a, m] = ym.split('-').map(Number)
  const t = a * 12 + (m - 1) + k
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
export function mesesEntre(desde: string, hasta: string): number {
  const [a1, m1] = desde.split('-').map(Number), [a2, m2] = hasta.split('-').map(Number)
  return (a2 - a1) * 12 + m2 - m1
}
/** Mes (índice) de la evaluación trimestral vigente: último cierre de trimestre hasta el mes k. */
function trimestre(mes0: string, k: number): number {
  const m = Number(sumarMeses(mes0, k).split('-')[1])
  return k - (m % 3)
}

const percentil = (ordenado: Float64Array, q: number) => ordenado[Math.min(ordenado.length - 1, Math.max(0, Math.round(q * (ordenado.length - 1))))]

interface Modelo {
  base: number
  meta: number
  fechaMeta: string
  acciones: string[]
  /** valor dado el mes de cierre de cada acción (Infinity = no cierra) y el mes de lectura */
  valor: (cierre: Map<string, number>, k: number) => number
}

const ESCALON = (v: number) => (v === 0 ? 25 : v === 25 ? 50 : 100)

function modelo(sim: Simulador, modo: Modo): Modelo {
  if (modo === 'ia') {
    const Q = sim.ia.preguntas
    const base = Q.reduce((s, q) => s + q.valor, 0) / Q.length
    return {
      base, meta: sim.ia.intermedio, fechaMeta: sim.ia.fecha_meta,
      acciones: [...new Set(Q.flatMap((q) => q.acciones ?? []))],
      valor: (cierre, k) => {
        const t = trimestre(sim.mes0, k)
        let s = 0
        for (const q of Q) s += k > 0 && (q.acciones ?? []).some((a) => (cierre.get(a) ?? Infinity) <= t) ? ESCALON(q.valor) : q.valor
        return s / Q.length
      },
    }
  }
  if (modo === 'dmma') {
    const crit = sim.dmma.criterios
    return {
      base: sim.dmma.base, meta: sim.dmma.meta, fechaMeta: sim.dmma.fecha_meta,
      acciones: [...new Set(crit.flatMap((c) => c.acciones))],
      valor: (cierre, k) => {
        const q = trimestre(sim.mes0, k)
        let v = sim.dmma.base
        for (const c of crit) if (k > 0 && c.acciones.some((a) => (cierre.get(a) ?? Infinity) <= q)) v += c.ganancia
        return v
      },
    }
  }
  const P = sim.cobit.procesos
  const tope = (p: (typeof P)[number]) => Math.max(p.objetivo, p.nivel)
  return {
    base: P.reduce((s, p) => s + p.nivel, 0) / P.length,
    meta: P.reduce((s, p) => s + tope(p), 0) / P.length,
    fechaMeta: sim.cobit.fecha_meta,
    acciones: [...new Set(P.flatMap((p) => p.acciones ?? []))],
    valor: (cierre, k) => {
      let s = 0
      for (const p of P) {
        const n = (p.acciones ?? []).filter((a) => (cierre.get(a) ?? Infinity) <= k).length
        s += Math.min(tope(p), p.nivel + n)
      }
      return s / P.length
    },
  }
}

function cierres(sim: Simulador, acciones: string[], s: Supuestos, r: ReturnType<typeof rng>): Map<string, number> {
  const fin = new Map(sim.acciones.map((a) => [a.codigo, a]))
  const out = new Map<string, number>()
  for (const c of acciones) {
    const a = fin.get(c)
    const z = r.normal(), u = r.u()                       // siempre se consumen los dos: misma semilla, mismos futuros
    if (!a || (a.nueva && !s.nuevas) || u >= s.probTermina) { out.set(c, Infinity); continue }
    const atraso = s.atrasoMl && /Machine Learning/.test(a.responsable) ? s.atrasoMl : 0
    out.set(c, Math.max(0, Math.round(a.mes_fin * Math.exp(s.variabilidad * z))) + atraso)
  }
  return out
}

export function simular(sim: Simulador, modo: Modo, s: Supuestos): Resultado {
  const M = modelo(sim, modo), N = s.n ?? 1500
  const H = mesesEntre(sim.mes0, sim.fin_horizonte)
  const meses = Array.from({ length: H + 1 }, (_, k) => sumarMeses(sim.mes0, k))
  const muestras = meses.map(() => new Float64Array(N))
  const r = rng(sim.semilla + (modo === 'dmma' ? 0 : modo === 'cobit' ? 1 : 2))
  for (let i = 0; i < N; i++) {
    const c = cierres(sim, M.acciones, s, r)
    for (let k = 0; k <= H; k++) muestras[k][i] = M.valor(c, k)
  }
  const ord = muestras.map((x) => Float64Array.from(x).sort())
  const aTiempo = new Map(sim.acciones.filter((a) => !a.nueva || s.nuevas).map((a) => [a.codigo, a.mes_fin]))
  return {
    meses, base: M.base, meta: M.meta, fechaMeta: M.fechaMeta, muestras,
    p10: ord.map((x) => percentil(x, 0.1)), p50: ord.map((x) => percentil(x, 0.5)), p90: ord.map((x) => percentil(x, 0.9)),
    techo: M.valor(aTiempo, H),
  }
}

/** Probabilidad de estar en la meta (o por encima) en el mes k. */
export function probMeta(r: Resultado, k: number): number {
  const x = r.muestras[k]
  let n = 0
  for (const v of x) if (v >= r.meta - 1e-6) n++
  return n / x.length
}
export function probSobre(r: Resultado, k: number, umbral: number): number {
  const x = r.muestras[k]
  let n = 0
  for (const v of x) if (v >= umbral - 1e-6) n++
  return n / x.length
}

/**
 * Qué acciones ponen en riesgo la meta: puntos que se pierden en promedio en el mes k porque la acción se atrasa o no cierra,
 * con los mismos futuros (misma semilla) para que la comparación sea justa.
 */
export function sensibilidad(sim: Simulador, modo: Modo, s: Supuestos, k: number, n = 400): { codigo: string; accion: string; perdida: number }[] {
  const M = modelo(sim, modo)
  const r = rng(sim.semilla + 7)
  const futuros = Array.from({ length: n }, () => cierres(sim, M.acciones, s, r))
  const media = (f: (c: Map<string, number>) => number) => futuros.reduce((acc, c) => acc + f(c), 0) / n
  const total = media((c) => M.valor(c, k))
  const nombre = new Map(sim.acciones.map((a) => [a.codigo, a.accion]))
  const aTiempo = new Map(sim.acciones.filter((a) => !a.nueva || s.nuevas).map((a) => [a.codigo, a.mes_fin]))
  // Pérdida esperada: lo que se gana en promedio si esa acción termina en su fecha, con los mismos futuros para las demás.
  // Con los supuestos calibrados (todas terminan, retraso mínimo) da 0; sube al bajar la probabilidad o subir la variabilidad.
  return M.acciones
    .map((a) => ({ codigo: a, accion: nombre.get(a) ?? a, perdida: media((c) => M.valor(new Map(c).set(a, aTiempo.get(a) ?? Infinity), k)) - total }))
    .filter((x) => x.perdida > 1e-6)
    .sort((a, b) => b.perdida - a.perdida)
}

/** Meses de lectura disponibles: dic 2026 a dic 2030 (mes 1 al final del horizonte). */
export function mesesLectura(sim: Simulador): string[] {
  const H = mesesEntre(sim.mes0, sim.fin_horizonte)
  return Array.from({ length: H }, (_, k) => sumarMeses(sim.mes0, k + 1))
}
