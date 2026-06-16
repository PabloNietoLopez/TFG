"""
Router para la API de carteras de inversión.
Endpoints para crear, listar, ver detalle, eliminar carteras
y obtener datos para gráficas.
"""
from fastapi import APIRouter, HTTPException, Depends, Request
from sqlalchemy.orm import Session
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor

from models.database import get_db, Cartera, ActivoCartera, Usuario
from models.schemas import CarteraCreate
from routers.auth import get_current_user
from services.portfolio_service import (
    calcular_valor_cartera, obtener_evolucion_cartera, buscar_tickers, validar_ticker_fecha,
    _calcular_valor_cartera_id, _obtener_evolucion_cartera_id
)

router = APIRouter()

@router.get("/verificar-activo")
def verificar_activo_endpoint(ticker: str, fecha: str, _ = Depends(get_current_user)):
    """Verifica si un activo tiene datos en una fecha dada (IPO check)"""
    return validar_ticker_fecha(ticker, fecha)




def _calcular_cartera_safe(cartera):
    """Calcula valor de una cartera con fallback para errores."""
    try:
        return calcular_valor_cartera(cartera)
    except Exception as e:
        return {
            "id": cartera.id,
            "nombre": cartera.nombre,
            "dinero_invertido": cartera.dinero_invertido,
            "valor_actual": cartera.dinero_invertido,
            "rendimiento": 0,
            "error": str(e)
        }


@router.get("/top")
def get_top_carteras(current_user: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    """Devuelve las 3 carteras más rentables del usuario (cálculo en paralelo)"""
    user_id = current_user.id
    
    carteras = db.query(Cartera).filter(Cartera.usuario_id == user_id).all()
    if not carteras:
        return []
    
    # Calcular todas las carteras EN PARALELO en vez de una por una
    with ThreadPoolExecutor(max_workers=min(len(carteras), 4)) as executor:
        resultados = list(executor.map(_calcular_cartera_safe, carteras))
    
    #ordenar por mejor rendimiento y devolver top 3
    resultados.sort(key=lambda x: x.get("rendimiento", 0), reverse=True)
    return resultados[:3]


@router.get("/buscar-ticker")
def buscar_ticker_endpoint(q: str = "", _ = Depends(get_current_user)):
    """Busca tickers para autocompletado (protegido)"""
    if not q or len(q) < 1:
        return []
    return buscar_tickers(q)


@router.get("/{cartera_id}/evolucion")
def get_evolucion_cartera(cartera_id: int, 
                                 periodo: str = "1y", 
                                 individual: bool = False,
                                 current_user: Usuario = Depends(get_current_user),
                                 db: Session = Depends(get_db)):
    """Obtiene datos de evolución histórica de una cartera para gráficas"""
    user_id = current_user.id
    
    cartera = db.query(Cartera).filter(
        Cartera.id == cartera_id,
        Cartera.usuario_id == user_id
    ).first()
    
    if not cartera:
        raise HTTPException(status_code=404, detail="Cartera no encontrada")
    
    return obtener_evolucion_cartera(cartera, periodo, individual)


@router.get("/{cartera_id}")
def get_cartera_detalle(cartera_id: int, 
                               current_user: Usuario = Depends(get_current_user),
                               db: Session = Depends(get_db)):
    """Obtiene el detalle completo de una cartera con valor actual"""
    user_id = current_user.id
    
    cartera = db.query(Cartera).filter(
        Cartera.id == cartera_id,
        Cartera.usuario_id == user_id
    ).first()
    
    if not cartera:
        raise HTTPException(status_code=404, detail="Cartera no encontrada")
    
    return calcular_valor_cartera(cartera)


@router.get("")
def get_carteras(current_user: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    """Lista todas las carteras del usuario con datos básicos (Lazy Loading)"""
    user_id = current_user.id
    
    carteras = db.query(Cartera).filter(Cartera.usuario_id == user_id).order_by(Cartera.fecha_creacion.desc()).all()
    
    resultados = []
    for cartera in carteras:
        resultados.append({
            "id": cartera.id,
            "nombre": cartera.nombre,
            "fecha_compra": cartera.fecha_compra.strftime("%Y-%m-%d"),
            "dinero_invertido": cartera.dinero_invertido,
            "valor_actual": cartera.dinero_invertido, # Placeholder
            "rendimiento": None, # Null para indicar que aún no se ha calculado
            "activos": []
        })
    
    return resultados


@router.post("")
def crear_cartera(datos: CarteraCreate, 
                         current_user: Usuario = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    """Crea una nueva cartera de inversión"""
    user_id = current_user.id
    
    # Validaciones
    if not datos.nombre or not datos.nombre.strip():
        raise HTTPException(status_code=400, detail="El nombre es obligatorio")
    
    # Comprobar si ya existe una cartera con ese nombre para el usuario
    existente = db.query(Cartera).filter(
        Cartera.usuario_id == user_id, 
        Cartera.nombre == datos.nombre.strip()
    ).first()
    if existente:
        raise HTTPException(status_code=400, detail=f"Ya tienes una cartera llamada '{datos.nombre.strip()}'. Por favor, elige un nombre diferente.")
    
    if not datos.activos or len(datos.activos) < 1:
        raise HTTPException(status_code=400, detail="Se necesita al menos un activo")
    
    if datos.dinero_invertido <= 0:
        raise HTTPException(status_code=400, detail="El dinero invertido debe ser mayor a 0")
    
    #validar que los porcentajes sumen 100
    total_porcentaje = sum(a.porcentaje for a in datos.activos)
    if abs(total_porcentaje - 100) > 0.5:
        raise HTTPException(status_code=400, detail=f"Los porcentajes deben sumar 100% (actual: {total_porcentaje}%)")
    
    #parsear fecha
    try:
        fecha_compra = datetime.strptime(datos.fecha_compra, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="Formato de fecha inválido. Usa YYYY-MM-DD")
    
    if fecha_compra >= datetime.now():
        raise HTTPException(status_code=400, detail="La fecha de compra debe ser anterior a hoy")
    
    #crear cartera en la base de datos
    nueva_cartera = Cartera(
        usuario_id=user_id,
        nombre=datos.nombre.strip(),
        fecha_compra=fecha_compra,
        dinero_invertido=datos.dinero_invertido
    )
    db.add(nueva_cartera)
    db.flush()
    
    #crear activos
    for activo_data in datos.activos:
        f_asset = datetime.strptime(activo_data.fecha_compra, "%Y-%m-%d")
        nuevo_activo = ActivoCartera(
            cartera_id=nueva_cartera.id,
            ticker=activo_data.ticker.upper().strip(),
            porcentaje=activo_data.porcentaje,
            fecha_compra=f_asset
        )
        db.add(nuevo_activo)
    
    db.commit()
    db.refresh(nueva_cartera)
    
    #calcular valor actual y devolver
    try:
        resultado = calcular_valor_cartera(nueva_cartera)
    except Exception:
        resultado = {
            "id": nueva_cartera.id,
            "nombre": nueva_cartera.nombre,
            "fecha_compra": nueva_cartera.fecha_compra.strftime("%Y-%m-%d"),
            "dinero_invertido": nueva_cartera.dinero_invertido,
            "valor_actual": nueva_cartera.dinero_invertido,
            "rendimiento": 0,
            "activos": []
        }
    
    return resultado


@router.put("/{cartera_id}")
def editar_cartera(cartera_id: int,
                          datos: CarteraCreate,
                          current_user: Usuario = Depends(get_current_user),
                          db: Session = Depends(get_db)):
    """Edita una cartera existente (nombre y activos)"""
    user_id = current_user.id

    cartera = db.query(Cartera).filter(
        Cartera.id == cartera_id,
        Cartera.usuario_id == user_id
    ).first()

    if not cartera:
        raise HTTPException(status_code=404, detail="Cartera no encontrada")

    #validaciones
    if not datos.nombre or not datos.nombre.strip():
        raise HTTPException(status_code=400, detail="El nombre es obligatorio")

    #comprobar si ya existe otra cartera con ese nombre para el usuario
    existente = db.query(Cartera).filter(
        Cartera.usuario_id == user_id,
        Cartera.nombre == datos.nombre.strip(),
        Cartera.id != cartera_id
    ).first()
    if existente:
        raise HTTPException(status_code=400, detail=f"Ya tienes una cartera llamada '{datos.nombre.strip()}'. Por favor, elige un nombre diferente.")

    if not datos.activos or len(datos.activos) < 1:
        raise HTTPException(status_code=400, detail="Se necesita al menos un activo")

    if datos.dinero_invertido <= 0:
        raise HTTPException(status_code=400, detail="El dinero invertido debe ser mayor a 0")

    #validar que los porcentajes sumen 100
    total_porcentaje = sum(a.porcentaje for a in datos.activos)
    if abs(total_porcentaje - 100) > 0.5:
        raise HTTPException(status_code=400, detail=f"Los porcentajes deben sumar 100% (actual: {total_porcentaje}%)")

    #parsear fecha
    try:
        fecha_compra = datetime.strptime(datos.fecha_compra, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="Formato de fecha inválido. Usa YYYY-MM-DD")

    #actualizar datos de la cartera
    cartera.nombre = datos.nombre.strip()
    cartera.fecha_compra = fecha_compra
    cartera.dinero_invertido = datos.dinero_invertido

    #eliminar activos antiguos a traves de la relacion ORM (evita conflictos con cascade)
    cartera.activos.clear()
    db.flush()

    #crear los nuevos activos
    for activo_data in datos.activos:
        f_asset = datetime.strptime(activo_data.fecha_compra, "%Y-%m-%d")
        nuevo_activo = ActivoCartera(
            cartera_id=cartera.id,
            ticker=activo_data.ticker.upper().strip(),
            porcentaje=activo_data.porcentaje,
            fecha_compra=f_asset
        )
        db.add(nuevo_activo)

    db.flush()
    db.commit()
    db.refresh(cartera)

    #invalidar cache para que se recalculen con los nuevos datos
    _calcular_valor_cartera_id.cache_invalidate(cartera_id)
    _obtener_evolucion_cartera_id.cache_clear()

    #calcular valor actual y devolver
    try:
        resultado = calcular_valor_cartera(cartera)
    except Exception:
        resultado = {
            "id": cartera.id,
            "nombre": cartera.nombre,
            "fecha_compra": cartera.fecha_compra.strftime("%Y-%m-%d"),
            "dinero_invertido": cartera.dinero_invertido,
            "valor_actual": cartera.dinero_invertido,
            "rendimiento": 0,
            "activos": []
        }

    return resultado


@router.delete("/{cartera_id}")
def eliminar_cartera(cartera_id: int, 
                            current_user: Usuario = Depends(get_current_user),
                            db: Session = Depends(get_db)):
    """Elimina una cartera del usuario"""
    user_id = current_user.id
    
    cartera = db.query(Cartera).filter(
        Cartera.id == cartera_id,
        Cartera.usuario_id == user_id
    ).first()
    
    if not cartera:
        raise HTTPException(status_code=404, detail="Cartera no encontrada")
    
    db.delete(cartera)
    db.commit()
    
    return {"mensaje": "Cartera eliminada correctamente"}


@router.delete("")
def eliminar_todas_carteras(current_user: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    """Elimina TODAS las carteras del usuario"""
    user_id = current_user.id
    
    try:
        db.query(Cartera).filter(Cartera.usuario_id == user_id).delete()
        db.commit()
        return {"mensaje": "Todas las carteras han sido eliminadas correctamente"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error al eliminar las carteras: {str(e)}")
