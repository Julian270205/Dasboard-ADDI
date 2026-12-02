// Simulador de cierre de brechas. Tres modos sobre los mismos datos del tablero:
//   DMMA y COBIT: Monte Carlo en el navegador (lib/simulacion.ts) con los insumos de GET /simulador.
//   Pronóstico:   lee el pronóstico que la API guardó por indicador en el corte de la vista (no recalcula nada aquí).
import { useMemo, useState } from 'react'
import { Abanico, SerieConPronostico, type Referencia } from '../components/Graficas'
import { Bloque, type Critico } from '../components/Profundidad'
import { SelectorMes } from '../components/SelectorMes'
import { Aviso, Boton, Cargando, Seccion, Semaforo, Tabla, Tarjeta } from '../components/ui'
import { mes, num } from '../lib/formato'
import { mesesEntre, mesesLectura, probMeta, probSobre, sensibilidad, simular, type Modo, type Supuestos } from '../lib/simulacion'
import { useSimuladorQuery, useTablero } from '../lib/tablero'
import type { Indicador, Pestana, Simulador as TSim } from '../lib/tipos'

type ModoVista = Modo | 'pronostico'

const MODOS: { id: ModoVista; etiqueta: string; desc: string }[] = [
  { id: 'dmma', etiqueta: 'Datos · DMMA', desc: 'DAMA-DMBOK2: 44 criterios. Un criterio sube a su objetivo en la evaluación trimestral siguiente al cierre de la acción del plan que lo cubre.' },
  { id: 'cobit', etiqueta: 'COBIT 2019', desc: 'Promedio de capacidad de los procesos evaluados. Un proceso sube un nivel por cada acción ligada que cierra, con tope en su objetivo.' },
  { id: 'ia', etiqueta: 'IA · ISO 42001', desc: 'Plan de gobierno de IA del scoring (documento V1.0): 15 acciones en 3 fases desde ene 2027. Cada acción sube un escalón (0 → 25 → 50 → 100 %) las preguntas de la evaluación de 29 que cubre, en la evaluación trimestral en que ya cerró.' },
  { id: 'pronostico', etiqueta: 'Pronóstico por indicador', desc: 'Proyección hasta dic 2030 guardada por la API en el corte. El método se elige por backtest (MASE a 3 meses); la banda se abre con la distancia.' },
]

const UMBRAL: Record<Modo, { valor: number; texto: string; min: number; max: number }> = {
  dmma: { valor: 2.5, texto: 'Nivel 3, Definido (2,5)', min: 1.4, max: 3.4 },
  cobit: { valor: 2.5, texto: 'Promedio 2,5', min: 1.9, max: 3.1 },
  ia: { valor: 61, texto: 'Avanzado (61 %)', min: 30, max: 75 },
}
/** IA se lee en % (0 a 100); DMMA y COBIT en nivel (0 a 5). */
const fmtModo = (modo: Modo, v: number | null | undefined) => (modo === 'ia' ? `${num(v, 1)} %` : num(v, 2))
const NOMBRE: Record<Modo, string> = { dmma: 'la madurez de datos', cobit: 'la capacidad COBIT', ia: 'la evaluación de gobernanza de IA' }

const METODO: Record<string, string> = { ultimo: 'Último valor', estacional: 'Mismo mes año anterior', holt: 'Holt amortiguado', poisson: 'Poisson (conteo)', plan: 'Depende del plan' }
const pct = (p: number | null | undefined) => (p == null ? '—' : `${num(100 * p, 0)} %`)

export default function Simulador() {
  const q = useSimuladorQuery()
  const [modo, setModo] = useState<ModoVista>('dmma')
  if (q.isLoading) return <Cargando texto="Cargando el simulador…" />
  if (q.isError || !q.data) return <Aviso tipo="error">No se pudo leer el simulador. Revisa que la API esté arriba y recarga.</Aviso>
  const sim = q.data
  return (
    <Seccion titulo="Simulador: trayectoria hacia las metas"
      descripcion={<>Las metas salen de las evaluaciones formales y son logrables con el plan completo. El simulador corre futuros con semilla fija desde {mes(sim.mes0)} con
        supuestos calibrados con <code>plan_seguimiento</code>. Mueve los supuestos solo para una prueba de estrés.</>}
      acciones={<span className="rounded-control border border-linea px-3 py-1 text-xs text-tinta-2">Semilla {sim.semilla}</span>}>
      <div role="tablist" aria-label="Qué quieres ver" className="flex flex-wrap gap-2">
        {MODOS.map((m) => (
          <button key={m.id} role="tab" aria-selected={modo === m.id} onClick={() => setModo(m.id)}
            className={`rounded-control border px-3.5 py-2 text-sm ${modo === m.id ? 'border-acento bg-acento text-sobre-fuerte' : 'border-linea bg-papel text-tinta hover:border-acento'}`}>
            {m.etiqueta}
          </button>
        ))}
      </div>
      <p className="m-0 text-[13px] text-tinta-2">{MODOS.find((m) => m.id === modo)?.desc}</p>
      {modo === 'pronostico' ? <ModoPronostico /> : <ModoMonteCarlo key={modo} sim={sim} modo={modo} />}
    </Seccion>
  )
}

function ModoMonteCarlo({ sim, modo }: { sim: TSim; modo: Modo }) {
  const opciones = useMemo(() => mesesLectura(sim), [sim])
  const fechaMeta = modo === 'dmma' ? sim.dmma.fecha_meta : modo === 'cobit' ? sim.cobit.fecha_meta : sim.ia.fecha_meta
  const [lectura, setLectura] = useState(opciones.includes(fechaMeta) ? fechaMeta : opciones[opciones.length - 1])
  const [s, setS] = useState<Supuestos>({ probTermina: sim.prob_termina, variabilidad: sim.variabilidad, nuevas: true })
  const r = useMemo(() => simular(sim, modo, s), [sim, modo, s])
  const k = mesesEntre(sim.mes0, lectura)
  const sens = useMemo(() => sensibilidad(sim, modo, s, k).slice(0, 8), [sim, modo, s, k])
  const u = UMBRAL[modo]
  const refs: Referencia[] = [
    { valor: r.meta, texto: `${modo === 'ia' ? 'Intermedio' : 'Meta'} ${fmtModo(modo, r.meta)} · ${mes(r.fechaMeta)}`, color: 'var(--color-verde)' },
    { valor: u.valor, texto: u.texto, color: 'var(--color-ambar)', tipo: 'dotted' },
  ]
  const tray = modo === 'dmma' ? sim.trayectorias['19'] : modo === 'ia' ? sim.trayectorias['38'] : undefined
  const escala = modo === 'ia' ? 20 : 1
  const escalones = tray ? { nombre: modo === 'ia' ? 'Compromiso del plan #38' : 'Meta escalonada #19', puntos: r.meses.map((m) => { const t = [...tray].reverse().find(([d]) => d <= m); return t ? t[1] * escala : null }) } : undefined
  const defecto = s.probTermina === sim.prob_termina && s.variabilidad === sim.variabilidad && s.nuevas && !s.atrasoMl
  const accionesIa = modo === 'ia' ? sim.acciones.filter((a) => sim.ia.preguntas.some((q) => q.acciones?.includes(a.codigo)) || a.codigo.startsWith('GIA-')) : []
  const { abrirDetalle } = useTablero()

  const pm = probMeta(r, k)
  const crit: Critico[] = sens.slice(0, 4).map((x) => ({ clave: x.codigo, forma: x.perdida >= 0.05 ? 'rojo' : 'amarillo', texto: `${x.codigo} ${x.accion}`, valor: `−${modo === 'ia' ? num(x.perdida, 2) + ' pts' : num(x.perdida, 3)}`, nota: 'Puntos que se pierden en promedio por retraso o por no terminar', abrir: () => abrirDetalle('accion', x.codigo) }))
  return (
    <div className="flex flex-col gap-6">
      <Tarjeta>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-medium">Fecha de lectura</span>
            <SelectorMes id="lectura" opciones={opciones} valor={lectura} cambiar={setLectura} />
          </div>
          <p className="m-0 max-w-2xl text-[15px] leading-snug">
            En <b>{mes(lectura, true)}</b>, {NOMBRE[modo]} llega a <b className="cifra">{fmtModo(modo, r.p50[k])}</b>
            {' '}y alcanza {modo === 'ia' ? 'Intermedio' : 'la meta'} ({fmtModo(modo, r.meta)}) en <b>{num(10 * pm, 0)} de cada 10</b> futuros simulados.
            {!defecto && <span className="text-ambar"> (prueba de estrés activa)</span>}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi titulo="Valor más probable" valor={fmtModo(modo, r.p50[k])} nota={`8 de 10 futuros: ${fmtModo(modo, r.p10[k])} a ${fmtModo(modo, r.p90[k])}`} />
          <Kpi titulo={`Prob. de llegar a ${modo === 'ia' ? 'Intermedio' : 'la meta'} (${fmtModo(modo, r.meta)})`} valor={pct(pm)} nota={`${modo === 'ia' ? 'Meta del BSC' : 'La meta se mide'} en ${mes(fechaMeta)}`} />
          <Kpi titulo={`Prob. de ${u.texto}`} valor={pct(probSobre(r, k, u.valor))} nota={`Techo del plan: ${fmtModo(modo, r.techo)} si todo termina a tiempo`} />
        </div>
      </Tarjeta>
      <Tarjeta titulo={modo === 'dmma' ? 'Madurez DMMA esperada' : modo === 'cobit' ? 'Capacidad COBIT promedio esperada' : 'Evaluación de gobernanza de IA esperada (29 preguntas)'} etiqueta="Simulado"
        pie="Línea: valor más probable (P50). Banda: 8 de cada 10 futuros (P10 a P90). La línea vertical es la fecha de lectura.">
        <Abanico titulo="Trayectoria simulada" periodos={r.meses} p10={r.p10} p50={r.p50} p90={r.p90} referencias={refs}
          escalones={escalones} cursor={lectura} min={u.min} max={u.max} unidad={modo === 'ia' ? '%' : ''} />
      </Tarjeta>
      {modo === 'ia' && (
        <Tarjeta titulo="Acciones que mueven la evaluación" descripcion="Plan de gobierno de IA del scoring (GIA, mes 0 = ene 2027), el aviso de decisión automatizada (GIA-16, propuesta) y S-07. Clic para ver cada acción."
          pie="Asignación de preguntas propuesta por el equipo: revisarla con quien llenó la evaluación de 29 preguntas.">
          <Tabla columnas={['Acción', 'Responsable', 'Cierra', 'Preguntas']} minimo={760} compacta>
            {accionesIa.map((a) => {
              const qs = sim.ia.preguntas.filter((q) => q.acciones?.includes(a.codigo)).map((q) => Number(q.id.slice(3)))
              const ml = /Machine Learning/.test(a.responsable)
              return (
                <tr key={a.codigo} onClick={() => abrirDetalle('accion', a.codigo)} className="cursor-pointer hover:bg-lienzo">
                  <td><b>{a.codigo}</b> {a.accion}{a.nueva && <span className="ml-1 rounded-control border border-dashed border-acento px-1 text-[10px] text-acento">propuesta</span>}</td>
                  <td className={ml ? 'font-semibold text-ambar' : ''}>{a.responsable}</td>
                  <td className="tnum whitespace-nowrap">{mes(a.fin)}{ml && s.atrasoMl ? <span className="text-rojo"> +{s.atrasoMl} m</span> : null}</td>
                  <td className="text-tinta-2">{qs.length ? qs.join(', ') : '—'}</td>
                </tr>
              )
            })}
          </Tabla>
        </Tarjeta>
      )}
      <Bloque id={`simulador.estres-${modo}`} ancla="estres" titulo="Prueba de estrés"
        conclusion="Los supuestos vienen calibrados con plan_seguimiento. Muévelos para ver qué pasa si las acciones no terminan o se atrasan."
        criticos={crit} vacio={`Con estos supuestos ninguna acción pone en riesgo la meta en ${mes(lectura)}`}
        contenido="Probabilidad de que cada acción termine · variabilidad de los retrasos · acciones nuevas · acciones que más restan">
        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <Tarjeta titulo="Supuestos">
            <label className="flex flex-col gap-1 text-[13px]">
              <span className="flex justify-between"><span className="font-medium">Probabilidad de que cada acción termine</span><b className="tnum">{pct(s.probTermina)}</b></span>
              <input type="range" min={0.5} max={1} step={0.05} value={s.probTermina} onChange={(e) => setS({ ...s, probTermina: +e.target.value })} />
              <span className="text-xs text-tinta-3">Por defecto {pct(sim.prob_termina)}: el plan lleva todas las acciones al 100 %.</span>
            </label>
            <label className="flex flex-col gap-1 text-[13px]">
              <span className="flex justify-between"><span className="font-medium">Variabilidad de los retrasos (σ)</span><b className="tnum">{num(s.variabilidad, 2)}</b></span>
              <input type="range" min={0} max={0.5} step={0.01} value={s.variabilidad} onChange={(e) => setS({ ...s, variabilidad: +e.target.value })} />
              <span className="text-xs text-tinta-3">Por defecto {num(sim.variabilidad, 3)}: desvío entre avance real y planeado en plan_seguimiento.</span>
            </label>
            <label className="flex items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-0.5" checked={s.nuevas} onChange={(e) => setS({ ...s, nuevas: e.target.checked })} />
              <span>{modo === 'ia' ? 'Incluir el aviso de decisión automatizada (GIA-16, sección 5.2 del documento, por aprobar). Sin él la evaluación se queda en Intermedio alto.' : 'Incluir las acciones nuevas de la propuesta (por aprobar). Sin ellas la meta no es alcanzable.'}</span>
            </label>
            {modo === 'ia' && (
              <label className="flex items-start gap-2 text-[13px]">
                <input type="checkbox" className="mt-0.5" checked={!!s.atrasoMl} onChange={(e) => setS({ ...s, atrasoMl: e.target.checked ? 4 : 0 })} />
                <span>El líder de Machine Learning se atrasa 4 meses. Tiene 7 de las 15 acciones del plan (riesgo R9; su respaldo entra en N-01).</span>
              </label>
            )}
            {!defecto && <Boton onClick={() => setS({ probTermina: sim.prob_termina, variabilidad: sim.variabilidad, nuevas: true, atrasoMl: 0 })}>Volver a los supuestos calibrados</Boton>}
          </Tarjeta>
          <Tarjeta titulo="Qué acciones ponen en riesgo la meta"
            descripcion="Puntos de índice que se pierden en promedio en la fecha elegida porque la acción se atrasa o no termina. Clic para ver la acción.">
            {sens.length ? (
              <Tabla columnas={['Acción', 'Pérdida esperada']} minimo={420} compacta>
                {sens.map((x) => (
                  <tr key={x.codigo} onClick={() => abrirDetalle('accion', x.codigo)} className="cursor-pointer hover:bg-lienzo"><td><b>{x.codigo}</b> <span className="text-tinta-2">{x.accion}</span></td><td className="tnum">−{modo === 'ia' ? `${num(x.perdida, 2)} pts` : num(x.perdida, 3)}</td></tr>
                ))}
              </Tabla>
            ) : <p className="m-0 text-[13px] text-tinta-2">Ninguna acción resta puntaje con estos supuestos en {mes(lectura)}. Baja la probabilidad o sube la variabilidad para ver cuáles pesan más.</p>}
          </Tarjeta>
        </div>
      </Bloque>
    </div>
  )
}

function Kpi({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-tarjeta border border-linea bg-papel p-4">
      <span className="text-xs text-tinta-2">{titulo}</span>
      <b className="tnum text-2xl">{valor}</b>
      {nota && <span className="text-xs text-tinta-3">{nota}</span>}
    </div>
  )
}

const PESTANAS: Pestana[] = ['Estrategia', 'Datos', 'Seguridad', 'IA', 'Operación']

function ModoPronostico() {
  const { D } = useTablero()
  const [pestana, setPestana] = useState<Pestana>('Datos')
  const lista = D.indicadores.filter((i) => i.principal && i.pestana === pestana && i.pronostico)
  const conModelo = lista.filter((i) => i.pronostico!.metodo !== 'plan' && i.pronostico!.puntos?.length)
  const delPlan = lista.filter((i) => !conModelo.includes(i))
  const [selId, setSelId] = useState<string | null>(null)
  const sel: Indicador | undefined = conModelo.find((i) => i.id === selId) ?? conModelo[0]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-tinta-2">Pestaña:</span>
        {PESTANAS.map((p) => (
          <Boton key={p} variante={p === pestana ? 'primario' : 'normal'} onClick={() => { setPestana(p); setSelId(null) }}>{p}</Boton>
        ))}
        <span className="ml-auto text-xs text-tinta-3">Corte de la vista: {mes(D.cortes.vigente)}</span>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <Tarjeta titulo={`Indicadores de ${pestana}`} etiqueta="Pronóstico"
          pie="Confianza alta si el error del método (MASE) es menor que repetir el último valor (MASE < 1).">
          {conModelo.length ? (
            <Tabla columnas={['Indicador', 'Hoy', `${mes(conModelo[0].pronostico!.puntos!.at(-1)![0])} (rango)`, 'Rojo en 3 meses', 'Método']} minimo={620} compacta>
              {conModelo.map((i) => {
                const p = i.pronostico!, u = p.puntos!.at(-1)!
                return (
                  <tr key={i.id} onClick={() => setSelId(i.id)} className={`cursor-pointer ${sel?.id === i.id ? 'bg-linea-2' : 'hover:bg-linea-2/60'}`}>
                    <td><b>#{i.id}</b> {i.nombre}</td>
                    <td className="tnum whitespace-nowrap">{num(i.estado?.valor)} <Semaforo s={i.estado?.semaforo} corto /></td>
                    <td className="tnum whitespace-nowrap">{num(u[2])} <span className="text-tinta-3">({num(u[1])}–{num(u[3])})</span></td>
                    <td className={`tnum ${(p.prob_rojo_3m ?? 0) >= 0.5 ? 'font-semibold text-rojo' : ''}`}>{pct(p.prob_rojo_3m)}</td>
                    <td className="text-xs">{METODO[p.metodo]}{p.mase != null && <span className="text-tinta-3"> · MASE {num(p.mase, 2)}</span>}</td>
                  </tr>
                )
              })}
            </Tabla>
          ) : <p className="m-0 text-[13px] text-tinta-2">Esta pestaña no tiene indicadores con serie suficiente para pronosticar.</p>}
          {delPlan.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-linea-2 pt-3 text-xs text-tinta-2">
              <span className="font-medium text-tinta">No se pronostican (dependen del plan o de una evaluación):</span>
              {delPlan.map((i) => <span key={i.id}>○ #{i.id} {i.nombre}{i.pronostico?.motivo && ` — ${i.pronostico.motivo}`}</span>)}
            </div>
          )}
        </Tarjeta>
        {sel && (
          <Tarjeta titulo={`#${sel.id} ${sel.nombre}`} descripcion={`${METODO[sel.pronostico!.metodo]} · responsable ${sel.responsable}`} etiqueta="Pronóstico"
            pie="Línea sólida: historia. Discontinua: pronóstico más probable. Banda: 8 de cada 10 futuros.">
            <SerieConPronostico i={sel} />
          </Tarjeta>
        )}
      </div>
    </div>
  )
}
