#!/usr/bin/env python3
"""Extrae las dos evaluaciones formales de gobierno de datos e IA a evaluaciones.json.

Uso: python3 extraer_evaluaciones.py [carpeta con las fuentes] [salida.json]
  - Matriz DMMA DAMA-DMBOK2 (Matriz_Evaluacion_Madurez_DMMA_DMBOK2.xlsx, 28-nov-2026): 44 criterios, 11 áreas, hoja de ruta.
  - Evaluación de gobernanza de IA (Evaluacion_Gobernanza_IA_Addi.pdf, 29-nov-2026): 29 preguntas con valor 0/25/50/100 %.
Igual que extraer_diagnosticos.py: las fuentes quedan como evidencia y el generador solo lee el JSON
(así la CI no necesita openpyxl ni pdftotext).
"""
import json, re, subprocess, sys
from pathlib import Path
import openpyxl

PATRON = r"^[A-Z]+-\d\d$"

def dmma(ruta):
    wb = openpyxl.load_workbook(ruta, data_only=True)
    q, t, h = wb["03_Cuestionario_DMMA"], wb["04_Tablero_Resultados"], wb["05_Hoja_de_Ruta"]
    areas = [dict(eje=r[0], area=r[1], peso=round(float(r[2]), 4)) for r in t.iter_rows(min_row=9, max_row=19, values_only=True)]
    criterios = []
    for r in q.iter_rows(min_row=5, values_only=True):
        if not (r[0] and re.match(PATRON, str(r[0]))): continue
        criterios.append(dict(id=r[0], eje=r[1], area=r[2], dimension=r[3], pregunta=r[4], peso=float(r[7]),
                              actual=float(r[8]), objetivo=float(r[9]), evidencia=r[12]))
    iniciativas = []
    for r in h.iter_rows(min_row=5, values_only=True):
        if not (r[0] and re.match(PATRON, str(r[0]))): continue
        txt = r[2] or ""
        cubre = re.findall(r"[A-Z]+-\d\d", txt.split("cubre")[1].split("PETI")[0]) if "cubre" in txt else []
        iniciativas.append(dict(id=r[0], area=r[1], iniciativa=txt.split(";")[0].split(". PETI")[0].strip(),
                                cubre=sorted(set([r[0]] + cubre)), peti=(re.findall(r"PETI: (.+)$", txt) or [None])[0],
                                horizonte=r[7], sponsor=r[8], entregable=r[9]))
    return dict(instrumento="DMMA", fuente=Path(ruta).name, fecha="2026-11-28", areas=areas, criterios=criterios, iniciativas=iniciativas)

def ia(ruta):
    txt = subprocess.run(["pdftotext", "-layout", str(ruta), "-"], capture_output=True, text=True, check=True).stdout
    ini, fin = txt.index("3.1. Tabla de Preguntas"), txt.index("4. Gráficas") if "4. Gráficas" in txt else len(txt)
    textos, valores, actual = [], {}, None
    for linea in txt[ini:fin].splitlines():
        s = linea.strip()
        m = re.match(r"^(\d{1,2})\s+(.*?)\s*(\d{1,3})%$", s)
        if m:
            valores[int(m.group(1))] = int(m.group(3))
            if m.group(2): actual = (actual or "") + " " + m.group(2)
            continue
        if s.startswith("¿"):
            if actual: textos.append(actual.strip())
            actual = s
        elif actual and s and not re.match(r"^(Número|Valor|\(%\)|Pregunta)", s) and not s.endswith("(%)"):
            if s.endswith("?") or not actual.endswith("?"): actual += " " + s
    if actual: textos.append(actual.strip())
    preguntas = [dict(n=n, pregunta=re.sub(r"\s+", " ", textos[n - 1]), valor=valores[n]) for n in sorted(valores)]
    if len(preguntas) != 29: sys.exit(f"Se esperaban 29 preguntas y salieron {len(preguntas)}")
    return dict(instrumento="Gobernanza IA", fuente=Path(ruta).name, fecha="2026-11-29", preguntas=preguntas)

def main(carpeta, salida):
    carpeta = Path(carpeta)
    out = dict(dmma=dmma(carpeta / "Matriz_Evaluacion_Madurez_DMMA_DMBOK2.xlsx"), ia=ia(carpeta / "Evaluacion_Gobernanza_IA_Addi.pdf"))
    d = out["dmma"]
    peso = {a["area"]: a["peso"] for a in d["areas"]}
    base = sum(peso[c["area"]] * c["peso"] * c["actual"] for c in d["criterios"])
    meta = sum(peso[c["area"]] * c["peso"] * c["objetivo"] for c in d["criterios"])
    pct = sum(p["valor"] for p in out["ia"]["preguntas"]) / len(out["ia"]["preguntas"])
    print(f"DMMA: {len(d['criterios'])} criterios · {len(d['iniciativas'])} iniciativas · actual {base:.3f} · meta {meta:.3f}")
    print(f"IA: {len(out['ia']['preguntas'])} preguntas · {pct:.2f} % · nivel {pct / 20:.2f} de 5")
    Path(salida).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

if __name__ == "__main__":
    aqui = Path(__file__).parent
    main(sys.argv[1] if len(sys.argv) > 1 else aqui.parent / "datos", sys.argv[2] if len(sys.argv) > 2 else aqui / "evaluaciones.json")
