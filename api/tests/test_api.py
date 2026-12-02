"""Pruebas de punta a punta contra PostgreSQL real, con los datos de Julian cargados.
En CI corren con un servicio postgres (ver .github/workflows/ci.yml). En local: exportar DATABASE_URL."""

import os

import pytest

pytestmark = pytest.mark.db

if not os.getenv("DATABASE_URL"):
    pytest.skip("Sin DATABASE_URL: se omiten las pruebas con base de datos", allow_module_level=True)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import cli  # noqa: E402
from app.db import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Aprobador, Rol, Usuario  # noqa: E402
from app import security  # noqa: E402
from app.security import hash_contrasena  # noqa: E402

CLAVE = "clave-segura-123"


@pytest.fixture(scope="module")
def datos():
    cfg = Config("alembic.ini")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    cli.cargar_datos()
    with SessionLocal() as db:
        def usuario(nombre, correo, roles, cargo=None):
            u = Usuario(nombre=nombre, cargo=cargo, correo=correo, hash_contrasena=hash_contrasena(CLAVE))
            u.roles = [db.get(Rol, r) for r in roles]
            db.add(u)
            db.flush()
            return u
        admin = usuario("Admin", "admin@test.co", ["admin", "lector"])
        lector = usuario("Lector", "lector@test.co", ["lector"])
        aprob = {d: usuario(f"Aprobador {d}", f"{d.lower()}@test.co", ["aprobador", "lector"], cargo=f"Líder {d}")
                 for d in ("EDM", "APO", "BAI", "DSS", "MEA")}
        for d, u in aprob.items():
            a = db.get(Aprobador, d)
            a.titular_id, a.suplente_id = u.id, (aprob["MEA"] if d == "EDM" else aprob["EDM"]).id
        db.commit()
        pendiente = db.execute(text("""SELECT p.id, o.dominio FROM addi.propuestas_cambio p
            JOIN addi.objetivos_cobit o ON o.codigo = p.objetivo WHERE p.estado = 'pendiente' ORDER BY p.id LIMIT 1""")).first()
        return {"admin": admin.id, "lector": lector.id, "propuesta": pendiente.id if pendiente else None,
                "dominio": pendiente.dominio if pendiente else None}


@pytest.fixture(autouse=True)
def limite_login_limpio():
    """Todas las pruebas entran desde la misma IP; el límite de intentos no debe acumularse entre pruebas."""
    security._intentos.clear()
    yield
    security._intentos.clear()

def entrar(correo):
    c = TestClient(app)
    r = c.post("/api/v1/auth/login", json={"correo": correo, "contrasena": CLAVE})
    assert r.status_code == 200, r.text
    c.headers["X-CSRF-Token"] = c.cookies["csrf"]
    return c


def test_salud():
    assert TestClient(app).get("/api/v1/salud").json()["ok"]


def test_tablero_exige_sesion(datos):
    assert TestClient(app).get("/api/v1/tablero").status_code == 401


def test_tablero_trae_el_json_de_julian(datos):
    d = entrar("lector@test.co").get("/api/v1/tablero").json()
    # 59 indicadores (con 6 de gobierno de datos y la mitigación de la evaluación de impacto). Plan: 21 acciones del BSC
    # (S-06 la reemplaza el plan de gobierno de IA), 15 GIA del documento de IA y 10 de la propuesta (incluye GIA-16)
    assert len(d["indicadores"]) == 59 and len(d["plan"]) == 46 and len(d["riesgos"]) == 11
    codigos = {a["codigo"] for a in d["plan"]}
    assert "S-06" not in codigos and {f"GIA-{n:02d}" for n in range(1, 17)} <= codigos
    assert d["config"]["corte_operativo"] == "2026-11-01"
    assert d["evaluaciones"]["dmma"]["base"] == 1.565 and d["evaluaciones"]["ia"]["preguntas"] == 29


def test_una_sola_fecha_por_vista(datos):
    """Error 1 de la propuesta: toda la pantalla queda en la misma fecha, también el plan y las alertas."""
    c = entrar("lector@test.co")
    for vista, corte in (("hoy", "2026-11"), ("escenario", "2028-06")):
        d = c.get(f"/api/v1/tablero?vista={vista}").json()
        assert d["vista"] == vista and d["cortes"]["vigente"] == corte
        periodos = {i["estado"]["periodo"][:7] for i in d["indicadores"] if i["estado"]}
        assert periodos == {corte}
        assert all(a["corte"] == corte for a in d["alertas"])
    assert c.get("/api/v1/tablero?vista=otra").status_code == 422


def test_simulador_modo_ia(datos):
    """El modo IA trae las 29 preguntas y las acciones GIA que mueven cada una; GIA-16 (aviso) es propuesta."""
    s = entrar("lector@test.co").get("/api/v1/simulador").json()
    assert len(s["ia"]["preguntas"]) == 29 and s["ia"]["intermedio"] == 41 and s["ia"]["avanzado"] == 61
    mueven = {a for q in s["ia"]["preguntas"] for a in (q["acciones"] or [])}
    assert {"GIA-01", "GIA-14", "GIA-16", "S-07"} <= mueven
    assert next(a for a in s["acciones"] if a["codigo"] == "GIA-16")["nueva"]


def test_corte_por_mes_hasta_2030(datos):
    """El lector elige cualquier mes entre hoy y dic 2030: todo queda en ese mes, con su pronóstico."""
    c = entrar("lector@test.co")
    for mes in ("2027-03", "2030-12"):
        d = c.get(f"/api/v1/tablero?vista={mes}").json()
        assert d["cortes"]["vigente"] == mes and d["cortes"]["hasta"] == "2030-12"
        assert {i["estado"]["periodo"][:7] for i in d["indicadores"] if i["estado"]} == {mes}
        assert all(i["pronostico"] is not None for i in d["indicadores"] if i["principal"])
    for fuera in ("2026-10", "2031-01", "2027-13"):
        assert c.get(f"/api/v1/tablero?vista={fuera}").status_code == 422


def test_linea_base_antes_del_compromiso(datos):
    """Error 2: en nov 2026 los indicadores del BSC no salen verdes por valer su línea base (meta 0)."""
    d = entrar("lector@test.co").get("/api/v1/tablero?vista=hoy").json()
    est = {i["id"]: i["estado"]["semaforo"] for i in d["indicadores"] if i["estado"]}
    assert est["PI2.2"] == "base" and est["PI1.1"] == "base" and est["38"] == "base"
    assert not any(p["objetivo"] == "APO04" and p["regla"] == "Subir nivel" for p in d["propuestas"])


def test_simulador_llega_a_las_metas(datos):
    s = entrar("lector@test.co").get("/api/v1/simulador").json()
    fin = {a["codigo"]: a["mes_fin"] for a in s["acciones"]}
    total = sum(c["ganancia"] for c in s["dmma"]["criterios"])
    assert abs(s["dmma"]["base"] + total - s["dmma"]["meta"]) < 1e-3
    assert all(c["acciones"] for c in s["dmma"]["criterios"])          # ningún criterio con brecha queda sin acción
    procesos = s["cobit"]["procesos"]
    al_final = sum(min(max(p["objetivo"], p["nivel"]), p["nivel"] + sum(1 for a in (p["acciones"] or []) if fin.get(a, 999) <= 49))
                   for p in procesos) / len(procesos)
    meta = sum(max(p["objetivo"], p["nivel"]) for p in procesos) / len(procesos)
    assert al_final >= meta - 1e-9                                       # COBIT llega a su objetivo en dic 2030


def test_pronostico_guardado_y_anticipadas(datos):
    d = entrar("lector@test.co").get("/api/v1/tablero?vista=hoy").json()
    pron = {i["id"]: i["pronostico"] for i in d["indicadores"] if i["principal"]}
    assert all(p is not None for p in pron.values())
    assert pron["22"]["metodo"] != "plan" and pron["22"]["puntos"][-1][0][:7] == "2030-12"
    assert pron["19"]["metodo"] == "plan"
    assert all(a["prob_rojo_3m"] >= 0.5 and a["etiqueta"] == "Pronóstico" for a in d["anticipadas"])


def test_csrf_obligatorio(datos):
    c = entrar("admin@test.co")
    del c.headers["X-CSRF-Token"]
    assert c.post("/api/v1/admin/reloj/pausa", json={"pausado": False}).status_code == 403


def test_lector_y_admin_no_aprueban(datos):
    if not datos["propuesta"]:
        pytest.skip("sin propuestas en el corte inicial")
    for correo in ("lector@test.co", "admin@test.co"):
        r = entrar(correo).post(f"/api/v1/aprobaciones/{datos['propuesta']}/aprobar", json={})
        assert r.status_code == 403


def test_rechazar_exige_motivo_y_aprobar_versiona(datos):
    if not datos["propuesta"]:
        pytest.skip("sin propuestas en el corte inicial")
    c = entrar(f"{datos['dominio'].lower()}@test.co")
    assert c.post(f"/api/v1/aprobaciones/{datos['propuesta']}/rechazar", json={"motivo": " "}).status_code == 422
    r = c.post(f"/api/v1/aprobaciones/{datos['propuesta']}/aprobar", json={})
    assert r.status_code == 200, r.text
    assert c.post(f"/api/v1/aprobaciones/{datos['propuesta']}/aprobar", json={}).status_code == 409
    hist = c.get("/api/v1/tablero").json()["historial_madurez"]
    assert hist and hist[0]["aprobador"].startswith("Aprobador")


def test_reloj_idempotente(datos):
    c = entrar("admin@test.co")
    llave = c.get("/api/v1/admin/reloj").json()["llave_siguiente"]
    r = c.post("/api/v1/admin/reloj/avanzar").json()
    assert r["ok"] and not r["ya_hecho"]
    assert c.get("/api/v1/admin/reloj").json()["llave_siguiente"] != llave


def test_internos_exigen_token():
    assert TestClient(app).post("/api/v1/internal/corte").status_code == 401
