"""Lectura del tablero: el mismo JSON que arma addi.api_dashboard() en la v1, ahora detrás del login."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.security import error, usuario_actual
from app.servicios import hay_datos, simulador as leer_simulador, tablero as leer_tablero, vista_valida

router = APIRouter(tags=["tablero"], dependencies=[Depends(usuario_actual)])


@router.get("/tablero")
def tablero(vista: str | None = Query(None, max_length=10, description="Fecha única de la pantalla: "
            "hoy = corte operativo, escenario = corte del plan, o un mes AAAA-MM entre hoy y el fin del horizonte (dic 2030). "
            "Sin valor: config vista_defecto."),
            db: Session = Depends(get_db)):
    if not hay_datos(db):
        raise error(503, "sin_datos", "Faltan los datos: corre `python -m app.cli cargar-datos`.")
    if vista and not vista_valida(db, vista):
        raise error(422, "vista_invalida", "El corte debe ser hoy, escenario o un mes AAAA-MM entre el corte operativo y dic 2030.")
    return leer_tablero(db, vista)


@router.get("/simulador")
def simulador(db: Session = Depends(get_db)):
    """Insumos del simulador de brechas (DMMA y COBIT). El Monte Carlo corre en el navegador."""
    if not hay_datos(db):
        raise error(503, "sin_datos", "Faltan los datos: corre `python -m app.cli cargar-datos`.")
    return leer_simulador(db)
