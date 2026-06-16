"""
Servicio de carteras de inversión simuladas.
Calcula el valor actual de una cartera creada en una fecha pasada
usando datos reales de Yahoo Finance (yfinance).

Optimizado: usa yf.download() en batch en lugar de yf.Ticker().info
para reducir drásticamente los tiempos de carga.
"""

import yfinance as yf
import pandas as pd
import logging
import time
import math
from typing import Dict, List, Any, Optional
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
from services.utils import cache

logger = logging.getLogger(__name__)

# ─── Caché global de precios de mercado ───────────────────────────────────────
# Evita descargar los mismos tickers repetidamente si varias carteras los comparten.
# Formato: { "AAPL": { "precio": 185.32, "nombre": "Apple Inc.", "ts": 1712345678 } }
_precio_cache: Dict[str, Dict[str, Any]] = {}
_PRECIO_CACHE_TTL = 300  # 5 minutos


def _get_precios_actuales_batch(tickers: List[str]) -> Dict[str, Dict[str, Any]]:
    """
    Obtiene precios actuales de múltiples tickers en UNA sola petición.
    Usa yf.download() que es mucho más rápido que yf.Ticker().info por cada uno.
    Devuelve { "AAPL": {"precio": 185.3, "nombre": "Apple Inc."}, ... }
    """
    now = time.time()
    resultado = {}
    tickers_a_descargar = list(set(t.upper() for t in tickers))

    if not tickers_a_descargar:
        return resultado

    # 1. Comprobar caché
    a_pedir = []
    for t in tickers_a_descargar:
        if t in _precio_cache and (now - _precio_cache[t]["ts"]) < _PRECIO_CACHE_TTL:
            resultado[t] = _precio_cache[t]
        else:
            a_pedir.append(t)

    if not a_pedir:
        return resultado

    # 2. Descargar precios actuales en batch
    try:
        data = yf.download(
            a_pedir,
            period="5d",
            interval="1d",
            progress=False,
            threads=True
        )

        if data.empty or 'Close' not in data:
            return resultado

        df_close = data['Close']
        
        for t in a_pedir:
            try:
                # Manejo robusto de MultiIndex vs Single Index
                if isinstance(df_close, pd.DataFrame):
                    if t in df_close.columns:
                        serie = df_close[t].dropna()
                        if not serie.empty:
                            precio = float(serie.iloc[-1])
                            if math.isfinite(precio):
                                entry = {"precio": precio, "nombre": t, "ts": now}
                                _precio_cache[t] = entry
                                resultado[t] = entry
                elif isinstance(df_close, pd.Series):
                    # Si solo hay un ticker, data['Close'] puede ser una Serie
                    serie = df_close.dropna()
                    if not serie.empty:
                        precio = float(serie.iloc[-1])
                        if math.isfinite(precio):
                            entry = {"precio": precio, "nombre": t, "ts": now}
                            _precio_cache[t] = entry
                            resultado[t] = entry
            except Exception as e:
                logger.warning(f"Error procesando precio actual para {t}: {e}")

    except Exception as e:
        logger.error(f"Error en descarga batch de precios: {e}")

    return resultado


def _get_precios_compra_batch(tickers: List[str], fecha_compra: datetime) -> Dict[str, float]:
    """
    Obtiene el precio de compra de múltiples tickers en UNA sola petición.
    Retorna { "AAPL": 150.25, "MSFT": 290.10, ... }
    """
    fecha_inicio = fecha_compra - timedelta(days=7)
    fecha_fin = fecha_compra + timedelta(days=7)

    resultado = {}
    try:
        data = yf.download(
            tickers,
            start=fecha_inicio.strftime("%Y-%m-%d"),
            end=fecha_fin.strftime("%Y-%m-%d"),
            interval="1d",
            progress=False,
            threads=True
        )

        if data.empty:
            return resultado

        for t in tickers:
            try:
                precio = float(data['Close'][t.upper()].dropna().iloc[-1])
                resultado[t.upper()] = precio
            except (KeyError, IndexError):
                logger.warning(f"Sin datos históricos para {t} cerca de {fecha_compra}")

    except Exception as e:
        logger.error(f"Error descargando precios de compra batch: {e}")

    return resultado

# Diccionario estático de nombres conocidos (evita TODA llamada a .info)
_NOMBRES_CONOCIDOS = {
    "SPY": "SPDR S&P 500 ETF", "QQQ": "Invesco QQQ Trust",
    "VTI": "Vanguard Total Stock Market", "VOO": "Vanguard S&P 500",
    "IWM": "iShares Russell 2000", "VEA": "Vanguard FTSE Developed Markets",
    "VWO": "Vanguard FTSE Emerging Markets", "BND": "Vanguard Total Bond Market",
    "AGG": "iShares Core U.S. Aggregate Bond", "GLD": "SPDR Gold Shares",
    "XLK": "Technology Select Sector SPDR", "XLF": "Financial Select Sector SPDR",
    "XLE": "Energy Select Sector SPDR", "XLV": "Health Care Select Sector SPDR",
    "AAPL": "Apple Inc.", "MSFT": "Microsoft Corporation",
    "GOOGL": "Alphabet Inc.", "AMZN": "Amazon.com Inc.",
    "TSLA": "Tesla Inc.", "NVDA": "NVIDIA Corporation",
    "META": "Meta Platforms Inc.", "BRK-B": "Berkshire Hathaway Inc.",
    "JPM": "JPMorgan Chase & Co.", "V": "Visa Inc.",
    "TLT": "iShares 20+ Year Treasury Bond", "VNQ": "Vanguard Real Estate",
    "EEM": "iShares MSCI Emerging Markets", "DIA": "SPDR Dow Jones Industrial Average",
    "ARKK": "ARK Innovation ETF", "SLV": "iShares Silver Trust",
    "NFLX": "Netflix Inc.", "AMD": "Advanced Micro Devices",
    "INTC": "Intel Corporation", "DIS": "Walt Disney Co.",
    "BA": "Boeing Co.", "PYPL": "PayPal Holdings Inc.",
    "UBER": "Uber Technologies Inc.", "COIN": "Coinbase Global Inc.",
    "SOFI": "SoFi Technologies Inc.", "PLTR": "Palantir Technologies Inc.",
}

# Mapeo de sectores para el gráfico de distribución del panel general
_SECTORES_CONOCIDOS = {
    "AAPL": "Tecnología", "MSFT": "Tecnología", "NVDA": "Tecnología", "GOOGL": "Tecnología", "META": "Tecnología",
    "AMD": "Tecnología", "INTC": "Tecnología", "XLK": "Tecnología", "PLTR": "Tecnología", "ASML": "Tecnología",
    "JPM": "Finanzas", "V": "Finanzas", "MA": "Finanzas", "XLF": "Finanzas", "PYPL": "Finanzas", "BAC": "Finanzas",
    "AMZN": "Consumo", "TSLA": "Consumo", "DIS": "Consumo", "XLY": "Consumo", "NKE": "Consumo", "HD": "Consumo",
    "XLV": "Salud", "JNJ": "Salud", "PFE": "Salud", "UNH": "Salud", "LLY": "Salud",
    "XLE": "Energía", "XOM": "Energía", "CVX": "Energía", "SHEL": "Energía", "BP": "Energía",
    "XLI": "Industria", "BA": "Industria", "CAT": "Industria", "GE": "Industria", "MMM": "Industria", "HON": "Industria",
    "VNQ": "Inmuebles", "PLD": "Inmuebles", "AMT": "Inmuebles", "O": "Inmuebles",
    "GLD": "Materias Primas", "SLV": "Materias Primas", "XME": "Materias Primas", "IAU": "Materias Primas", "COP": "Materias Primas",
    "XLP": "Consumo Básico", "PG": "Consumo Básico", "KO": "Consumo Básico", "PEP": "Consumo Básico", "WMT": "Consumo Básico", "COST": "Consumo Básico",
    "XLU": "Utilities", "NEE": "Utilities", "DUK": "Utilities", "SO": "Utilities",
    "BND": "Renta Fija / Bonos", "AGG": "Renta Fija / Bonos", "TLT": "Renta Fija / Bonos", "SHY": "Renta Fija / Bonos",
    "IEI": "Renta Fija / Bonos", "LQD": "Renta Fija / Bonos",
    "SPY": "S&P 500 (Mix)", "VOO": "S&P 500 (Mix)", "IVV": "S&P 500 (Mix)",
    "QQQ": "Nasdaq 100", "VTI": "Mercado Total", "IWM": "Small Caps",
    "VEA": "Internacional", "VWO": "Emergentes", "EEM": "Emergentes",
}


def _get_nombres_tickers(tickers: List[str]) -> Dict[str, str]:
    """
    Obtiene los nombres legibles de los tickers.
    Usa diccionario estático para evitar las costosísimas llamadas a yf.Ticker().info.
    Para tickers desconocidos simplemente devuelve el símbolo.
    """
    return {t.upper(): _NOMBRES_CONOCIDOS.get(t.upper(), t.upper()) for t in tickers}


def obtener_sector_ticker(ticker: str) -> str:
    """Retorna el sector de un ticker según mapeo estático o 'Otros'."""
    return _SECTORES_CONOCIDOS.get(ticker.upper(), "Otros")



@cache(300)
def _calcular_valor_cartera_id(cartera_id: int):
    """Calcula el valor actual de una cartera (con caché por ID)."""
    from models.database import SessionLocal, Cartera
    db = SessionLocal()
    try:
        cartera = db.query(Cartera).filter(Cartera.id == cartera_id).first()
        if not cartera:
            return None
        return _ejecutar_calculo_real(cartera)
    finally:
        db.close()


def calcular_valor_cartera(cartera) -> Dict[str, Any]:
    """
    Calcula el valor actual de una cartera (usa caché por ID).
    """
    return _calcular_valor_cartera_id(cartera.id)


def _ejecutar_calculo_real(cartera) -> Dict[str, Any]:
    """
    Lógica optimizada de cálculo del valor de una cartera.
    Obtiene precios de compra y actuales de forma eficiente.
    """
    dinero_invertido = cartera.dinero_invertido
    if not cartera.activos:
        return {
            "id": cartera.id,
            "nombre": cartera.nombre,
            "fecha_compra": cartera.fecha_compra.strftime("%Y-%m-%d"),
            "dinero_invertido": round(dinero_invertido, 2),
            "valor_actual": 0,
            "rendimiento": 0,
            "activos": []
        }

    # 1. Preparar tickers y fechas
    tickers = list(set(a.ticker.upper() for a in cartera.activos))
    fecha_min = min(a.fecha_compra for a in cartera.activos)
    
    # 2. Descargar precios actuales en batch
    precios_actuales_info = _get_precios_actuales_batch(tickers)
    
    # 3. Obtener histórico de precios SOLO para la ventana de compra en lugar de hasta hoy
    # Esto ahorra procesar años de datos inútilmente y hace volar la app
    fecha_max = max(a.fecha_compra for a in cartera.activos)
    try:
        data_hist = yf.download(
            tickers,
            start=(fecha_min - timedelta(days=7)).strftime("%Y-%m-%d"),
            end=(fecha_max + timedelta(days=7)).strftime("%Y-%m-%d"),
            interval="1d",
            progress=False,
            threads=False # Desactivado para prevenir saturación de subprocesos
        )
        df_hist = data_hist['Close'] if 'Close' in data_hist else pd.DataFrame()
        
        # Normalizar df_hist para que siempre sea DataFrame con columnas de tickers
        if len(tickers) == 1:
            if isinstance(df_hist, pd.Series):
                df_hist = df_hist.to_frame(name=tickers[0])
        
        if not df_hist.empty:
            df_hist = df_hist.ffill().dropna(how='all')
    except Exception as e:
        logger.error(f"Error descargando histórico en cálculo: {e}")
        df_hist = pd.DataFrame()

    # 4. Calcular resultados para cada activo
    nombres = _get_nombres_tickers(tickers)
    resultados_activos = []
    valor_total_actual = 0

    for activo in cartera.activos:
        t = activo.ticker.upper()
        f_compra = pd.Timestamp(activo.fecha_compra.strftime("%Y-%m-%d"))
        dinero_asignado = dinero_invertido * (activo.porcentaje / 100)
        
        p_compra = None
        p_actual = None
        
        # --- OBTENER PRECIO DE COMPRA (P_COMPRA) ---
        # 1. Del historial detallado
        if not df_hist.empty and t in df_hist.columns:
            try:
                idx = df_hist.index.get_indexer([f_compra], method='nearest')[0]
                if idx != -1:
                    val = float(df_hist.iloc[idx][t])
                    if math.isfinite(val) and val > 0:
                        p_compra = val
            except Exception: pass
        
        # 2. Si falló (compra hoy en fin de semana), usar el precio "actual" (el último conocido)
        if p_compra is None or p_compra <= 0:
            if t in precios_actuales_info:
                p_compra = precios_actuales_info[t]["precio"]
            elif not df_hist.empty and t in df_hist.columns:
                val = df_hist[t].dropna()
                if not val.empty:
                    p_compra = float(val.iloc[-1])

        # --- OBTENER PRECIO ACTUAL (P_ACTUAL) ---
        # 1. Del batch de actuales
        if t in precios_actuales_info:
            p_actual = precios_actuales_info[t]["precio"]
        
        # 2. Del historial como fallback
        if (p_actual is None or p_actual <= 0) and not df_hist.empty and t in df_hist.columns:
            val = df_hist[t].dropna()
            if not val.empty:
                p_actual = float(val.iloc[-1])

        # 3. (Eliminado) Ticker individual como fallback (causaba cuellos de botella masivos)

        if p_compra is None or p_actual is None or p_compra <= 0:
            resultados_activos.append({
                "ticker": t,
                "nombre": nombres.get(t, t),
                "porcentaje": activo.porcentaje,
                "fecha_compra": activo.fecha_compra.strftime("%Y-%m-%d"),
                "error": f"Sin datos para {t}",
                "dinero_asignado": round(dinero_asignado, 2),
                "valor_actual": 0,
                "rendimiento": 0
            })
            continue

        unidades = dinero_asignado / p_compra
        valor_posicion = unidades * p_actual
        rendimiento_pos = ((p_actual - p_compra) / p_compra) * 100
        
        valor_total_actual += valor_posicion

        resultados_activos.append({
            "ticker": t,
            "nombre": nombres.get(t, t),
            "porcentaje": activo.porcentaje,
            "fecha_compra": activo.fecha_compra.strftime("%Y-%m-%d"),
            "dinero_asignado": round(dinero_asignado, 2),
            "precio_compra": round(p_compra, 2),
            "precio_actual": round(p_actual, 2),
            "unidades": round(unidades, 4),
            "valor_actual": round(valor_posicion, 2),
            "rendimiento": round(rendimiento_pos, 2),
            "error": None
        })

    rendimiento_total = ((valor_total_actual - dinero_invertido) / dinero_invertido) * 100 if dinero_invertido > 0 else 0

    return {
        "id": cartera.id,
        "nombre": cartera.nombre,
        "fecha_compra": cartera.fecha_compra.strftime("%Y-%m-%d"),
        "dinero_invertido": round(dinero_invertido, 2),
        "valor_actual": round(valor_total_actual, 2),
        "rendimiento": round(rendimiento_total, 2),
        "activos": resultados_activos
    }


def obtener_evolucion_cartera(cartera, periodo: str = "max", individual: bool = False) -> Dict[str, Any]:
    """
    Wrapper para generar datos históricos, usando el ID para la caché.
    """
    return _obtener_evolucion_cartera_id(cartera.id, periodo, individual)


@cache(600)
def _obtener_evolucion_cartera_id(cartera_id: int, periodo: str, individual: bool = False) -> Dict[str, Any]:
    from models.database import SessionLocal, Cartera
    db = SessionLocal()
    try:
        cartera = db.query(Cartera).filter(Cartera.id == cartera_id).first()
        if not cartera:
            return {"error": True, "mensaje": "Cartera no encontrada"}
        return _ejecutar_evolucion_real(cartera, periodo, individual)
    except Exception as e:
        logger.error(f"Error base de datos: {e}")
        return {"error": True, "mensaje": "Error de base de datos"}
    finally:
        db.close()


def _ejecutar_evolucion_real(cartera, periodo: str, individual: bool = False) -> Dict[str, Any]:
    """
    Genera datos históricos de la evolución con fechas de compra individuales.
    """
    try:
        if not cartera.activos:
            return {"fechas": [], "valores": [], "error": True, "mensaje": "Sin activos"}

        # 1. Encontrar la fecha de compra más antigua
        fecha_start_db = min(a.fecha_compra for a in cartera.activos)
        
        # Ajustar fecha_start según el periodo solicitado
        fecha_end = datetime.now()
        offset = {
            "1w": timedelta(days=7),
            "1mo": timedelta(days=31),
            "3mo": timedelta(days=92),
            "6mo": timedelta(days=183),
            "ytd": timedelta(days=(datetime.now() - datetime(datetime.now().year, 1, 1)).days),
            "1y": timedelta(days=366),
            "2y": timedelta(days=732),
            "5y": timedelta(days=1826),
            "max": timedelta(days=18250) # Expandido de 10 a 50 años
        }
        requested_start = fecha_end - offset.get(periodo, offset["1y"])
        
        # Usamos la más conservadora
        fecha_start = max(fecha_start_db, requested_start) if periodo != "max" else fecha_start_db

        tickers = list(set(a.ticker.upper() for a in cartera.activos))
        dinero_invertido_total = cartera.dinero_invertido

        # 2. Descargar historial
        data = yf.download(
            tickers,
            start=(fecha_start - timedelta(days=5)).strftime("%Y-%m-%d"),
            interval="1d",
            progress=False,
            threads=False # Desactivado para evitar saturación de red en paralelo
        )

        if data.empty or 'Close' not in data:
            return {"error": True, "mensaje": "Sin datos históricos en el periodo"}

        df_precios = data['Close']
        if len(tickers) == 1:
            if isinstance(df_precios, pd.Series):
                df_precios = df_precios.to_frame(name=tickers[0])
        
        df_precios = df_precios.ffill().dropna(how='all')

        # --- SMART SAMPLING: Reducir puntos para optimizar rendimiento ---
        # Guardamos una copia de los datos diarios para calcular unidades con precisión
        df_daily = df_precios.copy()
        
        span_days = (fecha_end - fecha_start).days
        if span_days > 1825: # > 5 años -> Mensual
            df_precios = df_precios.resample('ME').last().ffill()
            logger.info(f"Smart Sampling: Mensual para {cartera.nombre} ({span_days} días)")
        elif span_days > 365: # > 1 año -> Semanal
            df_precios = df_precios.resample('W').last().ffill()
            logger.info(f"Smart Sampling: Semanal para {cartera.nombre} ({span_days} días)")
        # < 1 año -> Mantener diario
        
        # 3. Calcular unidades usando los datos DIARIOS (para precisión en la fecha de compra)
        activos_calc = []
        for activo in cartera.activos:
            t = activo.ticker.upper()
            f_compra_act = pd.Timestamp(activo.fecha_compra.strftime("%Y-%m-%d"))
            cifra_act = dinero_invertido_total * (activo.porcentaje / 100)
            
            try:
                # Buscamos en el dataframe DIARIO el precio más cercano a la compra
                idx = df_daily.index.get_indexer([f_compra_act], method='nearest')[0]
                p_compra_real = float(df_daily.iloc[idx][t]) if t in df_daily.columns else None
                
                if p_compra_real and p_compra_real > 0:
                    unidades = cifra_act / p_compra_real
                    activos_calc.append({
                        "ticker": t,
                        "unidades": unidades,
                        "fecha_compra": f_compra_act
                    })
            except Exception: pass

        # 4. Generar eje de tiempo
        fechas_final = []
        
        if individual:
            datasets = {ac["ticker"]: [] for ac in activos_calc}
            for f, row in df_precios.iterrows():
                if f < pd.Timestamp(fecha_start): continue
                fechas_final.append(f.strftime("%Y-%m-%d"))
                for ac in activos_calc:
                    t = ac["ticker"]
                    val = None
                    if f >= ac["fecha_compra"] and t in row and pd.notnull(row[t]):
                        val = round(row[t] * ac["unidades"], 2)
                    datasets[t].append(val)
            
            return {
                "fechas": fechas_final,
                "datasets": [{"label": t, "data": vals} for t, vals in datasets.items()],
                "error": False,
                "tipo": "multiline"
            }
        else:
            valores_final = []
            for f, row in df_precios.iterrows():
                if f < pd.Timestamp(fecha_start): continue
                total_dia = 0
                hay_activos = False
                for ac in activos_calc:
                    if f >= ac["fecha_compra"] and ac["ticker"] in row and pd.notnull(row[ac["ticker"]]):
                        total_dia += ac["unidades"] * row[ac["ticker"]]
                        hay_activos = True
                
                if hay_activos:
                    fechas_final.append(f.strftime("%Y-%m-%d"))
                    valores_final.append(round(total_dia, 2))

            if not valores_final:
                return {"error": True, "mensaje": "La gráfica se activará cuando haya datos."}

            positivo = valores_final[-1] >= dinero_invertido_total
            return {
                "fechas": fechas_final,
                "valores": valores_final,
                "color": "#2E5A27" if positivo else "#EF4444",
                "color_bg": "rgba(46, 90, 39, 0.1)" if positivo else "rgba(239, 68, 68, 0.1)",
                "error": False
            }

    except Exception as e:
        logger.error(f"Error crítico en evolución multifecha: {e}")
        return {"error": True, "mensaje": str(e)}


def buscar_tickers(query: str) -> List[Dict[str, str]]:
    """
    Busca tickers válidos para autocompletado.
    Usa una lista predefinida + verificación con yfinance.
    """
    query = query.upper().strip()
    if len(query) < 1:
        return []

    # Generar lista de populares desde _NOMBRES_CONOCIDOS
    resultados = [
        {"ticker": t, "nombre": n} 
        for t, n in _NOMBRES_CONOCIDOS.items()
        if query in t or query in n.upper()
    ]

    #si no hay coincidencias en la lista, intentar verificar con yfinance
    if not resultados and len(query) >= 2:
        try:
            ticker_obj = yf.Ticker(query)
            info = ticker_obj.info
            if info and info.get('regularMarketPrice'):
                nombre = info.get('shortName') or info.get('longName') or query
                resultados.append({"ticker": query, "nombre": nombre})
        except Exception:
            pass

    return resultados[:10]


def validar_ticker_fecha(ticker: str, fecha_str: str) -> Dict[str, Any]:
    """
    Verifica si un ticker tiene datos disponibles en una fecha específica.
    Útil para validar que la fecha de compra no sea anterior a su salida a bolsa.
    """
    try:
        ticker = ticker.upper().strip()
        fecha = datetime.strptime(fecha_str, "%Y-%m-%d")
        
        # Margen de 7 días para festivos/fines de semana
        fecha_inicio = fecha - timedelta(days=7)
        fecha_fin = fecha + timedelta(days=7)
        
        data = yf.download(
            ticker,
            start=fecha_inicio.strftime("%Y-%m-%d"),
            end=fecha_fin.strftime("%Y-%m-%d"),
            interval="1d",
            progress=False,
            threads=False # Sincrónico para validaciones rápidas
        )
        
        if data.empty:
            return {"valido": False, "mensaje": f"No hay datos para {ticker} en {fecha_str}. ¿Salió a bolsa más tarde?"}
        
        return {"valido": True, "mensaje": "OK"}
    except Exception as e:
        logger.error(f"Error validando ticker-fecha: {e}")
        return {"valido": False, "mensaje": f"Error verificando ticker {ticker}"}

# --- Funciones para el Chat Agent (IA) ---

def listar_carteras_ia(user_id: int) -> Dict[str, Any]:
    from models.database import SessionLocal, Cartera
    db = SessionLocal()
    try:
        carteras = db.query(Cartera).filter(Cartera.usuario_id == user_id).all()
        if not carteras:
            return {"mensaje": "No tienes ninguna cartera creada actualmente.", "carteras": []}
        
        resultado = []
        for c in carteras:
            activos = [{"ticker": a.ticker, "porcentaje": a.porcentaje} for a in c.activos]
            resultado.append({
                "id": c.id,
                "nombre": c.nombre,
                "dinero_invertido": c.dinero_invertido,
                "fecha_compra": c.fecha_compra.strftime("%Y-%m-%d"),
                "activos": activos
            })
        return {"carteras": resultado}
    finally:
        db.close()

def crear_cartera_ia(user_id: int, nombre: str, dinero_invertido: float, activos: List[Dict[str, Any]], fecha_compra: str) -> Dict[str, Any]:
    from models.database import SessionLocal, Cartera, ActivoCartera
    from datetime import datetime
    db = SessionLocal()
    try:
        nombre = nombre.strip()
        existente = db.query(Cartera).filter(Cartera.usuario_id == user_id, Cartera.nombre == nombre).first()
        if existente:
            return {"error": True, "mensaje": f"Ya tienes una cartera llamada '{nombre}'. Elige un nombre distinto."}
            
        # Siempre usamos la fecha de hoy (a las 00:00:0) para la creación global de la cartera
        from datetime import time
        f_compra = datetime.combine(datetime.now().date(), time.min)
        
        total_porcentaje = sum(a.get("porcentaje", 0) for a in activos)
        if abs(total_porcentaje - 100) > 0.5:
            return {"error": True, "mensaje": f"Los porcentajes deben sumar 100% (ahora suman {total_porcentaje}%)."}
            
        nueva_cartera = Cartera(
            usuario_id=user_id,
            nombre=nombre,
            fecha_compra=f_compra,
            dinero_invertido=dinero_invertido
        )
        db.add(nueva_cartera)
        db.flush()
        
        def parse_date(date_str: str) -> datetime:
            """Soporta formatos YYYY-MM-DD y DD/MM/YYYY, siempre devuelve a las 00:00:00"""
            from datetime import time
            if not date_str: 
                return datetime.combine(datetime.now().date(), time.min)
            
            for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
                try:
                    dt = datetime.strptime(date_str, fmt)
                    return datetime.combine(dt.date(), time.min)
                except ValueError:
                    continue
            raise ValueError(f"Formato de fecha no soportado: {date_str}")

        for act in activos:
            ticker = act.get("ticker").upper().strip()
            porcentaje = act.get("porcentaje")
            
            # Usar fecha individual si existe, si no fallback a la global
            f_asset_str = act.get("fecha_compra")
            try:
                f_asset = parse_date(f_asset_str) if f_asset_str else f_compra
            except ValueError:
                # Si falla, podemos optar por un fallback o lanzar el error
                f_asset = f_compra
                
            db.add(ActivoCartera(
                cartera_id=nueva_cartera.id,
                ticker=ticker,
                porcentaje=porcentaje,
                fecha_compra=f_asset
            ))
            
        db.commit()
        return {"error": False, "mensaje": f"Cartera '{nombre}' creada exitosamente.", "cartera_id": nueva_cartera.id}
    except ValueError:
        db.rollback()
        return {"error": True, "mensaje": "Formato de fecha de compra inválido. Debe ser YYYY-MM-DD."}
    except Exception as e:
        db.rollback()
        return {"error": True, "mensaje": f"Error al crear: {str(e)}"}
    finally:
        db.close()

def eliminar_cartera_ia(user_id: int, nombre: str) -> Dict[str, Any]:
    from models.database import SessionLocal, Cartera
    db = SessionLocal()
    try:
        cartera = db.query(Cartera).filter(Cartera.usuario_id == user_id, Cartera.nombre == nombre.strip()).first()
        if not cartera:
            return {"error": True, "mensaje": f"No se encontró la cartera con nombre '{nombre}'."}
            
        db.delete(cartera)
        db.commit()
        return {"error": False, "mensaje": f"Cartera '{nombre}' eliminada correctamente."}
    except Exception as e:
        db.rollback()
        return {"error": True, "mensaje": f"Error al eliminar la cartera: {str(e)}"}
    finally:
        db.close()
