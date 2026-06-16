"""
Servicio de fondos de inversión usando Yahoo Finance (yfinance)
Este módulo proporciona funciones para consultar datos reales de fondos y ETFs
"""

import yfinance as yf
import time
import math
from typing import Optional, Dict, List, Any
from datetime import datetime, timedelta
import logging
from concurrent.futures import ThreadPoolExecutor
from services.utils import cache

# Configurar logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Caché duration por defecto (5 minutos)
_cache_duration = 300  

# Configuración única de periodos para Yahoo Finance
PERIODOS_CONFIG = {
    "1d": {"label": "1D", "yf_period": "1d", "interval": "5m"},
    "5d": {"label": "5D", "yf_period": "5d", "interval": "15m"},
    "1mo": {"label": "1M", "yf_period": "1mo", "interval": "1d"},
    "6mo": {"label": "6M", "yf_period": "6mo", "interval": "1d"},
    "ytd": {"label": "YTD", "yf_period": "ytd", "interval": "1d"},
    "1y": {"label": "1Y", "yf_period": "1y", "interval": "1d"},
    "5y": {"label": "5Y", "yf_period": "5y", "interval": "1wk"},
    "max": {"label": "MAX", "yf_period": "max", "interval": "1mo"}
}

# Colores consistentes para gráficas
CHART_COLORS = [
    {"border": "rgba(16, 185, 129, 1)", "bg": "rgba(16, 185, 129, 0.1)"},     # Esmeralda
    {"border": "rgba(59, 130, 246, 1)", "bg": "rgba(59, 130, 246, 0.1)"},       # Azul
    {"border": "rgba(139, 92, 246, 1)", "bg": "rgba(139, 92, 246, 0.1)"},     # Violeta
    {"border": "rgba(245, 158, 11, 1)", "bg": "rgba(245, 158, 11, 0.1)"},     # Ámbar
    {"border": "rgba(239, 68, 68, 1)", "bg": "rgba(239, 68, 68, 0.1)"},       # Rojo
]

def _downsample(df, max_points=100):
    """Reduce el número de puntos de un DataFrame para optimizar el renderizado."""
    if len(df) > max_points:
        step = len(df) // max_points
        return df.iloc[::step]
    return df


def _sanitize_float(val, decimals=2):
    """Convierte NaN/Inf a None para compatibilidad JSON, redondeando el valor."""
    if val is None:
        return None
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    return round(val, decimals)


@cache(seconds=_cache_duration)
def buscar_fondo(ticker: str) -> Dict[str, Any]:
    """
    Busca información básica de un fondo de inversión o ETF por su ticker.
    
    Args:
        ticker: Símbolo del fondo (ej: "VWELX", "SPY", "QQQ")
    
    Returns:
        Diccionario con información del fondo o mensaje de error
    """
    try:
        fund = yf.Ticker(ticker)
        info = fund.info
        
        if not info or info.get('regularMarketPrice') is None:
            return {
                "error": True,
                "mensaje": f"No se encontró el fondo con ticker '{ticker}'. Verifica que el símbolo sea correcto."
            }
        
        # Calcular rentabilidad a 1 año usando historial (más preciso que ytdReturn)
        rentabilidad_1y = _calcular_rentabilidad_1y(fund)
        
        # Extraer información relevante
        result = {
            "error": False,
            "ticker": ticker.upper(),
            "nombre": info.get('longName') or info.get('shortName', 'N/A'),
            "tipo": _get_fund_type(info),
            "precio_actual": info.get('regularMarketPrice') or info.get('navPrice'),
            "moneda": info.get('currency', 'USD'),
            "categoria": info.get('category', 'N/A'),
            "familia": info.get('fundFamily', 'N/A'),
            "patrimonio_total": _format_large_number(info.get('totalAssets')),
            "ratio_gastos": _format_percentage(info.get('annualReportExpenseRatio')),
            "rentabilidad_1y": rentabilidad_1y,
            "rentabilidad_3y": _format_percentage(info.get('threeYearAverageReturn')),
            "rentabilidad_5y": _format_percentage(info.get('fiveYearAverageReturn')),
            "beta": round(info.get('beta3Year', 0) or 0, 2) if info.get('beta3Year') else 'N/A',
            "morningstar_rating": info.get('morningStarOverallRating', 'N/A'),
            "fecha_inicio": info.get('fundInceptionDate', 'N/A'),
            "descripcion": info.get('longBusinessSummary', '')[:500] if info.get('longBusinessSummary') else 'N/A'
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al buscar fondo {ticker}: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al buscar el fondo '{ticker}': {str(e)}"
        }
        

@cache(seconds=_cache_duration)
def obtener_rendimiento(ticker: str, periodo: str = "1y") -> Dict[str, Any]:
    """
    Obtiene el historial de rendimiento de un fondo.
    
    Args:
        ticker: Símbolo del fondo
        periodo: Período de tiempo ("1mo", "3mo", "6mo", "1y", "2y", "5y", "max")
    
    Returns:
        Diccionario con datos de rendimiento
    """
    periodos_validos = ["1mo", "3mo", "6mo", "1y", "2y", "5y", "max"]
    if periodo not in periodos_validos:
        periodo = "1y"
    
    try:
        fund = yf.Ticker(ticker)
        hist = fund.history(period=periodo)
        
        if hist.empty:
            return {
                "error": True,
                "mensaje": f"No se encontraron datos históricos para '{ticker}'"
            }
        
        # Calcular rendimiento
        precio_inicio = hist['Close'].iloc[0]
        precio_fin = hist['Close'].iloc[-1]
        rendimiento = ((precio_fin - precio_inicio) / precio_inicio) * 100
        
        # Calcular máximo y mínimo
        precio_max = hist['Close'].max()
        precio_min = hist['Close'].min()
        
        result = {
            "error": False,
            "ticker": ticker.upper(),
            "periodo": periodo,
            "precio_inicio": round(precio_inicio, 2),
            "precio_actual": round(precio_fin, 2),
            "rendimiento_porcentaje": round(rendimiento, 2),
            "precio_maximo": round(precio_max, 2),
            "precio_minimo": round(precio_min, 2),
            "volatilidad": round(hist['Close'].pct_change().std() * 100, 2),
            "dias_analizados": len(hist)
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al obtener rendimiento de {ticker}: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al obtener rendimiento de '{ticker}': {str(e)}"
        }


@cache(seconds=_cache_duration)
def obtener_holdings(ticker: str) -> Dict[str, Any]:
    """
    Obtiene la composición de cartera de un fondo (principales holdings).
    
    Args:
        ticker: Símbolo del fondo
    
    Returns:
        Diccionario con los principales holdings y distribución sectorial
    """
    try:
        fund = yf.Ticker(ticker)
        
        # Intentar obtener datos de fondos
        holdings = []
        sectores = {}
        
        try:
            # Para ETFs y fondos
            if hasattr(fund, 'funds_data') and fund.funds_data:
                funds_data = fund.funds_data
                
                # Top holdings
                if hasattr(funds_data, 'top_holdings') and funds_data.top_holdings is not None:
                    top_holdings = funds_data.top_holdings
                    if not top_holdings.empty:
                        for idx, row in top_holdings.head(10).iterrows():
                            holdings.append({
                                "nombre": str(idx),
                                "porcentaje": round(row.get('Holding Percent', 0) * 100, 2) if row.get('Holding Percent') else 'N/A'
                            })
                
                # Distribución sectorial
                if hasattr(funds_data, 'sector_weightings') and funds_data.sector_weightings is not None:
                    sector_data = funds_data.sector_weightings
                    if isinstance(sector_data, dict):
                        for sector, weight in sector_data.items():
                            sectores[sector] = round(weight * 100, 2) if weight else 0
                    elif isinstance(sector_data, list):
                        for item in sector_data:
                            if isinstance(item, dict):
                                for sector, weight in item.items():
                                    sectores[sector] = round(weight * 100, 2) if weight else 0
        except Exception as e:
            logger.warning(f"No se pudieron obtener holdings detallados: {e}")
        
        if not holdings and not sectores:
            return {
                "error": True,
                "mensaje": f"No se encontró información de cartera para '{ticker}'. Puede que no sea un fondo o ETF."
            }
        
        result = {
            "error": False,
            "ticker": ticker.upper(),
            "principales_posiciones": holdings if holdings else "No disponible",
            "distribucion_sectorial": sectores if sectores else "No disponible"
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al obtener holdings de {ticker}: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al obtener composición de '{ticker}': {str(e)}"
        }


def comparar_fondos(tickers: List[str]) -> Dict[str, Any]:
    """
    Compara varios fondos lado a lado.
    
    Args:
        tickers: Lista de símbolos de fondos a comparar (máximo 5)
    
    Returns:
        Diccionario con comparación de los fondos
    """
    if len(tickers) > 5:
        tickers = tickers[:5]
    
    if len(tickers) < 2:
        return {
            "error": True,
            "mensaje": "Se necesitan al menos 2 fondos para comparar"
        }
    
    comparacion = []
    errores = []
    
    for ticker in tickers:
        info = buscar_fondo(ticker)
        if info.get("error"):
            errores.append(f"{ticker}: {info.get('mensaje', 'Error desconocido')}")
        else:
            comparacion.append({
                "ticker": info["ticker"],
                "nombre": info["nombre"],
                "categoria": info["categoria"],
                "ratio_gastos": info["ratio_gastos"],
                "rentabilidad_1y": info["rentabilidad_1y"],
                "rentabilidad_3y": info["rentabilidad_3y"],
                "rentabilidad_5y": info["rentabilidad_5y"],
                "patrimonio": info["patrimonio_total"],
                "rating_morningstar": info["morningstar_rating"]
            })
    
    if not comparacion:
        return {
            "error": True,
            "mensaje": "No se pudo obtener información de ninguno de los fondos",
            "detalles": errores
        }
    
    return {
        "error": False,
        "fondos_comparados": len(comparacion),
        "comparacion": comparacion,
        "errores": errores if errores else None
    }


def buscar_etfs_populares(categoria: str = "all") -> Dict[str, Any]:
    """
    Devuelve una lista de ETFs populares por categoría.
    
    Args:
        categoria: Categoría de ETFs ("equity", "bond", "mixed", "sector", "all")
    
    Returns:
        Lista de ETFs populares con su información básica
    """
    # ETFs populares organizados por categoría
    etfs_por_categoria = {
        "equity": [
            {"ticker": "SPY", "descripcion": "S&P 500 - Acciones grandes EE.UU."},
            {"ticker": "QQQ", "descripcion": "Nasdaq 100 - Tecnología EE.UU."},
            {"ticker": "VTI", "descripcion": "Total Stock Market - Todo el mercado EE.UU."},
            {"ticker": "VEA", "descripcion": "Developed Markets - Mercados desarrollados ex-EE.UU."},
            {"ticker": "VWO", "descripcion": "Emerging Markets - Mercados emergentes"},
            {"ticker": "IWM", "descripcion": "Russell 2000 - Small caps EE.UU."},
        ],
        "bond": [
            {"ticker": "BND", "descripcion": "Total Bond Market - Bonos EE.UU."},
            {"ticker": "AGG", "descripcion": "Core U.S. Aggregate Bond"},
            {"ticker": "TLT", "descripcion": "Treasury 20+ Year - Bonos largo plazo"},
            {"ticker": "VCIT", "descripcion": "Corporate Bond - Bonos corporativos"},
        ],
        "mixed": [
            {"ticker": "AOR", "descripcion": "Growth Allocation - 60/40 acciones/bonos"},
            {"ticker": "AOA", "descripcion": "Aggressive Allocation - 80/20"},
            {"ticker": "AOK", "descripcion": "Conservative Allocation - 30/70"},
        ],
        "sector": [
            {"ticker": "XLK", "descripcion": "Technology Select - Sector tecnología"},
            {"ticker": "XLF", "descripcion": "Financial Select - Sector financiero"},
            {"ticker": "XLE", "descripcion": "Energy Select - Sector energía"},
            {"ticker": "XLV", "descripcion": "Health Care Select - Sector salud"},
            {"ticker": "XLI", "descripcion": "Industrial Select - Sector industrial"},
        ]
    }
    
    if categoria == "all":
        resultado = []
        for cat, etfs in etfs_por_categoria.items():
            for etf in etfs:
                etf["categoria"] = cat
                resultado.append(etf)
    elif categoria in etfs_por_categoria:
        resultado = [dict(etf) for etf in etfs_por_categoria[categoria]]  # Copia defensiva
        for etf in resultado:
            etf["categoria"] = categoria
    else:
        return {
            "error": True,
            "mensaje": f"Categoría '{categoria}' no válida. Usa: equity, bond, mixed, sector, all"
        }
    
    return {
        "error": False,
        "categoria_buscada": categoria,
        "total_etfs": len(resultado),
        "etfs": resultado,
        "nota": "Estos son ETFs populares. Usa buscar_fondo(ticker) para obtener datos detallados de cualquiera de ellos."
    }


# Funciones auxiliares

def _get_fund_type(info: Dict) -> str:
    """Determina el tipo de fondo basado en la información disponible"""
    quote_type = info.get('quoteType', '').upper()
    if quote_type == 'ETF':
        return 'ETF'
    elif quote_type == 'MUTUALFUND':
        return 'Fondo Mutuo'
    elif info.get('fundFamily'):
        return 'Fondo de Inversión'
    else:
        return quote_type or 'Desconocido'


def _calcular_rentabilidad_1y(fund) -> str:
    """
    Calcula la rentabilidad a 1 año usando el historial de precios.
    Esto es más preciso que usar los campos ytdReturn o 52WeekChange de Yahoo Finance
    que a veces son inconsistentes.
    """
    try:
        hist = fund.history(period="1y")
        if hist.empty or len(hist) < 2:
            return 'N/A'
        
        precio_inicio = hist['Close'].iloc[0]
        precio_fin = hist['Close'].iloc[-1]
        
        if precio_inicio == 0:
            return 'N/A'
            
        rentabilidad = ((precio_fin - precio_inicio) / precio_inicio) * 100
        return f"{rentabilidad:.2f}%"
    except Exception as e:
        logger.warning(f"No se pudo calcular rentabilidad 1y: {e}")
        return 'N/A'


def _format_large_number(value: Optional[float]) -> str:
    """Formatea números grandes (millones, billones)"""
    if value is None:
        return 'N/A'
    if value >= 1e12:
        return f"${value/1e12:.2f}T"
    elif value >= 1e9:
        return f"${value/1e9:.2f}B"
    elif value >= 1e6:
        return f"${value/1e6:.2f}M"
    else:
        return f"${value:,.2f}"


def _format_percentage(value: Optional[float]) -> str:
    """
    Formatea un valor como porcentaje.
    Yahoo Finance devuelve valores inconsistentes:
    - Algunos ya vienen en porcentaje (ej: 17.75 significa 17.75%)
    - Otros vienen en decimal (ej: 0.1775 significa 17.75%)
    Usamos heurística: si |valor| > 1, asumimos que ya está en porcentaje
    """
    if value is None:
        return 'N/A'
    
    # Si el valor absoluto es mayor que 1, ya está en porcentaje
    # Si es menor o igual a 1, es un decimal que hay que convertir
    if abs(value) > 1:
        return f"{value:.2f}%"
    else:
        return f"{value * 100:.2f}%"





@cache(seconds=_cache_duration)
def obtener_datos_grafica_sectores(ticker: str) -> Dict[str, Any]:
    """
    Obtiene la distribución sectorial formateada para Chart.js (gráfico donut).
    
    Args:
        ticker: Símbolo del fondo
    
    Returns:
        Diccionario con configuración para Chart.js (tipo donut)
    """
    try:
        fund = yf.Ticker(ticker)
        info = fund.info
        
        sectores = {}
        
        try:
            if hasattr(fund, 'funds_data') and fund.funds_data:
                funds_data = fund.funds_data
                
                if hasattr(funds_data, 'sector_weightings') and funds_data.sector_weightings is not None:
                    sector_data = funds_data.sector_weightings
                    if isinstance(sector_data, dict):
                        for sector, weight in sector_data.items():
                            if weight and weight > 0:
                                sectores[sector] = round(weight * 100, 2)
                    elif isinstance(sector_data, list):
                        # yfinance >= 0.2.31 puede devolver lista de dicts
                        for item in sector_data:
                            if isinstance(item, dict):
                                for sector, weight in item.items():
                                    if weight and weight > 0:
                                        sectores[sector] = round(weight * 100, 2)
        except Exception as e:
            logger.warning(f"No se pudieron obtener sectores: {e}")
        
        if not sectores:
            return {
                "error": True,
                "mensaje": f"No se encontró información de distribución sectorial para '{ticker}'. Puede que no sea un fondo o ETF."
            }
        
        # Ordenar sectores por peso
        sectores_ordenados = dict(sorted(sectores.items(), key=lambda x: x[1], reverse=True))
        
        # Colores para los sectores
        colores = [
            '#5EBC9A', '#6B9EDC', '#9284D1', '#F5AF5F', '#E8857A', '#7CC2C2',
            '#FACC63', '#B2D89B', '#8FBED6', '#C0CADE', '#D8B895', '#95D9A5'
        ]
        
        # Traducir nombres de sectores al español
        traducciones = {
            "technology": "Tecnología",
            "healthcare": "Salud",
            "financial_services": "Servicios Financieros",
            "consumer_cyclical": "Consumo Cíclico",
            "communication_services": "Comunicaciones",
            "industrials": "Industria",
            "consumer_defensive": "Consumo Defensivo",
            "energy": "Energía",
            "utilities": "Servicios Públicos",
            "real_estate": "Inmobiliario",
            "basic_materials": "Materiales Básicos"
        }
        
        labels = [traducciones.get(s.lower(), s.replace("_", " ").title()) for s in sectores_ordenados.keys()]
        valores = list(sectores_ordenados.values())
        
        nombre_fondo = info.get('longName') or info.get('shortName', ticker.upper())
        
        result = {
            "error": False,
            "tipo_grafica": "sectores",
            "ticker": ticker.upper(),
            "nombre": nombre_fondo,
            "chart_data": {
                "type": "doughnut",
                "data": {
                    "labels": labels,
                    "datasets": [{
                        "data": valores,
                        "backgroundColor": colores[:len(valores)],
                        "borderColor": "#ffffff",
                        "borderWidth": 3,
                        "hoverOffset": 15
                    }]
                },
                "options": {
                    "responsive": True,
                    "maintainAspectRatio": False,
                    "plugins": {
                        "legend": {
                            "display": True,
                            "position": "right",
                            "labels": {
                                "color": "#475569",
                                "font": {"size": 11, "family": "'Plus Jakarta Sans', sans-serif"},
                                "padding": 15,
                                "usePointStyle": True,
                                "pointStyle": "circle"
                            }
                        },
                        "tooltip": {
                            "callbacks": {}
                        }
                    },
                    "cutout": "60%"
                }
            }
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al obtener datos de sectores para {ticker}: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al obtener datos de sectores para '{ticker}': {str(e)}"
        }


@cache(seconds=_cache_duration)
def obtener_datos_grafica_comparacion(tickers: List[str]) -> Dict[str, Any]:
    """
    Compara rentabilidades de varios fondos en formato para Chart.js (gráfico de barras).
    
    Args:
        tickers: Lista de tickers a comparar (máximo 5)
    
    Returns:
        Diccionario con configuración para Chart.js (tipo barras agrupadas)
    """
    if len(tickers) > 5:
        tickers = tickers[:5]
    
    if len(tickers) < 2:
        return {
            "error": True,
            "mensaje": "Se necesitan al menos 2 fondos para comparar"
        }
    
    try:
        fondos_data = []
        errores = []
        
        for ticker in tickers:
            info = buscar_fondo(ticker)
            if info.get("error"):
                errores.append(f"{ticker}: {info.get('mensaje', 'Error desconocido')}")
            else:
                # Extraer rentabilidades numéricas
                rent_1y = info.get("rentabilidad_1y", "N/A")
                rent_3y = info.get("rentabilidad_3y", "N/A")
                rent_5y = info.get("rentabilidad_5y", "N/A")
                
                # Convertir a número
                def parse_percentage(val):
                    if isinstance(val, (int, float)):
                        return val
                    if isinstance(val, str) and val != "N/A":
                        try:
                            return float(val.replace("%", "").replace(",", "."))
                        except (ValueError, TypeError):
                            return None
                    return None
                
                fondos_data.append({
                    "ticker": ticker.upper(),
                    "nombre": info.get("nombre", ticker.upper()),
                    "rent_1y": parse_percentage(rent_1y),
                    "rent_3y": parse_percentage(rent_3y),
                    "rent_5y": parse_percentage(rent_5y)
                })
        
        if not fondos_data:
            return {
                "error": True,
                "mensaje": "No se pudo obtener información de ninguno de los fondos",
                "detalles": errores
            }
        
        # Preparar datos para Chart.js
        labels = [f["ticker"] for f in fondos_data]
        
        # Datos de rentabilidad
        rent_1y_data = [f["rent_1y"] if f["rent_1y"] is not None else 0 for f in fondos_data]
        rent_3y_data = [f["rent_3y"] if f["rent_3y"] is not None else 0 for f in fondos_data]
        rent_5y_data = [f["rent_5y"] if f["rent_5y"] is not None else 0 for f in fondos_data]
        
        result = {
            "error": False,
            "tipo_grafica": "comparacion",
            "fondos_comparados": len(fondos_data),
            "chart_data": {
                "type": "bar",
                "data": {
                    "labels": labels,
                    "datasets": [
                        {
                            "label": "Rentabilidad 1 Año (%)",
                            "data": rent_1y_data,
                            "backgroundColor": "#5EBC9A",
                            "borderColor": "#5EBC9A",
                            "borderWidth": 1,
                            "borderRadius": 6
                        },
                        {
                            "label": "Rentabilidad 3 Años (%)",
                            "data": rent_3y_data,
                            "backgroundColor": "#6B9EDC",
                            "borderColor": "#6B9EDC",
                            "borderWidth": 1,
                            "borderRadius": 6
                        },
                        {
                            "label": "Rentabilidad 5 Años (%)",
                            "data": rent_5y_data,
                            "backgroundColor": "#9284D1",
                            "borderColor": "#9284D1",
                            "borderWidth": 1,
                            "borderRadius": 6
                        }
                    ]
                },
                "options": {
                    "responsive": True,
                    "maintainAspectRatio": False,
                    "plugins": {
                        "legend": {
                            "display": True,
                            "position": "top",
                            "labels": {
                                "color": "#475569",
                                "font": {"size": 11, "family": "'Plus Jakarta Sans', sans-serif"},
                                "usePointStyle": True,
                                "pointStyle": "rectRounded"
                            }
                        },
                        "tooltip": {
                            "mode": "index",
                            "intersect": False
                        }
                    },
                    "scales": {
                        "x": {
                            "grid": {"color": "rgba(0, 0, 0, 0.05)"},
                            "ticks": {"color": "#64748b"}
                        },
                        "y": {
                            "grid": {"color": "rgba(0, 0, 0, 0.05)"},
                            "ticks": {
                                "color": "#64748b",
                                "callback": "percentageCallback"
                            }
                        }
                    }
                }
            },
            "detalles_fondos": fondos_data,
            "errores": errores if errores else None
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al comparar fondos: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al comparar fondos: {str(e)}"
        }

@cache(seconds=_cache_duration)
def obtener_datos_grafica_evolucion_multiple(tickers: List[str], periodo: str = "1y") -> Dict[str, Any]:
    """
    Genera una gráfica de líneas comparando la evolución de precios de múltiples fondos.
    Los precios se normalizan a base 100 para poder comparar fondos con diferentes precios.
    Ahora soporta pestañas de período como la gráfica individual.
    
    Args:
        tickers: Lista de tickers a comparar (máximo 5)
        periodo: Período inicial (1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max)
    
    Returns:
        Diccionario con configuración para Chart.js con pestañas de período
    """
    if len(tickers) > 5:
        tickers = tickers[:5]
    
    if len(tickers) < 2:
        return {
            "error": True,
            "mensaje": "Se necesitan al menos 2 fondos para comparar su evolución"
        }
    
    if periodo not in PERIODOS_CONFIG:
        periodo = "1y"
    
    try:
        periodo_cfg = PERIODOS_CONFIG[periodo]
        datasets = []
        fechas_comunes = None
        errores = []
        rendimientos = {}
        info_fondos = {}
        
        for i, ticker in enumerate(tickers):
            try:
                fund = yf.Ticker(ticker)
                hist = fund.history(period=periodo_cfg["yf_period"], interval=periodo_cfg["interval"])
                info = fund.info
                
                if hist.empty:
                    errores.append(f"{ticker}: No se encontraron datos históricos")
                    continue
                
                # Reducir puntos si hay muchos
                hist = _downsample(hist)
                
                # Formatear fechas según el período
                if periodo in ["1d", "5d"]:
                    fechas = [date.strftime("%H:%M") for date in hist.index]
                else:
                    fechas = [date.strftime("%d/%m/%Y") for date in hist.index]
                
                # Si es el primer fondo, usar sus fechas como referencia
                if fechas_comunes is None:
                    fechas_comunes = fechas
                
                # Normalizar precios a base 100
                precio_inicial = hist['Close'].iloc[0]
                precios_normalizados = [_sanitize_float((price / precio_inicial) * 100) for price in hist['Close'].tolist()]
                
                # Calcular rendimiento
                rendimiento = ((hist['Close'].iloc[-1] - precio_inicial) / precio_inicial) * 100
                rendimientos[ticker.upper()] = _sanitize_float(rendimiento)
                
                nombre_fondo = info.get('shortName', ticker.upper())
                info_fondos[ticker.upper()] = {
                    "nombre": nombre_fondo,
                    "precio_actual": info.get('regularMarketPrice')
                }
                
                datasets.append({
                    "label": f"{ticker.upper()} ({rendimiento:+.2f}%)",
                    "data": [_sanitize_float(p) for p in precios_normalizados],
                    "borderColor": CHART_COLORS[i % len(CHART_COLORS)]["border"],
                    "backgroundColor": CHART_COLORS[i % len(CHART_COLORS)]["bg"],
                    "borderWidth": 2,
                    "fill": False,
                    "tension": 0,
                    "pointRadius": 0,
                    "pointHoverRadius": 6,
                    "pointHoverBackgroundColor": CHART_COLORS[i % len(CHART_COLORS)]["border"],
                    "pointHoverBorderColor": CHART_COLORS[i % len(CHART_COLORS)]["border"]
                })
                
            except Exception as e:
                errores.append(f"{ticker}: {str(e)}")
                continue
        
        if not datasets:
            return {
                "error": True,
                "mensaje": "No se pudo obtener datos de ninguno de los fondos",
                "detalles": errores
            }
        
        if len(datasets) < 2:
            return {
                "error": True,
                "mensaje": "Se necesitan datos de al menos 2 fondos para comparar",
                "detalles": errores
            }
        
        # Alinear longitudes al fondo más corto para evitar desplazamiento visual
        min_len = min(len(ds["data"]) for ds in datasets)
        for ds in datasets:
            ds["data"] = ds["data"][:min_len]
        if fechas_comunes:
            fechas_comunes = fechas_comunes[:min_len]
        
        result = {
            "error": False,
            "tipo_grafica": "evolucion_multiple_periodos",
            "tickers": [t.upper() for t in tickers if t.upper() in rendimientos],
            "fondos_comparados": len(datasets),
            "periodo_seleccionado": periodo,
            "periodos_disponibles": [
                {"key": p, "label": PERIODOS_CONFIG[p]["yf_period"].upper().replace("MO", "M").replace("D", "D").replace("Y", "Y")} 
                for p in ["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"]
            ],
            "info_fondos": info_fondos,
            "rendimientos": rendimientos,
            "periodos_data": {
                periodo: {
                    "fechas": fechas_comunes,
                    "datasets": datasets,
                    "rendimientos": rendimientos
                }
            },
            "chart_config": {
                "type": "line",
                "options": {
                    "responsive": True,
                    "maintainAspectRatio": False,
                    "plugins": {
                        "legend": {
                            "display": True,
                            "position": "top",
                            "labels": {
                                "color": "#475569",
                                "font": {"size": 11, "family": "'Plus Jakarta Sans', sans-serif"},
                                "usePointStyle": True,
                                "pointStyle": "circle"
                            }
                        },
                        "tooltip": {
                            "mode": "index",
                            "intersect": False
                        }
                    },
                    "scales": {
                        "x": {
                            "grid": {"color": "rgba(0, 0, 0, 0.05)"},
                            "ticks": {
                                "color": "#64748b",
                                "maxTicksLimit": 8
                            }
                        },
                        "y": {
                            "grid": {"color": "rgba(0, 0, 0, 0.05)"},
                            "ticks": {"color": "#64748b"},
                            "position": "right",
                            "title": {
                                "display": True,
                                "text": "Base 100",
                                "color": "#64748b"
                            }
                        }
                    },
                    "interaction": {
                        "mode": "nearest",
                        "axis": "x",
                        "intersect": False
                    }
                }
            },
            "errores": errores if errores else None,
            "nota": "Los precios están normalizados a base 100 para facilitar la comparación"
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al generar gráfica de evolución múltiple: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al generar gráfica comparativa: {str(e)}"
        }


@cache(seconds=_cache_duration)
def obtener_datos_grafica_precio_todos_periodos(ticker: str, periodo: str = "1y") -> Dict[str, Any]:
    """
    Obtiene datos de historial de precios para el período solicitado.
    Los demás períodos se cargarán bajo demanda desde el frontend.
    
    Args:
        ticker: Símbolo del fondo
        periodo: Período que el usuario solicitó
    
    Returns:
        Diccionario con datos del período solicitado para Chart.js
    """
    # Validar período seleccionado
    if periodo not in PERIODOS_CONFIG:
        periodo = "1y"
    
    try:
        fund = yf.Ticker(ticker)
        info = fund.info
        
        if not info or info.get('regularMarketPrice') is None:
            return {
                "error": True,
                "mensaje": f"No se encontró el fondo con ticker '{ticker}'"
            }
        
        nombre_fondo = info.get('longName') or info.get('shortName', ticker.upper())
        precio_actual = info.get('regularMarketPrice')
        moneda = info.get('currency', 'USD')
        
        # Obtener datos SOLO del período solicitado
        periodo_cfg = PERIODOS_CONFIG[periodo]
        hist = fund.history(period=periodo_cfg["yf_period"], interval=periodo_cfg["interval"])
        
        if hist.empty:
            return {
                "error": True,
                "mensaje": f"No se encontraron datos históricos para '{ticker}' en el período {periodo}"
            }
        
        # Reducir puntos de datos si hay muchos
        max_points = 100
        if len(hist) > max_points:
            step = len(hist) // max_points
            hist = hist.iloc[::step]
        
        # Formatear fechas según el período
        if periodo in ["1d", "5d"]:
            fechas = [date.strftime("%H:%M") for date in hist.index]
        else:
            fechas = [date.strftime("%d/%m/%Y") for date in hist.index]
        
        precios = [_sanitize_float(price) for price in hist['Close'].tolist()]
        
        # Calcular métricas
        precio_inicio = hist['Close'].iloc[0]
        precio_fin = hist['Close'].iloc[-1]
        rendimiento = ((precio_fin - precio_inicio) / precio_inicio) * 100
        cambio_absoluto = precio_fin - precio_inicio
        
        # Determinar color según rendimiento 
        color_principal = "rgba(16, 185, 129, 1)" if rendimiento >= 0 else "rgba(239, 68, 68, 1)"
        color_fondo = "rgba(16, 185, 129, 0.1)" if rendimiento >= 0 else "rgba(239, 68, 68, 0.1)"
        
        periodo_data = {
            "fechas": fechas,
            "precios": precios,
            "rendimiento": _sanitize_float(rendimiento),
            "cambio_absoluto": _sanitize_float(cambio_absoluto),
            "precio_inicio": _sanitize_float(precio_inicio),
            "precio_fin": _sanitize_float(precio_fin),
            "precio_maximo": _sanitize_float(hist['Close'].max()),
            "precio_minimo": _sanitize_float(hist['Close'].min()),
            "color_principal": color_principal,
            "color_fondo": color_fondo
        }
        
        result = {
            "error": False,
            "tipo_grafica": "precio_con_periodos",
            "ticker": ticker.upper(),
            "nombre": nombre_fondo,
            "precio_actual": precio_actual,
            "moneda": moneda,
            "periodo_seleccionado": periodo,
            "periodos_disponibles": [
                {"key": p, "label": PERIODOS_CONFIG[p]["label"]} 
                for p in ["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"]
            ],
            "periodos_data": {
                periodo: periodo_data  # Solo el período solicitado
            },
            "chart_config": {
                "type": "line",
                "options": {
                    "responsive": True,
                    "maintainAspectRatio": False,
                    "plugins": {
                        "legend": {
                            "display": False
                        },
                        "tooltip": {
                            "mode": "index",
                            "intersect": False
                        }
                    },
                    "scales": {
                        "x": {
                            "grid": {"color": "rgba(0, 0, 0, 0.05)"},
                            "ticks": {
                                "color": "#64748b",
                                "maxTicksLimit": 8
                            }
                        },
                        "y": {
                            "grid": {"color": "rgba(0, 0, 0, 0.05)"},
                            "ticks": {
                                "color": "#64748b",
                                "callback": "currencyCallback"
                            },
                            "position": "right"
                        }
                    },
                    "interaction": {
                        "mode": "nearest",
                        "axis": "x",
                        "intersect": False
                    }
                }
            }
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al obtener datos de gráfica para {ticker}: {str(e)}")
        return {
            "error": True,
            "mensaje": f"Error al obtener datos de gráfica para '{ticker}': {str(e)}"
        }


@cache(seconds=_cache_duration)
def obtener_datos_periodo_individual(ticker: str, periodo: str) -> Dict[str, Any]:
    """
    Obtiene datos de un período específico para carga bajo demanda.
    
    Args:
        ticker: Símbolo del fondo
        periodo: Período a cargar (1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max)
    
    Returns:
        Diccionario con datos del período
    """
    if periodo not in PERIODOS_CONFIG:
        return {"error": True, "mensaje": f"Período '{periodo}' no válido"}
    
    try:
        fund = yf.Ticker(ticker)
        periodo_cfg = PERIODOS_CONFIG[periodo]
        hist = fund.history(period=periodo_cfg["yf_period"], interval=periodo_cfg["interval"])
        
        if hist.empty:
            return {"error": True, "mensaje": f"No hay datos para el período {periodo}"}
        
        # Reducir puntos de datos si hay muchos
        max_points = 100
        if len(hist) > max_points:
            step = len(hist) // max_points
            hist = hist.iloc[::step]
        
        # Formatear fechas según el período
        if periodo in ["1d", "5d"]:
            fechas = [date.strftime("%H:%M") for date in hist.index]
        else:
            fechas = [date.strftime("%d/%m/%Y") for date in hist.index]
        
        precios = [_sanitize_float(price) for price in hist['Close'].tolist()]
        
        # Calcular métricas
        precio_inicio = hist['Close'].iloc[0]
        precio_fin = hist['Close'].iloc[-1]
        rendimiento = ((precio_fin - precio_inicio) / precio_inicio) * 100
        cambio_absoluto = precio_fin - precio_inicio
        
        color_principal = "rgba(16, 185, 129, 1)" if rendimiento >= 0 else "rgba(239, 68, 68, 1)"
        color_fondo = "rgba(16, 185, 129, 0.1)" if rendimiento >= 0 else "rgba(239, 68, 68, 0.1)"
        
        result = {
            "error": False,
            "ticker": ticker.upper(),
            "periodo": periodo,
            "data": {
                "fechas": fechas,
                "precios": precios,
                "rendimiento": _sanitize_float(rendimiento),
                "cambio_absoluto": _sanitize_float(cambio_absoluto),
                "precio_inicio": _sanitize_float(precio_inicio),
                "precio_fin": _sanitize_float(precio_fin),
                "precio_maximo": _sanitize_float(hist['Close'].max()),
                "precio_minimo": _sanitize_float(hist['Close'].min()),
                "color_principal": color_principal,
                "color_fondo": color_fondo
            }
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al obtener período {periodo} para {ticker}: {str(e)}")
        return {"error": True, "mensaje": str(e)}





@cache(seconds=_cache_duration)
def obtener_datos_periodo_multiple(tickers: List[str], periodo: str) -> Dict[str, Any]:
    """
    Obtiene datos de un período específico para múltiples fondos (carga bajo demanda).
    
    Args:
        tickers: Lista de tickers
        periodo: Período a cargar (1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max)
    
    Returns:
        Diccionario con datos del período para todos los fondos
    """
    if periodo not in PERIODOS_CONFIG:
        return {"error": True, "mensaje": f"Período '{periodo}' no válido"}
    
    try:
        periodo_cfg = PERIODOS_CONFIG[periodo]
        datasets = []
        fechas_comunes = None
        errores = []
        rendimientos = {}
        
        for i, ticker in enumerate(tickers):
            try:
                fund = yf.Ticker(ticker)
                hist = fund.history(period=periodo_cfg["yf_period"], interval=periodo_cfg["interval"])
                
                if hist.empty:
                    errores.append(f"{ticker}: No se encontraron datos")
                    continue
                
                # Reducir puntos si hay muchos
                hist = _downsample(hist)
                
                # Formatear fechas según el período
                if periodo in ["1d", "5d"]:
                    fechas = [date.strftime("%H:%M") for date in hist.index]
                else:
                    fechas = [date.strftime("%d/%m/%Y") for date in hist.index]
                
                if fechas_comunes is None:
                    fechas_comunes = fechas
                
                # Normalizar precios a base 100
                precio_inicial = hist['Close'].iloc[0]
                precios_normalizados = [_sanitize_float((price / precio_inicial) * 100) for price in hist['Close'].tolist()]
                
                # Calcular rendimiento
                rendimiento = ((hist['Close'].iloc[-1] - precio_inicial) / precio_inicial) * 100
                rendimientos[ticker.upper()] = _sanitize_float(rendimiento)
                
                datasets.append({
                    "label": f"{ticker.upper()} ({rendimiento:+.2f}%)",
                    "data": [_sanitize_float(p) for p in precios_normalizados],
                    "borderColor": CHART_COLORS[i % len(CHART_COLORS)]["border"],
                    "backgroundColor": CHART_COLORS[i % len(CHART_COLORS)]["bg"],
                    "borderWidth": 2,
                    "fill": False,
                    "tension": 0.4,
                    "pointRadius": 0,
                    "pointHoverRadius": 6,
                    "pointHoverBackgroundColor": CHART_COLORS[i % len(CHART_COLORS)]["border"],
                    "pointHoverBorderColor": CHART_COLORS[i % len(CHART_COLORS)]["border"]
                })
                
            except Exception as e:
                errores.append(f"{ticker}: {str(e)}")
                continue
        
        if not datasets:
            return {"error": True, "mensaje": "No se pudo obtener datos", "detalles": errores}
        
        result = {
            "error": False,
            "periodo": periodo,
            "data": {
                "fechas": fechas_comunes,
                "datasets": datasets,
                "rendimientos": rendimientos
            }
        }
        
        return result
        
    except Exception as e:
        logger.error(f"Error al obtener período {periodo} para múltiples fondos: {str(e)}")
        return {"error": True, "mensaje": str(e)}

# --- Datos de Mercados para Panel General ---

@cache(seconds=60)  # Datos de mercado, 1 minuto
def obtener_datos_mercados() -> List[Dict[str, Any]]:
    """
    Obtiene datos de los principales índices mundiales en paralelo y con caché.
    """
    # Lista de índices clave (usados como benchmarks globales)
    indices = [
        {"ticker": "^GSPC",    "nombre": "S&P 500"},
        {"ticker": "^IXIC",    "nombre": "Nasdaq Composite"},
        {"ticker": "^IBEX",    "nombre": "IBEX 35"},
        {"ticker": "^STOXX50E", "nombre": "Euro Stoxx 50"},
        {"ticker": "GC=F",     "nombre": "Oro"},
        {"ticker": "BTC-USD",  "nombre": "Bitcoin"},
    ]
    
    def fetch_data(item):
        """Función auxiliar para obtener datos de un solo ticker"""
        try:
            ticker = yf.Ticker(item["ticker"])
            info = ticker.fast_info
            precio = info.last_price
            prev_close = info.previous_close

            if precio is None or prev_close is None or prev_close == 0:
                return None

            variacion = ((precio - prev_close) / prev_close) * 100
            
            return {
                "nombre": item["nombre"],
                "ticker": item["ticker"],
                "precio": round(precio, 2),
                "variacion": round(variacion, 2),
                "moneda": getattr(info, "currency", "USD"),
            }
        except Exception as e:
            logger.error(f"Error obteniendo datos en paralelo de {item['ticker']}: {e}")
            return None

    # Ejecutar peticiones en paralelo (ThreadPoolExecutor es ideal para IO-bound como esto)
    with ThreadPoolExecutor(max_workers=len(indices)) as executor:
        resultados_raw = list(executor.map(fetch_data, indices))
    
    # Filtrar resultados válidos
    resultados = [r for r in resultados_raw if r is not None]

    return resultados
