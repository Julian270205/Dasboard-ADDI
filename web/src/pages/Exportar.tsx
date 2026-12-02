// Exportación a PDF: arma una página de impresión con las pestañas elegidas, una tras otra, sin depender de qué
// tarjetas tenga abiertas el lector. /exportar?p=general,datos&nivel=completo|resumen&vista=hoy|escenario|AAAA-MM
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ModoExportar, type Exportacion } from '../components/Profundidad'
import { Cargando, EtiquetaDato, Semaforo } from '../components/ui'
import { mes, num } from '../lib/formato'
import { usePerfilLectura } from '../lib/perfil'
import { ProveedorTablero, principales, useTablero, useTableroQuery } from '../lib/tablero'
import { useForzarClaro } from '../lib/tema'
import type { Vista } from '../lib/tipos'
import Cobit from './Cobit'
import Estrategia from './Estrategia'
import General from './General'
import Simulador from './Simulador'
import { Datos, IA, Operacion, Seguridad } from './Temas'

export const PAGINAS: { id: string; texto: string; C: ComponentType }[] = [
  { id: 'general', texto: 'General', C: General },
  { id: 'estrategia', texto: 'Estrategia de TI', C: Estrategia },
  { id: 'datos', texto: 'Datos', C: Datos },
  { id: 'seguridad', texto: 'Seguridad', C: Seguridad },
  { id: 'ia', texto: 'IA', C: IA },
  { id: 'operacion', texto: 'Operación', C: Operacion },
  { id: 'cobit', texto: 'COBIT', C: Cobit },
  { id: 'simulador', texto: 'Simulador', C: Simulador },
]

export default function Exportar() {
  useForzarClaro()   // el PDF sale siempre en modo claro
  const [params] = useSearchParams()
  const pv = params.get('vista') ?? 'hoy'
  const vista = (pv === 'hoy' || pv === 'escenario' || /^\d{4}-\d{2}$/.test(pv) ? pv : 'hoy') as Vista
  const nivel: Exclude<Exportacion, false> = params.get('nivel') === 'resumen' ? 'resumen' : 'completo'
  const ids = (params.get('p') ?? 'general').split(',')
  const paginas = PAGINAS.filter((p) => ids.includes(p.id))
  const q = useTableroQuery(vista)
  const impreso = useRef(false)
  const [listo, setListo] = useState(false)
  useEffect(() => {
    if (!q.data || impreso.current) return
    const t = setTimeout(() => { setListo(true); impreso.current = true; window.print() }, 1800)   // deja que las gráficas terminen de dibujarse
    return () => clearTimeout(t)
  }, [q.data])
  if (q.isLoading || !q.data) return <Cargando texto="Preparando la exportación…" />

  return (
    <ProveedorTablero D={q.data} setVista={() => undefined}>
      <ModoExportar.Provider value={nivel}>
        <div className="no-imprimir sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-linea bg-papel px-6 py-3 text-[13px]">
          <b>Exportación</b>
          <span className="text-tinta-2">{paginas.map((p) => p.texto).join(', ')} · {nivel === 'completo' ? 'completo (todo desplegado)' : 'resumen (solo lo crítico)'}</span>
          <span className="flex-1" />
          {!listo && <span className="text-tinta-3">Dibujando las gráficas…</span>}
          <button type="button" onClick={() => window.print()} className="min-h-9 rounded-control bg-acento px-3.5 font-semibold text-sobre-fuerte hover:bg-acento-fuerte">Imprimir o guardar como PDF</button>
          <Link to="/" className="rounded-control px-2.5 py-1.5 text-tinta-2 no-underline hover:text-tinta">Volver al tablero</Link>
        </div>
        <main className="mx-auto flex max-w-[1200px] flex-col gap-10 px-6 py-8 print:max-w-none print:px-0 print:py-0">
          <Portada paginas={paginas.map((p) => p.texto)} nivel={nivel} />
          {paginas.map(({ id, C }) => <div key={id} className="salto-pagina flex flex-col gap-8"><C /></div>)}
          {nivel === 'completo' && <Anexo />}
        </main>
      </ModoExportar.Provider>
    </ProveedorTablero>
  )
}

function Portada({ paginas, nivel }: { paginas: string[]; nivel: string }) {
  const { D } = useTablero()
  const { config } = usePerfilLectura()
  const P = principales(D)
  return (
    <section className="flex flex-col gap-4 border-b border-linea pb-8">
      <span className="text-[13px] text-tinta-2">{D.config.empresa ?? 'Addi'} · Dashboard estratégico de TI · Equipo Nexus</span>
      <h1 className="m-0 text-[30px] font-semibold tracking-tight">Informe del tablero al corte de {mes(D.cortes.vigente, true)}</h1>
      <dl className="m-0 grid max-w-3xl grid-cols-[160px_1fr] gap-x-4 gap-y-1.5 text-[13.5px]">
        <dt className="text-tinta-2">Corte</dt><dd className="m-0">{mes(D.cortes.vigente, true)}{D.cortes.vigente === D.cortes.hoy ? ' (hoy)' : ''}</dd>
        <dt className="text-tinta-2">Pestañas</dt><dd className="m-0">{paginas.join(', ')}</dd>
        <dt className="text-tinta-2">Nivel</dt><dd className="m-0">{nivel === 'completo' ? 'Completo: todas las secciones desplegadas y anexo de fichas en rojo' : 'Resumen: solo lo crítico de cada sección'}</dd>
        <dt className="text-tinta-2">Generado por</dt><dd className="m-0">{config.nombre} · {new Date().toLocaleString('es-CO')}</dd>
        <dt className="text-tinta-2">Estado</dt><dd className="m-0">{P.filter((i) => i.estado?.semaforo === 'verde').length} en meta, {P.filter((i) => i.estado?.semaforo === 'amarillo').length} en riesgo y {P.filter((i) => i.estado?.semaforo === 'rojo').length} fuera de meta, de {P.length} indicadores</dd>
      </dl>
      <p className="m-0 max-w-3xl text-xs text-tinta-2">
        Etiquetas del dato: <EtiquetaDato e="Real" /> hecho público o BD del BSC · <EtiquetaDato e="Estimado" /> regla escrita del equipo · <EtiquetaDato e="Simulado" /> motor con semilla fija · <EtiquetaDato e="Pronóstico" /> calculado con la historia hasta el corte.
      </p>
    </section>
  )
}

/** Anexo del nivel completo: la ficha de cada indicador en rojo (lo que en pantalla vive en el panel de detalle). */
function Anexo() {
  const { D } = useTablero()
  const rojos = principales(D).filter((i) => i.estado?.semaforo === 'rojo')
  return (
    <section className="salto-pagina flex flex-col gap-4">
      <h1 className="m-0 text-[24px] font-semibold tracking-tight">Anexo · fichas de los indicadores en rojo</h1>
      {rojos.length === 0 && <p className="m-0 text-sm text-tinta-2">No hay indicadores en rojo en este corte.</p>}
      {rojos.map((i) => {
        const acciones = (i.acciones ?? []).map((c) => D.plan.find((a) => a.codigo === c)).filter(Boolean)
        return (
          <article key={i.id} className="no-cortar flex flex-col gap-2 rounded-tarjeta border border-linea bg-papel p-4 text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="m-0 text-[15px] font-semibold">{i.id} · {i.nombre}</h2>
              <span className="flex items-center gap-2"><Semaforo s={i.estado?.semaforo} /><EtiquetaDato e={i.estado?.etiqueta} /></span>
            </div>
            <p className="m-0"><b className="cifra">{num(i.estado?.valor)} {i.unidad}</b> frente a la meta {num(i.estado?.meta)} · {i.responsable}</p>
            <dl className="m-0 grid grid-cols-[120px_1fr] gap-x-3 gap-y-1">
              <dt className="text-tinta-2">Qué mide</dt><dd className="m-0">{i.que_mide}</dd>
              <dt className="text-tinta-2">Cómo se calcula</dt><dd className="m-0">{i.formula}</dd>
              <dt className="text-tinta-2">Fuente</dt><dd className="m-0">{i.fuente}</dd>
              <dt className="text-tinta-2">Acciones</dt><dd className="m-0">{acciones.length ? acciones.map((a) => `${a!.codigo} ${a!.accion} (${a!.fase.toLowerCase()})`).join('; ') : 'ninguna ligada'}</dd>
              <dt className="text-tinta-2">COBIT</dt><dd className="m-0">{(i.cobit ?? []).join(', ') || '—'}</dd>
            </dl>
          </article>
        )
      })}
    </section>
  )
}
