from fastapi import APIRouter, HTTPException, Depends
from typing import List, Dict, Any
from concurrent.futures import ThreadPoolExecutor
from services.news_service import obtener_noticias_fondos
from services.fund_service import obtener_datos_mercados
from services.portfolio_service import calcular_valor_cartera
from models.database import get_db, Cartera, Usuario
from routers.auth import get_current_user
from sqlalchemy.orm import Session

router = APIRouter()


@router.get("/resumen", response_model=Dict[str, Any])
def get_resumen_patrimonio(current_user: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    """
    Devuelve un resumen del patrimonio total del usuario:
    valor actual total, dinero invertido total, rendimiento global y puntos de evolución.
    """
    user_id = current_user.id
    carteras = db.query(Cartera).filter(Cartera.usuario_id == user_id).all()
    if not carteras:
        return {"sin_carteras": True}

    # 0. Pre-calentar caché de precios actuales de TODOS los tickers de golpe
    from services.portfolio_service import obtener_evolucion_cartera, _get_precios_actuales_batch
    
    todos_los_tickers = list(set(a.ticker.upper() for c in carteras for a in c.activos))
    if todos_los_tickers:
        _get_precios_actuales_batch(todos_los_tickers)

    # 1. Calcular valores actuales (en paralelo limitado)
    def _get_data_completa(cartera):
        try:
            val = calcular_valor_cartera(cartera)
            evo = obtener_evolucion_cartera(cartera, "1w")
            return {"valor": val, "evolucion": evo}
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=min(len(carteras), 2)) as executor:
        resultados_raw = list(executor.map(_get_data_completa, carteras))

    resultados = [r for r in resultados_raw if r is not None]
    if not resultados:
        return {"sin_carteras": True}

    total_invertido = sum(r["valor"].get("dinero_invertido", 0) for r in resultados)
    total_actual = sum(r["valor"].get("valor_actual", 0) for r in resultados)
    rendimiento_global = ((total_actual - total_invertido) / total_invertido * 100) if total_invertido > 0 else 0

    # 2. Heurística de riesgo
    tickers_todos = []
    for r in resultados:
        for activo in r["valor"].get("activos", []):
            tickers_todos.append(activo.get("ticker", ""))

    tickers_bonos = {"BND", "AGG", "TLT", "VCIT", "AOK"}
    tickers_alto_riesgo = {"ARKK", "COIN", "TSLA", "NVDA", "AMD", "PLTR", "SOFI", "QQQ"}
    n_bonos = sum(1 for t in tickers_todos if t.upper() in tickers_bonos)
    n_riesgo = sum(1 for t in tickers_todos if t.upper() in tickers_alto_riesgo)
    n_total = len(tickers_todos) if tickers_todos else 1

    ratio_bonos = n_bonos / n_total
    ratio_riesgo = n_riesgo / n_total
    if ratio_bonos >= 0.5:
        nivel_riesgo = "Bajo"
    elif ratio_riesgo >= 0.4:
        nivel_riesgo = "Alto"
    else:
        nivel_riesgo = "Moderado"

    # 3. Agregación de evolución histórica (Sparkline Real)
    # Diccionario de {fecha: valor_acumulado}
    historia_total = {}
    for r in resultados:
        evo = r.get("evolucion", {})
        if evo.get("error") or "fechas" not in evo:
            continue
        
        fechas = evo["fechas"]
        valores = evo["valores"]
        for i in range(len(fechas)):
            fecha = fechas[i]
            valor = valores[i]
            historia_total[fecha] = historia_total.get(fecha, 0) + valor

    # Ordenar por fecha y sacar solo los valores
    fechas_ordenadas = sorted(historia_total.keys())
    puntos_evolucion = [historia_total[f] for f in fechas_ordenadas]

    # Si no hay puntos suficientes, o la cartera es muy nueva, devolvemos mock parcial o vacío 
    rendimiento_periodo = 0
    if len(puntos_evolucion) > 1 and puntos_evolucion[0] > 0:
        rendimiento_periodo = ((puntos_evolucion[-1] - puntos_evolucion[0]) / puntos_evolucion[0]) * 100
    elif not puntos_evolucion:
        puntos_evolucion = [total_invertido, total_actual]
        rendimiento_periodo = rendimiento_global

    # 4. Distribución por sectores (para el gráfico de donut)
    from services.portfolio_service import obtener_sector_ticker
    distribucion_sectores = {}
    for r in resultados:
        for activo in r["valor"].get("activos", []):
            ticker = activo.get("ticker", "")
            sector = obtener_sector_ticker(ticker)
            valor = activo.get("valor_actual", 0)
            distribucion_sectores[sector] = distribucion_sectores.get(sector, 0) + valor

    # Ordenar por valor
    items_ordenados = sorted(distribucion_sectores.items(), key=lambda x: x[1], reverse=True)
    final_dist = [{"label": s, "valor": round(v, 2)} for s, v in items_ordenados]

    return {
        "sin_carteras": False,
        "total_invertido": round(total_invertido, 2),
        "total_actual": round(total_actual, 2),
        "rendimiento_global": round(rendimiento_global, 2),
        "rendimiento_periodo": round(rendimiento_periodo, 2),
        "num_carteras": len(carteras),
        "nivel_riesgo": nivel_riesgo,
        "puntos_evolucion": puntos_evolucion,
        "distribucion": final_dist
    }

@router.get("/news", response_model=Dict[str, Any])
def get_investment_news(_ = Depends(get_current_user)):
    """
    Endpoint que devuelve las últimas noticias del sector de fondos.
    Ideal para el panel general del TFG.
    """
    try:
        noticias_list = obtener_noticias_fondos()
        # Siempre devolvemos el objeto con la clave "noticias" que espera el frontend
        return {"noticias": noticias_list}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al procesar noticias: {str(e)}")

@router.get("/markets", response_model=List[Dict[str, Any]])
def get_markets(_ = Depends(get_current_user)):
    """
    Devuelve precios y variación diaria de fondos/ETFs
    relevantes para el panel general del TFG.
    """
    try:
        return obtener_datos_mercados()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al procesar datos de mercados: {str(e)}")
