import requests
from typing import List, Dict, Any, Optional
from datetime import datetime
from services.utils import cache
from config import NEWS_API_KEY

# Caché en memoria para las noticias (evita agotar NewsAPI y mejora latencia)
_news_cache_duration = 900  # 15 minutos (900 segundos)

@cache(seconds=_news_cache_duration)
def obtener_noticias_fondos(query: Optional[str] = None) -> List[Dict[str, Any]]:
    """
    Obtiene noticias reales sobre la industria de fondos de inversión
    utilizando la API de NewsAPI. Filtra por idioma español y palabras clave.
    Permite opcionalmente pasar una búsqueda personalizada.
    """
    if not NEWS_API_KEY:
        return []

    # Si no hay query, usamos la optimizada para fondos restringiendo dominios.
    # Si hay query personalizada, abrimos la búsqueda a todo internet (en español) para más alcance.
    url = "https://newsapi.org/v2/everything"
    params = {
        "language": "es",
        "sortBy": "publishedAt",
        "pageSize": 6,
        "apiKey": NEWS_API_KEY
    }

    if query:
        params["q"] = query
    else:
        params["qInTitle"] = '("fondos de inversión" OR "fondo de inversión" OR ETF OR "mercados financieros" OR "bolsa" OR Ibex OR "renta variable" OR "renta fija") AND NOT (criptomonedas OR bitcoin OR cripto)'
        params["domains"] = "elpais.com,elmundo.es,abc.es,lavanguardia.com,elconfidencial.com,elperiodico.com,larazon.es,expansion.com,eleconomista.es,cincodias.elpais.com"
    
    try:
        response = requests.get(url, params=params, timeout=10)
        response.raise_for_status()
        response.encoding = 'utf-8' # Forzar UTF-8
        data = response.json()
        
        if data.get("status") == "ok":
            articles = data.get("articles", [])
            noticias_limpias = []
            for art in articles:
                noticias_limpias.append({
                    "title": art.get("title"),
                    "description": art.get("description"),
                    "url": art.get("url"),
                    "publishedAt": art.get("publishedAt"),
                    "source": art.get("source", {}).get("name", "Fuente desconocida")
                })
            
            return noticias_limpias
        return []
    except Exception as e:
        print(f"Error al obtener noticias de NewsAPI: {e}")
        return []
