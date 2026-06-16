"""
Definiciones de Tools para Function Calling con Gemini
"""
from google.genai import types
from fastapi.concurrency import run_in_threadpool

from services.fund_service import (
    buscar_fondo,
    obtener_rendimiento,
    obtener_holdings,
    comparar_fondos,
    buscar_etfs_populares,
    obtener_datos_grafica_sectores,
    obtener_datos_grafica_comparacion,
    obtener_datos_grafica_evolucion_multiple,
    obtener_datos_grafica_precio_todos_periodos
)
from services.portfolio_service import (
    listar_carteras_ia,
    crear_cartera_ia,
    eliminar_cartera_ia
)
from services.news_service import obtener_noticias_fondos


# Definición de tools para function calling
FUND_TOOLS = types.Tool(
    function_declarations=[
        # Función: buscar_fondo
        types.FunctionDeclaration(
            name="buscar_fondo",
            description="Busca información detallada de un fondo de inversión o ETF por su ticker/símbolo. Devuelve datos como nombre, precio, rentabilidad, ratio de gastos, categoría, patrimonio y más.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "ticker": types.Schema(
                        type=types.Type.STRING,
                        description="Símbolo/ticker del fondo o ETF (ej: SPY, QQQ, VTI, VWELX)"
                    )
                },
                required=["ticker"]
            )
        ),
        
        # Función: obtener_rendimiento
        types.FunctionDeclaration(
            name="obtener_rendimiento",
            description="Obtiene el historial de rendimiento de un fondo incluyendo precio inicial, actual, porcentaje de ganancia/pérdida, máximo, mínimo y volatilidad.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "ticker": types.Schema(
                        type=types.Type.STRING,
                        description="Símbolo/ticker del fondo o ETF"
                    ),
                    "periodo": types.Schema(
                        type=types.Type.STRING,
                        description="Período de tiempo para el análisis. Valores válidos: 1mo (1 mes), 3mo (3 meses), 6mo (6 meses), 1y (1 año), 2y (2 años), 5y (5 años), max (máximo disponible). Por defecto: 1y",
                        enum=["1mo", "3mo", "6mo", "1y", "2y", "5y", "max"]
                    )
                },
                required=["ticker"]
            )
        ),
        
        # Función: obtener_holdings
        types.FunctionDeclaration(
            name="obtener_holdings",
            description="Obtiene la composición de cartera de un fondo: sus principales posiciones (en qué empresas invierte) y la distribución por sectores económicos.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "ticker": types.Schema(
                        type=types.Type.STRING,
                        description="Símbolo/ticker del fondo o ETF"
                    )
                },
                required=["ticker"]
            )
        ),
        
        # Función: comparar_fondos
        types.FunctionDeclaration(
            name="comparar_fondos",
            description="Compara varios fondos lado a lado mostrando sus características principales: categoría, gastos, rentabilidad a diferentes plazos y patrimonio. Máximo 5 fondos.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "tickers": types.Schema(
                        type=types.Type.ARRAY,
                        items=types.Schema(type=types.Type.STRING),
                        description="Lista de tickers de fondos a comparar (mínimo 2, máximo 5)"
                    )
                },
                required=["tickers"]
            )
        ),
        
        # Función: buscar_etfs_populares
        types.FunctionDeclaration(
            name="buscar_etfs_populares",
            description="Devuelve una lista de ETFs populares y recomendados según la categoría seleccionada. Útil cuando el usuario no sabe qué fondos buscar.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "categoria": types.Schema(
                        type=types.Type.STRING,
                        description="Categoría de ETFs a buscar: 'equity' (acciones), 'bond' (bonos), 'mixed' (mixtos), 'sector' (sectoriales), 'all' (todos)",
                        enum=["equity", "bond", "mixed", "sector", "all"]
                    )
                },
                required=["categoria"]
            )
        ),
        
        # Funciones de gráficas
        
        types.FunctionDeclaration(
            name="generar_grafica_sectores",
            description="Genera un gráfico de donut/pie mostrando la distribución sectorial de un fondo (en qué sectores económicos invierte). Usa esta función cuando el usuario quiera ver visualmente la composición por sectores.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "ticker": types.Schema(
                        type=types.Type.STRING,
                        description="Símbolo/ticker del fondo o ETF"
                    )
                },
                required=["ticker"]
            )
        ),
        
        types.FunctionDeclaration(
            name="generar_grafica_comparacion",
            description="Genera un gráfico de barras comparando las rentabilidades (1 año, 3 años, 5 años) de varios fondos lado a lado. Usa esta función cuando el usuario quiera comparar visualmente el rendimiento de múltiples fondos.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "tickers": types.Schema(
                        type=types.Type.ARRAY,
                        items=types.Schema(type=types.Type.STRING),
                        description="Lista de tickers de fondos a comparar (mínimo 2, máximo 5)"
                    )
                },
                required=["tickers"]
            )
        ),
        
        types.FunctionDeclaration(
            name="generar_grafica_evolucion_multiple",
            description="Genera una gráfica interactiva de LÍNEAS con PESTAÑAS de período (1D, 5D, 1M, 6M, YTD, 1Y, 5Y, MAX) mostrando la evolución de precios de MÚLTIPLES fondos en el MISMO gráfico. Los precios se normalizan a base 100. USA ESTA FUNCIÓN cuando el usuario quiera ver cómo han evolucionado varios fondos juntos, comparar tendencias o ver la evolución conjunta.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "tickers": types.Schema(
                        type=types.Type.ARRAY,
                        items=types.Schema(type=types.Type.STRING),
                        description="Lista de tickers de fondos a comparar (mínimo 2, máximo 5)"
                    ),
                    "periodo": types.Schema(
                        type=types.Type.STRING,
                        description="Período inicial a mostrar: 1d, 5d, 1mo, 6mo, ytd, 1y, 5y, max. Por defecto: 1y",
                        enum=["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"]
                    )
                },
                required=["tickers"]
            )
        ),
        
        types.FunctionDeclaration(
            name="generar_grafica_precio_periodos",
            description="Genera una gráfica interactiva de evolución del precio de un fondo con pestañas para diferentes períodos de tiempo (1D, 5D, 1M, 6M, YTD, 1Y, 5Y, MAX). El usuario puede navegar entre diferentes vistas temporales. USA ESTA FUNCIÓN cuando el usuario pregunte por la evolución o histórico de precio de UN SOLO fondo.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "ticker": types.Schema(
                        type=types.Type.STRING,
                        description="Símbolo/ticker del fondo o ETF (ej: SPY, QQQ, VTI)"
                    ),
                    "periodo": types.Schema(
                        type=types.Type.STRING,
                        description="Período inicial a mostrar: 1d (1 día), 5d (5 días), 1mo (1 mes), 6mo (6 meses), ytd (año actual), 1y (1 año), 5y (5 años), max (máximo). Por defecto: 1y",
                        enum=["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"]
                    )
                },
                required=["ticker"]
            )
        ),
        
        # Funciones de Gestión de Carteras
        
        types.FunctionDeclaration(
            name="listar_carteras",
            description="Lista todas las carteras de inversión del usuario actual. Útil para saber qué carteras existen, su dinero invertido y sus activos (tickers y porcentajes) antes de editarlas, borrarlas o hacer análisis sobre ellas.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={},
            )
        ),
        
        types.FunctionDeclaration(
            name="crear_cartera",
            description="Crea una nueva cartera de inversión para el usuario actual. IMPORTANTE: Los porcentajes de los activos deben sumar exactamente 100.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "nombre": types.Schema(
                        type=types.Type.STRING,
                        description="Nombre único para la cartera (ej: 'Ahorro Retiro', 'Defensiva')."
                    ),
                    "dinero_invertido": types.Schema(
                        type=types.Type.NUMBER,
                        description="Cantidad total global invertida en la cartera (suma de todas las aportaciones a todos los activos)."
                    ),
                    "activos": types.Schema(
                        type=types.Type.ARRAY,
                        items=types.Schema(
                            type=types.Type.OBJECT,
                            properties={
                                "ticker": types.Schema(type=types.Type.STRING, description="Ticker del fondo/ETF (ej: SPY)"),
                                "porcentaje": types.Schema(type=types.Type.NUMBER, description="Porcentaje del total asignado a este activo (1-100) resultante de los cálculos."),
                                "fecha_compra": types.Schema(type=types.Type.STRING, description="Fecha de compra específica para este activo (DD/MM/YYYY). Si el usuario da distintas fechas para distintos activos, usa esta.")
                            },
                            required=["ticker", "porcentaje", "fecha_compra"]
                        ),
                        description="Lista de activos que componen la cartera. Sus porcentajes deben sumar 100."
                    ),
                    "fecha_compra": types.Schema(
                        type=types.Type.STRING,
                        description="Fecha global de creación de la cartera (DEBE ser la fecha de HOY en formato DD/MM/YYYY, independientemente de cuándo se compraron los activos)."
                    )
                },
                required=["nombre", "dinero_invertido", "activos", "fecha_compra"]
            )
        ),
        
        types.FunctionDeclaration(
            name="eliminar_cartera",
            description="Elimina de forma permanente una cartera del usuario usando su nombre exacto.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "nombre": types.Schema(
                        type=types.Type.STRING,
                        description="Nombre exacto de la cartera a eliminar."
                    )
                },
                required=["nombre"]
            )
        ),
        types.FunctionDeclaration(
            name="obtener_noticias",
            description="Obtiene las últimas noticias y actualidad sobre el mundo de los fondos de inversión y ETFs. Úsala cuando el usuario pregunte por noticias recientes, tendencias del mercado o qué está pasando en el sector. También puedes pasar una 'query' personalizada para buscar noticias sobre un tema específico.",
            parameters=types.Schema(
                type=types.Type.OBJECT,
                properties={
                    "query": types.Schema(
                        type=types.Type.STRING,
                        description="Término de búsqueda opcional para filtrar las noticias (ej: 'Bitcoin', 'FED', 'Vanguard')."
                    )
                },
            )
        )
    ]
)

# Mapeo de nombres de función a funciones reales
FUNCTION_MAP = {
    "buscar_fondo": buscar_fondo,
    "obtener_rendimiento": obtener_rendimiento,
    "obtener_holdings": obtener_holdings,
    "comparar_fondos": comparar_fondos,
    "buscar_etfs_populares": buscar_etfs_populares,
    "generar_grafica_sectores": obtener_datos_grafica_sectores,
    "generar_grafica_comparacion": obtener_datos_grafica_comparacion,
    "generar_grafica_evolucion_multiple": obtener_datos_grafica_evolucion_multiple,
    "generar_grafica_precio_periodos": obtener_datos_grafica_precio_todos_periodos,
    "listar_carteras": listar_carteras_ia,
    "crear_cartera": crear_cartera_ia,
    "eliminar_cartera": eliminar_cartera_ia,
    "obtener_noticias": obtener_noticias_fondos
}

# Funciones que generan gráficas
FUNCIONES_GRAFICAS = {
    "generar_grafica_sectores", 
    "generar_grafica_comparacion",
    "generar_grafica_evolucion_multiple",
    "generar_grafica_precio_periodos"
}


async def ejecutar_funcion(nombre_funcion: str, argumentos: dict, user_id: int = None) -> dict:
    """
    Ejecuta una función del servicio de fondos y devuelve el resultado.
    Usa run_in_threadpool para no bloquear el event loop de FastAPI,
    ya que las funciones de yfinance son síncronas e IO-bound.
    
    Args:
        nombre_funcion: Nombre de la función a ejecutar
        argumentos: Diccionario con los argumentos de la función
        user_id: ID del usuario actual (requerido para gestión de carteras)
    
    Returns:
        Resultado de la función en formato diccionario
    """
    if nombre_funcion not in FUNCTION_MAP:
        return {"error": True, "mensaje": f"Función '{nombre_funcion}' no encontrada"}
        
    # Inyectar user_id a los métodos de cartera
    funciones_cartera = ["listar_carteras", "crear_cartera", "eliminar_cartera"]
    if nombre_funcion in funciones_cartera:
        if not user_id:
            return {"error": True, "mensaje": "Usuario no identificado"}
        argumentos["user_id"] = user_id
    
    try:
        funcion = FUNCTION_MAP[nombre_funcion]
        # Ejecutar la función en un hilo separado
        resultado = await run_in_threadpool(funcion, **argumentos)
        
        # IMPORTANTE: El SDK de Gemini (google-genai) requiere que la respuesta de una función 
        # sea un DICCIONARIO. Si la función devuelve una lista (como comparar_fondos o noticias), 
        # debemos envolverla.
        if not isinstance(resultado, dict):
            resultado = {"result": resultado}
            
        return resultado
    except Exception as e:
        return {"error": True, "mensaje": f"Error al ejecutar {nombre_funcion}: {str(e)}"}

