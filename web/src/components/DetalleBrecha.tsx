// Panel lateral de una brecha: área DAMA, pilar de IA, objetivo COBIT, riesgo o acción del plan.
// Se abre con ?det=tipo:id (enlace compartible). Los indicadores siguen con su propio panel (?ind=).
import { useEffect, useRef, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { mes, num } from '../lib/formato'
import { DOMINIOS, NIVELES, useSimuladorQuery, useTablero, type TipoDetalle } from '../lib/tablero'
import type { Accion } from '../lib/tipos'
import { Barra, Dato, EtiquetaDato, EvidenciaChip, Semaforo } from './ui'

const TITULO: Record<TipoDetalle, string> = { area: 'Área DAMA-DMBOK2', pilar: 'Pilar de gobernanza de IA', cobit: 'Objetivo COBIT 2019', riesgo: 'Riesgo de TI', accion: 'Acción del plan' }

export default function DetalleBrecha() {
  const [params, setParams] = useSearchParams()
  const det = params.get('det')
  const cerrarRef = useRef<HTMLButtonElement>(null)
  const [tipo, ...resto] = (det ?? '').split(':')
  const id = resto.join(':')
  useEffect(() => { if (det) cerrarRef.current?.focus() }, [det])
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })
  if (!det || !(tipo in TITULO)) return null
  function cerrar() { setParams((p) => { p.delete('det'); return p }) }
  const Cuerpo = { area: Area, pilar: Pilar, cobit: Cobit, riesgo: Riesgo, accion: AccionPlan }[tipo as TipoDetalle]
  return (
    <div className="no-imprimir fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="titulo-brecha">
      <button type="button" aria-label="Cerrar detalle" onClick={cerrar} className="absolute inset-0 cursor-default bg-tinta/25" />
      <aside className="panel-entra relative flex h-full w-full max-w-[600px] flex-col gap-5 overflow-y-auto bg-papel p-6 shadow-[-12px_0_32px_rgba(16,32,51,0.12)]">
        <div className="flex items-start justify-between gap-3">
          <span className="text-xs text-tinta-2">{TITULO[tipo as TipoDetalle]}</span>
          <button ref={cerrarRef} type="button" onClick={cerrar} aria-label="Cerrar detalle" className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-linea hover:border-tinta-3">✕</button>
        </div>
        <Cuerpo id={id} />
      </aside>
    </div>
  )
}

function Titulo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return <div className="-mt-3 flex flex-col gap-1"><h2 id="titulo-brecha" className="m-0 text-xl font-semibold leading-snug">{children}</h2>{sub && <span className="text-[13px] text-tinta-2">{sub}</span>}</div>
}
function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <div className="flex flex-col gap-1.5 text-[13px]"><h3 className="m-0 text-sm font-semibold">{titulo}</h3>{children}</div>
}
function Nada({ children }: { children: ReactNode }) { return <span className="text-tinta-2">{children}</span> }
function NoEncontrado() { return <p className="m-0 text-sm text-tinta-2">No encontré ese elemento en el corte actual.</p> }

/** Enlace a otra brecha o a un indicador dentro del panel. */
function Enlace({ tipo, id, children }: { tipo: TipoDetalle | 'ind'; id: string; children: ReactNode }) {
  const { abrirIndicador, abrirDetalle } = useTablero()
  return <button type="button" onClick={() => (tipo === 'ind' ? abrirIndicador(id) : abrirDetalle(tipo, id))} className="text-left text-acento hover:underline">{children}</button>
}

function FilaAccion({ a }: { a: Accion }) {
  const color = a.fase === 'Terminada' ? 'text-verde' : a.fase === 'En curso' ? 'text-acento' : 'text-tinta-2'
  return (
    <div className="flex items-baseline gap-2">
      <Enlace tipo="accion" id={a.codigo}><b>{a.codigo}</b></Enlace>
      <span className="min-w-0 flex-1">{a.accion}{a.nueva && <span className="ml-1 rounded border border-dashed border-acento px-1 text-[10px] text-acento">nueva</span>}</span>
      <span className={`shrink-0 text-xs ${color}`}>{a.fase} · {mes(a.fin)}</span>
    </div>
  )
}

function Area({ id }: { id: string }) {
  const { D, IND } = useTablero()
  const sim = useSimuladorQuery()
  const E = D.evaluaciones.dmma
  const a = E.areas.find((x) => x.area === id)
  if (!a) return <NoEncontrado />
  const crit = (sim.data?.dmma.criterios ?? []).filter((c) => c.area === id)
  const codigos = [...new Set(crit.flatMap((c) => c.acciones))]
  const acciones = codigos.map((c) => D.plan.find((p) => p.codigo === c)).filter(Boolean) as Accion[]
  const cierre = acciones.reduce<string | null>((m, x) => (x.fin && (!m || x.fin > m) ? x.fin : m), null)
  const brecha = a.objetivo - a.al_corte
  return (
    <>
      <Titulo sub={`Peso ${num(100 * a.peso, 0)} % en el puntaje DMMA · ${a.criterios} criterios`}>{a.area}</Titulo>
      <div className="grid grid-cols-3 gap-4">
        <Dato nombre="Línea base" valor={num(a.base, 2)} nota={`Evaluación ${mes(E.fecha)}`} />
        <Dato nombre="Al corte" valor={num(a.al_corte, 2)} nota={`Corte ${mes(D.evaluaciones.corte)}`} />
        <Dato nombre="Objetivo" valor={num(a.objetivo, 2)} nota={brecha > 0 ? `Brecha ${num(brecha, 2)}` : 'Alcanzado'} />
      </div>
      <Barra valor={a.al_corte} max={5} meta={a.objetivo} etiqueta={`${a.area}: ${num(a.al_corte, 2)} de 5, objetivo ${num(a.objetivo, 2)}`} />
      <p className="m-0 text-[13px]">{brecha <= 0 ? 'El área ya está en su objetivo.' : cierre
        ? <>Si el plan se cumple, cierra su brecha en la evaluación siguiente a <b>{mes(cierre)}</b>, cuando termina la última acción que la cubre.</>
        : 'Ningún criterio del área tiene acción: es una brecha que el plan no cubre.'}</p>
      <Bloque titulo="Criterios y lo que suman al puntaje">
        {crit.length ? crit.map((c) => (
          <div key={c.id} className="flex items-baseline gap-2"><b className="w-16 shrink-0">{c.id}</b><span className="cifra w-16 shrink-0">+{num(c.ganancia, 3)}</span>
            <span className="text-tinta-2">{c.acciones.join(', ') || 'sin acción'}</span></div>
        )) : <Nada>Cargando criterios…</Nada>}
      </Bloque>
      <Bloque titulo="Acciones del plan que la cierran">{acciones.length ? acciones.map((x) => <FilaAccion key={x.codigo} a={x} />) : <Nada>Ninguna</Nada>}</Bloque>
      <Bloque titulo="Indicadores">
        <span className="flex items-center gap-2"><Semaforo s={IND['19']?.estado?.semaforo} corto /><Enlace tipo="ind" id="19">#19 Madurez de gobierno de datos (DMMA)</Enlace></span>
      </Bloque>
      <p className="m-0 text-xs text-tinta-3">Fuente: Matriz DMMA DAMA-DMBOK2. Equivalencias criterio ↔ acción del plan: propuesta del equipo, por confirmar. <EtiquetaDato e="Estimado" /></p>
    </>
  )
}

function Pilar({ id }: { id: string }) {
  const { D, IND } = useTablero()
  const E = D.evaluaciones.ia
  const p = E.pilares.find((x) => x.pilar === id)
  if (!p) return <NoEncontrado />
  const acciones = E.acciones.map((x) => ({ ...x, a: D.plan.find((q) => q.codigo === x.accion) }))
  return (
    <>
      <Titulo sub={`${p.preguntas} preguntas de la evaluación de gobernanza de IA (${mes(E.fecha)})`}>{p.pilar}</Titulo>
      <div className="grid grid-cols-3 gap-4">
        <Dato nombre="Línea base" valor={`${num(p.base_pct, 0)} %`} />
        <Dato nombre="Al corte" valor={`${num(p.al_corte_pct, 0)} %`} />
        <Dato nombre="Franja meta" valor="41–60 %" nota="Intermedio, sep 2028" />
      </div>
      <Barra valor={p.al_corte_pct} max={100} meta={60} etiqueta={`${p.pilar}: ${num(p.al_corte_pct, 0)} %`} />
      <Bloque titulo="Acciones que suben preguntas de IA">
        {acciones.map((x) => (
          <div key={x.accion} className="flex items-baseline gap-2"><Enlace tipo="accion" id={x.accion}><b>{x.accion}</b></Enlace>
            <span className="min-w-0 flex-1">{x.a?.accion}</span><span className="shrink-0 text-xs text-tinta-2">preguntas {x.preguntas} · {mes(x.fin)}</span></div>
        ))}
      </Bloque>
      <Bloque titulo="Indicadores">
        {['38', 'PI2.1'].filter((i) => IND[i]).map((i) => <span key={i} className="flex items-center gap-2"><Semaforo s={IND[i].estado?.semaforo} corto /><Enlace tipo="ind" id={i}>{IND[i].nombre}</Enlace></span>)}
      </Bloque>
      <p className="m-0 text-xs text-tinta-3">La agrupación de preguntas por pilar es aproximada por el equipo: el informe solo trae la gráfica. <EtiquetaDato e="Estimado" /></p>
    </>
  )
}

function Cobit({ id }: { id: string }) {
  const { D, COB, IND } = useTablero()
  const c = COB[id]
  if (!c) return <NoEncontrado />
  const riesgos = (c.riesgos ?? []).map((r) => D.riesgos.find((x) => x.id === r)).filter(Boolean)
  const acciones = (c.acciones ?? []).map((a) => D.plan.find((p) => p.codigo === a)).filter(Boolean) as Accion[]
  const pend = D.propuestas.filter((p) => p.objetivo === c.codigo && p.estado === 'pendiente')
  return (
    <>
      <Titulo sub={`${DOMINIOS[c.dominio]}${c.codigo_control && c.codigo_control !== c.codigo ? `; figura como ${c.codigo_control} en el Diagnóstico de Control` : ''}`}>{c.codigo} {c.nombre}</Titulo>
      <div className="flex items-center gap-2"><EvidenciaChip e={c.etiqueta_evidencia} /><EtiquetaDato e={c.etiqueta_dato} /></div>
      <div className="grid grid-cols-2 gap-4">
        <Dato nombre="Nivel vigente" valor={c.nivel ?? 'Sin evaluar'} nota={c.nivel != null ? `${NIVELES[c.nivel]}, versión ${c.version}` : undefined} />
        <Dato nombre="Nivel objetivo" valor={c.nivel_objetivo} nota={c.nivel != null ? `Brecha ${Math.max(0, c.nivel_objetivo - c.nivel)}` : 'S5, según importancia'} />
        <Dato nombre="Importancia y desempeño" valor={`${c.importancia} y ${c.desempeno}`} nota="1 a 5; desempeño 1 = muy bien" />
        <Dato nombre="Responsable" valor={<span className="text-[15px]">{c.responsable || 'No se sabe'}</span>} nota={`${c.formal ? 'Formal' : 'Sin formalizar'}, ${c.auditado ? 'auditado' : 'sin auditar'}`} />
      </div>
      {c.nivel != null && <Barra valor={c.nivel} max={5} meta={c.nivel_objetivo} etiqueta={`${c.codigo}: nivel ${c.nivel}, objetivo ${c.nivel_objetivo}`} />}
      <p className="m-0 text-[13px] leading-relaxed text-tinta-2">{c.evidencia || c.justificacion}</p>
      {pend.length > 0 && <Bloque titulo="Cambios de nivel por aprobar">{pend.map((p) => <span key={p.id}><b>{p.nivel_actual} → {p.nivel_propuesto}</b> · {p.regla} · aprobador {p.aprobador}</span>)}</Bloque>}
      <Bloque titulo="Acciones del plan">{acciones.length ? acciones.map((a) => <FilaAccion key={a.codigo} a={a} />)
        : <span className={c.nivel === 1 ? 'font-semibold text-rojo' : 'text-tinta-2'}>{c.nivel === 1 ? '■ Nivel 1 sin ninguna acción: brecha que el plan no cubre' : 'Ninguna ligada'}</span>}</Bloque>
      <Bloque titulo="Indicadores que lo sustentan">{(c.indicadores ?? []).length ? c.indicadores!.map((i) => (
        <span key={i} className="flex items-center gap-2"><Semaforo s={IND[i]?.estado?.semaforo} corto /><Enlace tipo="ind" id={i}>{IND[i]?.nombre ?? i}</Enlace></span>)) : <Nada>Ninguno ligado</Nada>}</Bloque>
      <Bloque titulo="Riesgos que mitiga">{riesgos.length ? riesgos.map((r) => (
        <span key={r!.id}><Enlace tipo="riesgo" id={r!.id}><b>{r!.id}</b></Enlace> {r!.riesgo} <span className="cifra text-tinta-2">({r!.inherente} → {num(r!.residual, 1)})</span></span>)) : <Nada>Ninguno ligado</Nada>}</Bloque>
    </>
  )
}

function Riesgo({ id }: { id: string }) {
  const { D, IND } = useTablero()
  const r = D.riesgos.find((x) => x.id === id)
  if (!r) return <NoEncontrado />
  const acciones = (r.acciones ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((c) => D.plan.find((p) => p.codigo === c)).filter(Boolean) as Accion[]
  return (
    <>
      <Titulo sub={`${r.categoria} · apetito ${r.apetito.toLowerCase()} (severidad máxima ${r.severidad_max})`}>{r.id} {r.riesgo}</Titulo>
      <div className="grid grid-cols-3 gap-4">
        <Dato nombre="Inherente" valor={r.inherente} nota={`Probabilidad ${r.probabilidad} × impacto ${r.impacto}`} />
        <Dato nombre="Residual" valor={num(r.residual, 1)} nota={`Eficacia de controles ${num(100 * r.eficacia, 0)} %`} />
        <Dato nombre="Apetito" valor={<span className={r.fuera_apetito ? 'text-rojo' : 'text-verde'}>{r.fuera_apetito ? '■ Fuera' : '● Dentro'}</span>} nota={`Máximo ${r.severidad_max}`} />
      </div>
      <Barra valor={r.residual} max={9} meta={r.severidad_max} color={r.fuera_apetito ? 'bg-rojo' : 'bg-verde'} etiqueta={`Residual ${num(r.residual, 1)} de 9; apetito ${r.severidad_max}`} />
      <p className="m-0 text-[13px] text-tinta-2">Residual = inherente × (1 − eficacia); la eficacia depende del nivel COBIT de {r.proceso ? <Enlace tipo="cobit" id={r.proceso}>{r.proceso}</Enlace> : "su proceso"}
        {r.nivel_proceso != null ? ` (nivel ${r.nivel_proceso})` : ' (sin nivel evaluado)'}. Subir ese proceso es lo que baja el residual.</p>
      <Bloque titulo="Mitigación"><span>{r.mitigacion}</span></Bloque>
      <Bloque titulo="Acciones del plan">{acciones.length ? acciones.map((a) => <FilaAccion key={a.codigo} a={a} />) : <span className="font-semibold text-rojo">Sin acción asociada</span>}</Bloque>
      <Bloque titulo="Señal de alerta">{r.senal ? <span className="flex items-center gap-2"><Semaforo s={r.senal_semaforo} corto /><Enlace tipo="ind" id={r.senal}>{IND[r.senal]?.nombre ?? r.senal}</Enlace></span> : <Nada>Sin señal</Nada>}</Bloque>
      <Bloque titulo="Dueño"><span>{r.dueno ?? <b className="text-rojo">Sin dueño</b>}</span></Bloque>
      <p className="m-0 text-xs text-tinta-3">{r.origen} · {r.estado}</p>
    </>
  )
}

function AccionPlan({ id }: { id: string }) {
  const { D, IND, COB } = useTablero()
  const sim = useSimuladorQuery()
  const a = D.plan.find((x) => x.codigo === id)
  if (!a) return <NoEncontrado />
  const cobit = [a.objetivo_cobit, ...(a.cobit_extra ?? [])].filter(Boolean) as string[]
  const riesgos = D.riesgos.filter((r) => (r.acciones ?? '').split(',').map((s) => s.trim()).includes(a.codigo))
  const criterios = (sim.data?.dmma.criterios ?? []).filter((c) => c.acciones.includes(a.codigo))
  const areas = [...new Set(criterios.map((c) => c.area))]
  const ia = D.evaluaciones.ia.acciones.find((x) => x.accion === a.codigo)
  const desvio = a.gasto_plan ? (a.gasto_real / a.gasto_plan - 1) * 100 : 0
  const objetivo = D.objetivos_bsc.find((o) => o.codigo === a.objetivo_bsc)
  return (
    <>
      <Titulo sub={`Ruta ${a.ruta} · responsable ${a.responsable}${a.nueva ? ' · propuesta del equipo, por aprobar' : ''}`}>{a.codigo} {a.accion}</Titulo>
      <div className="grid grid-cols-3 gap-4">
        <Dato nombre="Fechas" valor={<span className="text-[15px]">{a.inicio ? `${mes(a.inicio)} → ${mes(a.fin)}` : 'Sin fechas'}</span>} nota={a.fase} />
        <Dato nombre="Avance" valor={`${num(a.avance, 0)} %`} nota={`Corte ${mes(D.cortes.vigente)}`} />
        <Dato nombre="Gasto vs plan" valor={<span className={desvio > 10 ? 'text-rojo' : ''}>{desvio >= 0 ? '+' : ''}{num(desvio, 1)} %</span>} nota="Alerta sobre 10 %" />
      </div>
      <Barra valor={a.avance} max={100} etiqueta={`Avance ${num(a.avance, 0)} %`} />
      <Bloque titulo="Qué brechas cierra">
        {areas.length > 0 && <span>DMMA: {areas.map((x, k) => <span key={x}>{k ? ', ' : ''}<Enlace tipo="area" id={x}>{x}</Enlace></span>)} ({criterios.length} criterios, +{num(criterios.reduce((s, c) => s + c.ganancia, 0), 3)})</span>}
        {ia && <span>Gobernanza de IA: preguntas {ia.preguntas}</span>}
        {cobit.map((c) => <span key={c}>COBIT: <Enlace tipo="cobit" id={c}>{c}</Enlace> {COB[c]?.nombre}{COB[c]?.nivel != null ? ` (nivel ${COB[c].nivel} → objetivo ${COB[c].nivel_objetivo})` : ''}</span>)}
        {!areas.length && !ia && !cobit.length && <Nada>Ninguna ligada</Nada>}
      </Bloque>
      <Bloque titulo="Riesgos que mitiga">{riesgos.length ? riesgos.map((r) => <span key={r.id}><Enlace tipo="riesgo" id={r.id}><b>{r.id}</b></Enlace> {r.riesgo}</span>) : <Nada>Ninguno</Nada>}</Bloque>
      <Bloque titulo="Indicador y objetivo del BSC">
        {a.indicador && IND[a.indicador] ? <span className="flex items-center gap-2"><Semaforo s={IND[a.indicador].estado?.semaforo} corto /><Enlace tipo="ind" id={a.indicador}>{IND[a.indicador].nombre}</Enlace></span> : <Nada>Sin indicador</Nada>}
        <span>{objetivo ? `${objetivo.codigo} ${objetivo.nombre}` : '—'}</span>
      </Bloque>
      <p className="m-0 text-xs text-tinta-3">{a.origen} · avance y gasto <EtiquetaDato e="Simulado" /></p>
    </>
  )
}
