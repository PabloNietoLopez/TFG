import time
from functools import wraps
from typing import Any, Dict, Optional, Callable
import logging

logger = logging.getLogger(__name__)

# Límite de entradas por caché para evitar memory leaks en producción
_MAX_CACHE_SIZE = 500

def cache(seconds: int):
    """
    Decorador para cachear resultados de funciones en memoria.
    Crea un caché independiente para cada función decorada.
    """
    def decorator(func: Callable):
        # El caché es específico para esta función
        _cache: Dict[str, Dict[str, Any]] = {}
        
        @wraps(func)
        def wrapper(*args, **kwargs):
            # Normalizar argumentos para que el orden de listas no genere
            # claves distintas (ej: ["SPY","QQQ"] vs ["QQQ","SPY"])
            def _normalize(a):
                if isinstance(a, (list, tuple)):
                    return tuple(sorted(str(x) for x in a))
                return a
            norm_args = tuple(_normalize(a) for a in args)
            norm_kwargs = tuple(sorted((k, _normalize(v)) for k, v in kwargs.items()))
            cache_key = f"{norm_args}_{norm_kwargs}"
            now = time.time()
            
            if cache_key in _cache:
                item = _cache[cache_key]
                if now - item['timestamp'] < seconds:
                    return item['data']
                else:
                    del _cache[cache_key]
            
            # Si no está en caché o ha expirado, ejecutamos la función
            result = func(*args, **kwargs)
            
            # Solo guardamos si el resultado no es un error (opcional, pero recomendado)
            # En tus servicios, muchos devuelven diccionarios con la clave "error"
            is_error = isinstance(result, dict) and result.get("error") is True
            
            if not is_error and result is not None:
                # Evict si el caché excede el límite
                if len(_cache) >= _MAX_CACHE_SIZE:
                    # 1. Eliminar entradas expiradas
                    expired = [k for k, v in _cache.items() if now - v['timestamp'] >= seconds]
                    for k in expired:
                        del _cache[k]
                    # 2. Si sigue lleno, eliminar las más antiguas (LRU)
                    if len(_cache) >= _MAX_CACHE_SIZE:
                        oldest = sorted(_cache.items(), key=lambda x: x[1]['timestamp'])
                        for k, _ in oldest[:len(_cache) - _MAX_CACHE_SIZE + 1]:
                            del _cache[k]
                
                _cache[cache_key] = {
                    'data': result,
                    'timestamp': now
                }
            
            return result
        
        def cache_invalidate(*args, **kwargs):
            """Invalida la entrada de cache para los argumentos dados"""
            cache_key = f"{args}_{kwargs}"
            if cache_key in _cache:
                del _cache[cache_key]

        def cache_clear():
            """Limpia todo el cache de esta funcion"""
            _cache.clear()

        wrapper.cache_invalidate = cache_invalidate
        wrapper.cache_clear = cache_clear
        return wrapper
    return decorator
