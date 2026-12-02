"""Pronóstico de los indicadores por pestaña: estadística explicable, solo con numpy.

Para cada indicador y corte se elige el método que menos se equivoca a 3 meses en su propia historia (MASE con
origen móvil) y se simulan 6 meses con una semilla fija:

    ultimo      el último valor se mantiene; la incertidumbre crece con la raíz del horizonte
    estacional  el mismo mes del año anterior (cierres SFC, Black Friday)
    holt        suavizado exponencial con tendencia amortiguada (Holt, phi = 0,9)
    poisson     conteos (incidentes, alertas): Poisson con la media de los últimos 12 meses
    plan        no se pronostica: el indicador cambia por escalones cuando termina una acción del plan
                (se sigue con la trayectoria del plan y el simulador de brechas)

Reglas: solo se usan datos hasta el corte (nunca el futuro del generador); si ningún método le gana al
último valor (MASE >= 1) se usa el último valor; misma semilla = mismo resultado.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from datetime import date

import numpy as np
from sqlalchemy import text
from sqlalchemy.orm import Session

VERSION = "pron-1.1"
H = 6                 # horizonte mínimo; el real va hasta el fin del horizonte del plan (dic 2030)
H_ALERTA = 3          # ventana de la alerta anticipada
N_SIM = 3000
MIN_HISTORIA = 24
PHI = 0.9
REJILLA = (0.1, 0.3, 0.5, 0.7, 0.9)


@dataclass
class Indicador:
    id: str
    unidad: str
    sentido: str
    umbral_rojo: float | None
    rango: tuple[float | None, float | None]
    compromiso: date | None
    reloj: str
    trayectoria: bool
    historia: list[float] = field(default_factory=list)
    periodos: list[date] = field(default_factory=list)
    metas: dict[date, float | None] = field(default_factory=dict)


# ---------------------------------------------------------------- utilidades
def sumar_meses(d: date, n: int) -> date:
    k = d.year * 12 + d.month - 1 + n
    return date(k // 12, k % 12 + 1, 1)


def semilla(maestra: int, ind: str, corte: date) -> int:
    clave = f"{maestra}|pronostico|{ind}|{corte:%Y-%m}".encode()
    return int.from_bytes(hashlib.sha256(clave).digest()[:6], "big")


def mase(y: np.ndarray, f: np.ndarray, real: np.ndarray) -> float:
    escala = np.mean(np.abs(np.diff(y)))
    return float(np.mean(np.abs(real - f)) / max(escala, 1e-9))


def es_conteo(ind: Indicador, y: np.ndarray) -> bool:
    return ind.unidad.startswith("n") and np.allclose(y, np.round(y)) and np.std(y[-MIN_HISTORIA:]) > 1e-9


def por_escalones(y: np.ndarray) -> bool:
    """Pocos valores distintos en dos años: la serie se mueve por hitos, no tiene patrón que pronosticar."""
    return len(np.unique(np.round(y[-MIN_HISTORIA:], 6))) <= 3


# ---------------------------------------------------------------- métodos
def holt_ajuste(y: np.ndarray) -> tuple[float, float, float, float, np.ndarray]:
    """Holt amortiguado: elige alfa y beta por error cuadrático a un paso. Devuelve nivel, tendencia y residuos."""
    mejor = None
    for a in REJILLA:
        for b in REJILLA:
            n, t = y[0], y[1] - y[0]
            res = []
            for v in y[1:]:
                pred = n + PHI * t
                res.append(v - pred)
                n2 = a * v + (1 - a) * pred
                t = b * (n2 - n) + (1 - b) * PHI * t
                n = n2
            sse = float(np.sum(np.square(res)))
            if mejor is None or sse < mejor[0]:
                mejor = (sse, a, b, n, t, np.array(res))
    _, a, b, n, t, res = mejor
    return a, b, n, t, res


def holt_punto(n: float, t: float, h: int) -> np.ndarray:
    return np.array([n + t * sum(PHI ** j for j in range(1, k + 1)) for k in range(1, h + 1)])


def puntual(metodo: str, y: np.ndarray, h: int) -> np.ndarray:
    if metodo == "ultimo":
        return np.repeat(y[-1], h)
    if metodo == "estacional":
        return np.array([y[len(y) - 12 + (k % 12)] for k in range(h)])
    _, _, n, t, _ = holt_ajuste(y)
    return holt_punto(n, t, h)


def elegir_metodo(y: np.ndarray) -> tuple[str, float]:
    """Origen móvil: entrena con y[:o] y mide el error en los 3 meses siguientes, para cada origen desde el mes 24."""
    errores: dict[str, list[float]] = {"ultimo": [], "estacional": [], "holt": []}
    for o in range(MIN_HISTORIA, len(y) - H_ALERTA + 1):
        tr, te = y[:o], y[o:o + H_ALERTA]
        if np.mean(np.abs(np.diff(tr))) < 1e-6:          # tramo plano (antes de que arranque su acción): no sirve de escala
            continue
        for m in errores:
            errores[m].append(mase(tr, puntual(m, tr, H_ALERTA), te))
    if not errores["ultimo"]:
        return "ultimo", float("nan")
    medias = {m: float(np.mean(e)) for m, e in errores.items()}
    mejor = min(medias, key=medias.get)
    if mejor != "ultimo" and medias[mejor] >= 1:      # no le gana al último valor: se queda el último valor
        mejor = "ultimo"
    return mejor, medias[mejor]


def simular(metodo: str, y: np.ndarray, rng: np.random.Generator, h: int = H) -> np.ndarray:
    """Matriz h x N_SIM de trayectorias posibles."""
    if metodo == "poisson":
        return rng.poisson(max(float(np.mean(y[-12:])), 1e-9), (h, N_SIM)).astype(float)
    f = puntual(metodo, y, h)
    if metodo == "ultimo":
        sd = float(np.std(np.diff(y)[-MIN_HISTORIA:]))
        return f[:, None] + rng.normal(0, sd, (h, N_SIM)) * np.sqrt(np.arange(1, h + 1))[:, None]
    if metodo == "estacional":
        sd = float(np.std((y[12:] - y[:-12])[-MIN_HISTORIA:]))
        return f[:, None] + rng.normal(0, sd, (h, N_SIM))
    _, _, _, _, res = holt_ajuste(y)
    sd = float(np.std(res[-MIN_HISTORIA:]))
    crece = np.sqrt(np.cumsum([1] + [PHI ** (2 * k) for k in range(1, h)]))
    return f[:, None] + rng.normal(0, sd, (h, N_SIM)) * crece[:, None]


def rojo(ind: Indicador, v: np.ndarray, meta: float | None, mes: date) -> np.ndarray:
    """Misma regla que addi.fn_semaforo (rojo), con 'base' antes del compromiso (nunca rojo)."""
    if ind.compromiso and mes < ind.compromiso:
        return np.zeros_like(v, dtype=bool)
    if ind.sentido == "Rango":
        lo, hi = ind.rango
        return (v < lo * 0.8) | (v > hi * 1.2)
    if meta is None:
        return np.zeros_like(v, dtype=bool)
    if ind.umbral_rojo is not None:
        return v < ind.umbral_rojo if ind.sentido == "Max" else v > ind.umbral_rojo
    if ind.sentido == "Max":
        cumpl = np.full_like(v, 100.0) if meta <= 0 else 100 * v / meta
    else:
        cumpl = np.where(v <= meta, 100.0, 0.0 if meta <= 0 else 100 * meta / np.maximum(v, 1e-9))
    return cumpl < 80


def acotar(ind: Indicador, sims: np.ndarray) -> np.ndarray:
    if ind.unidad == "%":
        return np.clip(sims, 0, 100)
    if ind.unidad.startswith("nivel"):
        return np.clip(sims, 0, 5)
    if ind.unidad.startswith("n") or ind.unidad in ("puntos",):
        return np.maximum(sims, 0)
    return sims


def pronosticar(ind: Indicador, corte: date, maestra: int, h: int = H) -> dict:
    """Modelo y puntos de un indicador en un corte, h meses hacia adelante. Función pura: no toca la base.
    La banda se abre con el horizonte: a 2030 refleja cuánto se sabe hoy, no una promesa."""
    y = np.array(ind.historia, dtype=float)
    h = max(h, H_ALERTA)
    futuros = [sumar_meses(corte, k) for k in range(1, h + 1)]
    base = {"indicador_id": ind.id, "corte": corte, "semilla": semilla(maestra, ind.id, corte), "mase": None, "motivo": None}
    if ind.reloj == "plan" or ind.trayectoria:
        return {**base, "metodo": "plan", "prob_rojo_3m": None, "puntos": [],
                "motivo": "Se mueve con las acciones del plan: se sigue con su trayectoria y el simulador de brechas"}
    if len(y) < MIN_HISTORIA or por_escalones(y):
        return {**base, "metodo": "plan", "prob_rojo_3m": None, "puntos": [],
                "motivo": "Cambia por escalones o tiene menos de 24 meses: no tiene patrón que pronosticar"}
    rng = np.random.default_rng(base["semilla"])
    if es_conteo(ind, y):
        metodo, error = "poisson", None
    else:
        metodo, error = elegir_metodo(y)
    sims = acotar(ind, simular(metodo, y, rng, h))
    rojos = np.stack([rojo(ind, sims[k], ind.metas.get(futuros[k]), futuros[k]) for k in range(h)])
    puntos = [{"h": k + 1, "periodo": futuros[k], "p10": float(np.percentile(sims[k], 10)), "p50": float(np.percentile(sims[k], 50)),
               "p90": float(np.percentile(sims[k], 90)), "meta": ind.metas.get(futuros[k]), "prob_rojo": float(rojos[k].mean())}
              for k in range(h)]
    return {**base, "metodo": metodo, "mase": None if error is None else round(error, 3),
            "prob_rojo_3m": round(float(rojos[:H_ALERTA].any(axis=0).mean()), 3), "puntos": puntos}


# ---------------------------------------------------------------- lectura y escritura
def leer(db: Session, corte: date, h: int = H) -> list[Indicador]:
    filas = db.execute(text("""
        SELECT i.indicador_id, i.unidad, i.sentido, i.umbral_rojo, i.rango_min, i.rango_max, i.inicio_compromiso, i.reloj,
               EXISTS (SELECT 1 FROM addi.metas_trayectoria t WHERE t.indicador_id = i.indicador_id) AS trayectoria
        FROM addi.indicadores i WHERE i.principal ORDER BY i.indicador_id""")).all()
    inds = {f[0]: Indicador(f[0], f[1], f[2], None if f[3] is None else float(f[3]),
                            (None if f[4] is None else float(f[4]), None if f[5] is None else float(f[5])), f[6], f[7], f[8])
            for f in filas}
    for ind_id, periodo, valor in db.execute(text("""
            SELECT m.indicador_id, m.periodo, m.valor FROM addi.mediciones m JOIN addi.indicadores i USING (indicador_id)
            WHERE i.principal AND m.version_parametros = addi.fn_cfg('version_parametros') AND m.periodo <= :c
              AND m.etiqueta <> 'Por levantar'
            ORDER BY m.indicador_id, m.periodo"""), {"c": corte}):
        inds[ind_id].historia.append(float(valor))
        inds[ind_id].periodos.append(periodo)
    for ind_id, periodo, meta in db.execute(text("""
            SELECT i.indicador_id, p::date, addi.fn_meta(i.indicador_id, p::date)
            FROM addi.indicadores i,
                 generate_series(CAST(:c AS date) + INTERVAL '1 month', CAST(:c AS date) + make_interval(months => :h),
                                 INTERVAL '1 month') p
            WHERE i.principal"""), {"c": corte, "h": h}):
        inds[ind_id].metas[periodo] = None if meta is None else float(meta)
    return list(inds.values())


def calcular(db: Session, corte: date) -> int:
    """Calcula y guarda el pronóstico de todos los indicadores en un corte. Si ya existe, no hace nada (solo inserción)."""
    if db.scalar(text("SELECT count(*) FROM addi.pronostico_modelo WHERE corte = :c"), {"c": corte}):
        return 0
    maestra = int(db.scalar(text("SELECT addi.fn_cfg('semilla_maestra')")))
    fin = db.scalar(text("SELECT addi.fn_cfg('fin_horizonte')::date"))
    h = max(H, (fin.year - corte.year) * 12 + fin.month - corte.month)      # hasta dic 2030 (mínimo 6 meses)
    n = 0
    for ind in leer(db, corte, h):
        r = pronosticar(ind, corte, maestra, h)
        db.execute(text("""INSERT INTO addi.pronostico_modelo
                               (corte, indicador_id, metodo, mase, prob_rojo_3m, motivo, semilla, version_modelo)
                           VALUES (:corte, :indicador_id, :metodo, :mase, :prob_rojo_3m, :motivo, :semilla, :v)"""),
                   {**r, "v": VERSION})
        for p in r["puntos"]:
            db.execute(text("""INSERT INTO addi.pronosticos (corte, indicador_id, h, periodo, p10, p50, p90, meta, prob_rojo)
                               VALUES (:corte, :ind, :h, :periodo, :p10, :p50, :p90, :meta, :prob_rojo)"""),
                       {**p, "corte": corte, "ind": ind.id})
        n += 1
    return n


def calcular_cortes_vigentes(db: Session) -> dict:
    """Todos los meses que puede mostrar el tablero: del corte operativo (hoy) al fin del horizonte (dic 2030),
    más el corte del plan. calcular() no repite los que ya existen, así que después de la primera carga solo
    se calculan los meses nuevos (unos 0,3 s por mes)."""
    desde = db.scalar(text("SELECT addi.fn_cfg('corte_operativo')::date"))
    hasta = db.scalar(text("SELECT addi.fn_cfg('fin_horizonte')::date"))
    plan = db.scalar(text("SELECT addi.fn_cfg('corte_plan')::date"))
    meses, c = [], desde
    while c <= hasta:
        meses.append(c)
        c = sumar_meses(c, 1)
    if plan not in meses:
        meses.append(plan)
    nuevos = sum(1 for m in meses if calcular(db, m))
    return {"meses": len(meses), "calculados": nuevos}
