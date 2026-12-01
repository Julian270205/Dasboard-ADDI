"""Pruebas del módulo de pronóstico (sin base de datos)."""

from datetime import date

import numpy as np

from app.pronostico import Indicador, elegir_metodo, pronosticar, sumar_meses

CORTE = date(2026, 11, 1)


def serie(n=36, semilla=1, estacional=False):
    rng = np.random.default_rng(semilla)
    meses = np.arange(n)
    y = 95 + rng.normal(0, 0.6, n)
    if estacional:
        y -= 3 * (meses % 3 == 2)          # caída en los cierres trimestrales
    return y.round(4).tolist()


def ind(y, **kw):
    base = dict(id="22", unidad="%", sentido="Max", umbral_rojo=95.0, rango=(None, None), compromiso=None,
                reloj="operativo", trayectoria=False)
    i = Indicador(**{**base, **kw})
    i.historia = list(y)
    i.metas = {sumar_meses(CORTE, k): 99.0 for k in range(1, 7)}
    return i


def test_misma_semilla_mismo_resultado():
    a = pronosticar(ind(serie()), CORTE, 20261114)
    b = pronosticar(ind(serie()), CORTE, 20261114)
    assert a == b


def test_solo_usa_la_historia_hasta_el_corte():
    y = serie()
    a = pronosticar(ind(y), CORTE, 7)
    b = pronosticar(ind(y[:-1]), CORTE, 7)
    assert a["puntos"] != b["puntos"]                      # cambia si cambia la historia: no hay datos futuros escondidos
    assert len(a["puntos"]) == 6 and a["puntos"][0]["periodo"] == date(2026, 12, 1)
    largo = pronosticar(ind(serie()), CORTE, 7, 49)
    assert len(largo["puntos"]) == 49 and largo["puntos"][-1]["periodo"] == date(2030, 12, 1)
    assert largo["puntos"][-1]["p90"] - largo["puntos"][-1]["p10"] >= largo["puntos"][0]["p90"] - largo["puntos"][0]["p10"]


def test_estacional_le_gana_al_ultimo_valor():
    metodo, error = elegir_metodo(np.array(serie(estacional=True)))
    assert metodo in ("estacional", "holt") and error < 1


def test_ruido_puro_se_queda_en_el_ultimo_valor_o_mejor():
    metodo, error = elegir_metodo(np.array(serie(semilla=3)))
    assert metodo == "ultimo" or error < 1


def test_escalones_y_trayectoria_no_se_pronostican():
    escalones = [1.57] * 20 + [1.63] * 16
    assert pronosticar(ind(escalones), CORTE, 1)["metodo"] == "plan"
    assert pronosticar(ind(serie(), trayectoria=True), CORTE, 1)["metodo"] == "plan"


def test_conteos_usan_poisson():
    rng = np.random.default_rng(5)
    i = ind(rng.poisson(2, 36).astype(float).tolist(), id="36", unidad="n/mes", sentido="Min", umbral_rojo=2.0)
    r = pronosticar(i, CORTE, 1)
    assert r["metodo"] == "poisson" and 0 <= r["prob_rojo_3m"] <= 1


def test_linea_base_nunca_es_roja():
    i = ind(serie(), compromiso=date(2027, 6, 1), umbral_rojo=200.0)
    r = pronosticar(i, CORTE, 1)
    assert all(p["prob_rojo"] == 0 for p in r["puntos"][:6])
