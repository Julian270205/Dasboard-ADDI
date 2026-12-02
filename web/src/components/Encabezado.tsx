import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { ApiError, api, enviar } from '../lib/api'
import { tieneRol, usePerfil, useSalir } from '../lib/auth'
import { useTema } from '../lib/tema'
import { PERSPECTIVAS, cuenta, pendientes, principales, useTablero } from '../lib/tablero'
import { textoN8n, type EstadoN8n, type PropuestaDetalle, type Tablero, type Vista } from '../lib/tipos'
import DialogoExportar from './DialogoExportar'
import { SelectorMes, mesesEntre } from './SelectorMes'
import { SEMAFORO } from './ui'

const PESTANAS = [
  { a: '/', texto: 'General' }, { a: '/estrategia', texto: 'Estrategia de TI' }, { a: '/datos', texto: 'Datos' },
  { a: '/seguridad', texto: 'Seguridad' }, { a: '/ia', texto: 'IA' }, { a: '/operacion', texto: 'Operación' }, { a: '/cobit', texto: 'COBIT' },
  { a: '/simulador', texto: 'Simulador' },
]

/**
 * La barra superior: lo primero que ve el CIO. Arriba la identidad y los controles; abajo las pestañas; en la barra
 * de estado el selector de corte (una sola fecha para toda la pantalla), la vigencia del dato y los contadores. El borde inferior es el "pulso": la proporción de
 * indicadores en rojo, ámbar, verde y sin dato, de un vistazo y en cualquier pestaña.
 */
export default function Encabezado({ aviso }: { aviso: (t: { ok: boolean; texto: string }) => void }) {
  const { D, filtros, setFiltros, setVista, cargando } = useTablero()
  const { data: yo } = usePerfil()
  const salir = useSalir()
  const qc = useQueryClient()
  const esAdmin = tieneRol(yo, 'admin'), esAprobador = tieneRol(yo, 'aprobador')
  const P = principales(D)
  const c = D.config
  const n = { rojo: cuenta(P, 'rojo'), amarillo: cuenta(P, 'amarillo'), verde: cuenta(P, 'verde'), gris: cuenta(P, 'gris'), base: cuenta(P, 'base') }
  const total = P.length || 1
  const dias = Math.floor((new Date(D.consultado).getTime() - new Date(D.generado).getTime()) / 864e5)
  const viejo = dias > Number(c.dias_vigencia ?? 45)
  const mias = useQuery({ queryKey: ['aprobaciones'], queryFn: () => api<{ pendientes: PropuestaDetalle[] }>('/aprobaciones'), enabled: esAprobador })
  const porDecidir = mias.data?.pendientes.filter((p) => p.puede_decidir).length ?? 0
  const n8n = useQuery({ queryKey: ['admin', 'n8n'], queryFn: () => api<EstadoN8n>('/admin/n8n'), enabled: esAdmin, refetchInterval: 60_000 })
  const estadoN8n = textoN8n(n8n.data)
  const [exportar, setExportar] = useState(false)

  const reloj = useMutation({
    mutationFn: (accion: 'avanzar' | 'reiniciar') => enviar<{ ok: boolean; mensaje: string; ya_hecho?: boolean }>(`/admin/reloj/${accion}`),
    onSuccess: (r) => { aviso({ ok: r.ok, texto: r.ya_hecho ? 'Ese mes ya se había avanzado.' : r.mensaje }); qc.invalidateQueries() },
    onError: (e) => aviso({ ok: false, texto: e instanceof ApiError ? e.message : 'No se pudo mover el reloj.' }),
  })

  // Pestaña activa: fondo acento-suave, texto acento y línea inferior de 3px; las inactivas guardan el mismo borde, transparente
  const pestana = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 items-center gap-2 whitespace-nowrap rounded-t-control border-b-[3px] px-3 text-[14px] no-underline transition-colors ${
      isActive ? 'border-acento bg-acento-suave font-semibold text-acento' : 'border-transparent text-tinta-2 hover:bg-lienzo hover:text-tinta'}`
  // «Mis aprobaciones»: chip de turno (durazno) para que se note que hay algo esperando a la persona
  const turno = ({ isActive }: { isActive: boolean }) =>
    `my-1.5 flex min-h-9 items-center gap-2 whitespace-nowrap rounded-control border-b-[3px] bg-turno px-3 text-[13.5px] font-semibold text-turno-tinta no-underline ${
      isActive ? 'border-turno-tinta' : 'border-transparent hover:brightness-95'}`

  return (
    <>
    <header className="no-imprimir sticky top-0 z-30 border-b border-linea bg-papel">
      <div className="mx-auto flex max-w-[1440px] flex-col px-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <Marca />
            <div className="flex flex-col leading-tight">
              <span className="cifra text-[17px] font-semibold tracking-tight">{c.empresa ?? 'Addi'} <span className="font-sans text-[16px] font-normal text-tinta-2">Dashboard estratégico de TI</span></span>
              <span className="text-xs text-tinta-3">{c.periodo_plan}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Buscador />
            <Selector etiqueta="Perspectiva" valor={filtros.perspectiva} opciones={[...PERSPECTIVAS]} todos="Todas las perspectivas"
              cambiar={(v) => setFiltros({ ...filtros, perspectiva: v })} />
            <Selector etiqueta="Tipo de dato" valor={filtros.etiqueta} opciones={['Real', 'Estimado', 'Simulado']} todos="Todo tipo de dato"
              cambiar={(v) => setFiltros({ ...filtros, etiqueta: v })} />
            {esAdmin && (
              <div className="flex items-center gap-1">
                <button type="button" disabled={reloj.isPending} onClick={() => reloj.mutate('avanzar')} title="Avanza un mes el reloj simulado: alertas, propuestas y correos del corte nuevo"
                  className="min-h-9 rounded-control bg-acento px-3.5 text-[13px] font-semibold text-sobre-fuerte hover:bg-acento-fuerte disabled:opacity-60">Avanzar un mes</button>
                <button type="button" disabled={reloj.isPending} onClick={() => window.confirm('¿Volver al corte inicial? Los niveles aprobados quedan en el histórico.') && reloj.mutate('reiniciar')}
                  className="min-h-9 rounded-control px-2.5 text-[13px] text-tinta-2 hover:text-tinta disabled:opacity-60">Reiniciar</button>
              </div>
            )}
            <button type="button" onClick={() => setExportar(true)} title="Exportar una o varias pestañas a PDF"
              className="min-h-9 rounded-control bg-acento px-3.5 text-[13px] font-semibold text-sobre-fuerte hover:bg-acento-fuerte">Exportar</button>
            <BotonTema />
            <Usuario nombre={yo?.nombre} roles={yo?.roles ?? []} salir={salir} />
          </div>
        </div>

        <nav aria-label="Pestañas del tablero" className="-mx-3 flex items-end overflow-x-auto">
          {PESTANAS.map((p) => (
            <NavLink key={p.a} to={p.a} end={p.a === '/'} className={pestana}>
              {p.texto}
              {p.a === '/cobit' && pendientes(D).length > 0 && <Insignia n={pendientes(D).length} titulo="cambios de nivel por aprobar" />}
            </NavLink>
          ))}
          <span className="flex-1" />
          {esAprobador && (
            <NavLink to="/aprobaciones" className={turno}>Mis aprobaciones{porDecidir > 0 && <Insignia n={porDecidir} titulo="esperan tu decisión" fuerte />}</NavLink>
          )}
        </nav>
      </div>
      <div className="border-t border-linea bg-lienzo/60">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2 text-[12.5px] text-tinta-2 sm:px-8">
          <SelectorVista cambiar={setVista} cortes={D.cortes} cargando={cargando} />
          <span className={viejo ? 'text-rojo' : ''} title={c.documento_fuente}>
            {viejo ? 'Datos desactualizados' : 'Datos al día'}: generados hace {dias} {dias === 1 ? 'día' : 'días'}, parámetros {c.version_parametros}
          </span>
          {c.pausado === 'si' && <span className="rounded-control bg-riesgo-fondo px-2 py-0.5 text-xs font-semibold text-ambar">Reloj en pausa</span>}
          {esAdmin && (
            <NavLink to="/admin#n8n" className={`no-underline ${estadoN8n.ok ? 'text-tinta-2' : 'font-semibold text-rojo'}`} title="Estado de la automatización (ver Administración)">
              <span aria-hidden="true" className={estadoN8n.ok ? 'text-verde' : 'text-rojo'}>{estadoN8n.ok ? '● ' : '■ '}</span>{estadoN8n.texto}
            </NavLink>
          )}
          <span className="ml-auto flex items-center gap-3" aria-label="Indicadores por estado">
            {(['rojo', 'amarillo', 'verde', 'base'] as const).filter((s) => s !== 'base' || n.base > 0).map((s) => (
              <span key={s} className="flex items-center gap-1" title={`${n[s]} ${SEMAFORO[s].texto.toLowerCase()} de ${total}`}>
                <span aria-hidden="true" className={SEMAFORO[s].color}>{SEMAFORO[s].forma}</span>
                <span className="cifra font-semibold text-tinta">{n[s]}</span>
                <span className="hidden lg:inline">{SEMAFORO[s].texto.toLowerCase()}</span>
              </span>
            ))}
          </span>
        </div>
      </div>
    </header>
    {exportar && <DialogoExportar cerrar={() => setExportar(false)} />}
    </>
  )
}

/** Sol o luna: alterna entre modo claro y oscuro y guarda la elección. */
function BotonTema() {
  const { tema, alternar } = useTema()
  const oscuro = tema === 'oscuro'
  return (
    <button type="button" onClick={alternar} aria-label={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} title={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      className="flex size-10 items-center justify-center rounded-control border border-linea bg-papel text-tinta-2 hover:border-tinta-3 hover:text-tinta">
      {oscuro ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  )
}

function Marca() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-acento" />
      <rect x="8" y="17" width="4" height="7" rx="1" className="fill-sobre-fuerte" fillOpacity=".55" /><rect x="14" y="12" width="4" height="12" rx="1" className="fill-sobre-fuerte" fillOpacity=".8" /><rect x="20" y="8" width="4" height="16" rx="1" className="fill-sobre-fuerte" />
    </svg>
  )
}

/**
 * Corte: toda la pantalla (indicadores, plan, riesgos, alertas y pronóstico) queda en un solo mes, de hoy (corte
 * operativo) a dic 2030. El mes de hoy viaja como 'hoy' para que siga al reloj cuando avance.
 */
function SelectorVista({ cambiar, cortes, cargando }: { cambiar: (v: Vista) => void; cortes: Tablero['cortes']; cargando: boolean }) {
  const opciones = mesesEntre(cortes.hoy, cortes.hasta)
  const valor = opciones.includes(cortes.vigente) ? cortes.vigente : cortes.hoy
  return (
    <span className="flex items-center gap-2" title="Toda la pantalla queda en el mes elegido, de hoy a dic 2030">
      <span>Corte</span>
      <SelectorMes compacto id="corte" opciones={opciones} valor={valor} marca={{ mes: cortes.hoy, texto: 'hoy' }}
        cambiar={(v) => cambiar(v === cortes.hoy ? 'hoy' : (v as Vista))} />
      {cargando && <span className="text-xs text-tinta-3">actualizando…</span>}
    </span>
  )
}

function Insignia({ n, titulo, fuerte = false }: { n: number; titulo: string; fuerte?: boolean }) {
  return <span title={`${n} ${titulo}`} className={`cifra rounded-control px-2 text-xs font-semibold ${fuerte ? 'bg-durazno text-sobre-durazno' : 'bg-papel text-tinta-2 ring-1 ring-linea'}`}>{n}</span>
}

function Selector({ etiqueta, valor, opciones, todos, cambiar }: { etiqueta: string; valor: string; opciones: string[]; todos: string; cambiar: (v: string) => void }) {
  return (
    <label className="relative">
      <span className="sr-only">{etiqueta}</span>
      <select value={valor} onChange={(e) => cambiar(e.target.value)}
        className={`min-h-9 rounded-control border bg-papel px-2.5 text-[13px] ${valor ? 'border-acento text-acento' : 'border-linea text-tinta-2 hover:border-tinta-3'}`}>
        <option value="">{todos}</option>
        {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  )
}

function Buscador() {
  const { D, abrirIndicador } = useTablero()
  const [q, setQ] = useState('')
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLInputElement>(null)
  const resultados = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s.length < 2) return []
    return D.indicadores.filter((i) => i.principal && (i.nombre.toLowerCase().includes(s) || i.responsable.toLowerCase().includes(s) || i.id.toLowerCase() === s)).slice(0, 10)
  }, [q, D])
  return (
    <div className="relative">
      <label className="sr-only" htmlFor="buscar">Buscar indicador o responsable</label>
      <input id="buscar" ref={caja} type="search" value={q} placeholder="Buscar indicador o responsable" autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setAbierto(true) }} onBlur={() => setTimeout(() => setAbierto(false), 150)}
        className="min-h-9 w-60 rounded-control border border-linea bg-lienzo px-3 text-[13px] text-tinta placeholder:text-tinta-3 focus:border-acento focus:bg-papel" />
      {abierto && q.trim().length >= 2 && (
        <div className="absolute right-0 top-11 z-40 max-h-80 w-80 overflow-y-auto rounded-tarjeta border border-linea bg-papel p-1 text-tinta shadow-flotante">
          {resultados.length === 0 && <p className="m-0 px-3 py-2 text-sm text-tinta-2">Ningún indicador con «{q}».</p>}
          {resultados.map((i) => (
            <button key={i.id} type="button" onMouseDown={() => { abrirIndicador(i.id); setQ(''); setAbierto(false) }}
              className="flex w-full flex-col items-start rounded-control px-3 py-2 text-left hover:bg-lienzo">
              <span className="text-[13px] font-medium">{i.nombre}</span>
              <span className="text-xs text-tinta-2">{i.responsable}, pestaña {i.pestana === 'Estrategia' ? 'Estrategia de TI' : i.pestana}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Usuario({ nombre, roles, salir }: { nombre?: string; roles: string[]; salir: () => void }) {
  const navegar = useNavigate()
  const ROL: Record<string, string> = { lector: 'Lector', aprobador: 'Aprobador', admin: 'Administrador' }
  const principal = roles.includes('admin') ? 'admin' : roles.includes('aprobador') ? 'aprobador' : 'lector'
  return (
    <details className="relative">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-control px-2 text-[13px] text-tinta-2 hover:text-tinta">
        <span className="flex size-7 items-center justify-center rounded-full bg-acento-suave text-xs font-semibold text-acento">{(nombre ?? '?').slice(0, 1)}</span>
        <span className="hidden max-w-36 truncate md:inline">{nombre}</span>
      </summary>
      <div className="absolute right-0 top-11 z-40 flex w-56 flex-col gap-1 rounded-tarjeta border border-linea bg-papel p-2 text-tinta shadow-flotante">
        <span className="px-2 pt-1 text-[13px] font-medium">{nombre}</span>
        <span className="px-2 pb-1 text-xs text-tinta-2">{ROL[principal]}</span>
        {roles.includes('admin') && (
          <Link to="/admin" onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}
            className="rounded-control px-2 py-2 text-left text-[13px] text-tinta no-underline hover:bg-lienzo">Administración</Link>
        )}
        <button type="button" onClick={() => navegar('/cuenta')} className="rounded-control px-2 py-2 text-left text-[13px] hover:bg-lienzo">Cambiar contraseña</button>
        <button type="button" onClick={salir} className="rounded-control px-2 py-2 text-left text-[13px] hover:bg-lienzo">Cerrar sesión</button>
      </div>
    </details>
  )
}
