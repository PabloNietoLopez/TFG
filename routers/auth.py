"""
Router de autenticación - Endpoints de login, registro y usuario actual
"""
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from typing import Optional, List

from models.database import get_db, Usuario
from models.schemas import (
    UserRegister, UserLogin, TokenResponse, UserResponse,
    UserPreferences, UserPreferencesUpdate, VALID_MODELS, VALID_CURRENCIES,
    UserProfileUpdate,
    AppConfigResponse, AppConfigUpdate,
    AdminUserResponse, AdminUserUpdate
)
from config import APP_CONFIG
from services.auth_service import (
    authenticate_user,
    create_user,
    create_access_token,
    decode_token,
    get_user_by_email,
    get_user_by_id,
    hash_password
)

router = APIRouter(tags=["auth"])

#esquema de seguridad Bearer
security = HTTPBearer(auto_error=False)


#obtener usuario actual

async def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db)
):
    """
    Dependency que valida el token JWT y retorna el usuario actual.
    Busca el token en el header Authorization o en las cookies.
    """
    token = None
    
    if credentials:
        token = credentials.credentials
    elif "access_token" in request.cookies:
        token = request.cookies.get("access_token")
        #eliminar el prefijo "Bearer " si existe en la cookie
        if token and token.startswith("Bearer "):
            token = token[7:]
    
    if token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No autenticado",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    payload = decode_token(token)
    
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido",
        )
    
    user = get_user_by_id(db, int(user_id))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario no encontrado",
        )
    
    return user


async def get_current_admin(
    current_user: Usuario = Depends(get_current_user)
):
    """
    Dependency que verifica que el usuario actual es administrador.
    """
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permisos de administrador"
        )
    return current_user


#endpoints

@router.post("/register", response_model=UserResponse)
async def register(user_data: UserRegister, db: Session = Depends(get_db)):
    """
    Registra un nuevo usuario.
    """
    #verifico si el email ya existe
    existing_user = get_user_by_email(db, user_data.email)
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ya existe una cuenta con este email"
        )
    
    #valido longitud de contraseña
    if len(user_data.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La contraseña debe tener al menos 6 caracteres"
        )
    
    #creo usuario
    user = create_user(db, user_data.email, user_data.password, user_data.nombre)
    
    return UserResponse(id=user.id, email=user.email, nombre=user.nombre)


@router.post("/login", response_model=TokenResponse)
async def login(response: Response, user_data: UserLogin, db: Session = Depends(get_db)):
    """
    Inicia sesión y retorna un token JWT.
    También establece una cookie segura.
    """
    user = authenticate_user(db, user_data.email, user_data.password)
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    #creo token con el id del usuario
    access_token = create_access_token(data={"sub": str(user.id)})
    
    # 24 horas = 86400 segundos
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        max_age=86400,
        samesite="lax",
        secure=False # Cambiar a True si se usa HTTPS
    )
    
    return TokenResponse(access_token=access_token)


@router.post("/logout")
async def logout(response: Response):
    """
    Cierra sesión eliminando la cookie.
    """
    response.delete_cookie("access_token")
    return {"message": "Sesión cerrada correctamente"}


@router.get("/me", response_model=UserResponse)
async def get_me(current_user = Depends(get_current_user)):
    """
    Retorna los datos del usuario autenticado.
    """
    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        nombre=current_user.nombre,
        is_admin=current_user.is_admin
    )


@router.patch("/me", response_model=UserResponse)
async def update_me(
    data: UserProfileUpdate,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Actualiza los datos del usuario (nombre, email, password).
    """
    if data.email and data.email != current_user.email:
        existing_user = get_user_by_email(db, data.email)
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ya existe una cuenta con este email"
            )
        current_user.email = data.email

    if data.nombre is not None:
        current_user.nombre = data.nombre

    if data.password:
        if len(data.password) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La contraseña debe tener al menos 6 caracteres"
            )
        current_user.password_hash = hash_password(data.password)

    try:
        db.commit()
        db.refresh(current_user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al actualizar el perfil: {str(e)}"
        )

    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        nombre=current_user.nombre,
        is_admin=current_user.is_admin
    )


@router.delete("/account")
async def delete_account(
    response: Response,
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Elimina la cuenta del usuario actual y borra su sesión.
    """
    try:
        db.delete(current_user)
        db.commit()
        response.delete_cookie("access_token")
        return {"message": "Cuenta eliminada correctamente"}
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al eliminar la cuenta: {str(e)}"
        )


@router.get("/preferences", response_model=UserPreferences)
async def get_preferences(current_user: Usuario = Depends(get_current_user)):
    """
    Devuelve las preferencias del usuario autenticado.
    """
    return UserPreferences(
        ai_model=current_user.ai_model or "gemini-2.5-flash",
        currency=current_user.currency or "EUR"
    )


@router.patch("/preferences", response_model=UserPreferences)
async def update_preferences(
    data: UserPreferencesUpdate,
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Actualiza las preferencias del usuario (modelo IA y/o divisa).
    """
    if data.ai_model is not None:
        if data.ai_model not in VALID_MODELS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Modelo no válido. Opciones: {', '.join(VALID_MODELS)}"
            )
        current_user.ai_model = data.ai_model

    if data.currency is not None:
        if data.currency not in VALID_CURRENCIES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Divisa no válida. Opciones: {', '.join(VALID_CURRENCIES)}"
            )
        current_user.currency = data.currency

    db.commit()
    db.refresh(current_user)
    return UserPreferences(
        ai_model=current_user.ai_model,
        currency=current_user.currency
    )


#endpoints de administracion

@router.get("/admin/config", response_model=AppConfigResponse)
async def get_admin_config(
    current_admin: Usuario = Depends(get_current_admin)
):
    """
    Devuelve la configuración actual de la aplicación.
    Solo accesible por administradores.
    """
    return AppConfigResponse(**APP_CONFIG)


@router.patch("/admin/config", response_model=AppConfigResponse)
async def update_admin_config(
    data: AppConfigUpdate,
    current_admin: Usuario = Depends(get_current_admin)
):
    """
    Actualiza la configuración de la aplicación en runtime.
    Solo accesible por administradores.
    Los cambios se pierden al reiniciar el servidor.
    """
    updates = data.model_dump(exclude_none=True)
    
    #validar ACCESS_TOKEN_EXPIRE_MINUTES si se envía
    if "ACCESS_TOKEN_EXPIRE_MINUTES" in updates:
        val = updates["ACCESS_TOKEN_EXPIRE_MINUTES"]
        if val < 1 or val > 43200:  # entre 1 min y 30 días
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="ACCESS_TOKEN_EXPIRE_MINUTES debe estar entre 1 y 43200"
            )
    
    #aplicar cambios al diccionario mutable
    for key, value in updates.items():
        if key in APP_CONFIG:
            APP_CONFIG[key] = value
    
    return AppConfigResponse(**APP_CONFIG)


@router.get("/admin/users", response_model=List[AdminUserResponse])
async def get_admin_users(
    current_admin: Usuario = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    """
    Lista todos los usuarios registrados.
    Solo accesible por administradores.
    """
    users = db.query(Usuario).order_by(Usuario.id).all()
    return [
        AdminUserResponse(
            id=u.id,
            email=u.email,
            nombre=u.nombre,
            ai_model=u.ai_model,
            currency=u.currency,
            is_admin=u.is_admin
        ) for u in users
    ]


@router.patch("/admin/users/{user_id}", response_model=AdminUserResponse)
async def update_admin_user(
    user_id: int,
    data: AdminUserUpdate,
    current_admin: Usuario = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    """
    Actualiza los datos de cualquier usuario.
    Solo accesible por administradores.
    """
    user = get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado"
        )

    if data.email is not None and data.email != user.email:
        existing = get_user_by_email(db, data.email)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ya existe una cuenta con este email"
            )
        user.email = data.email

    if data.nombre is not None:
        user.nombre = data.nombre

    if data.password is not None:
        if len(data.password) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La contrase\u00f1a debe tener al menos 6 caracteres"
            )
        user.password_hash = hash_password(data.password)

    if data.ai_model is not None:
        if data.ai_model not in VALID_MODELS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Modelo no v\u00e1lido. Opciones: {', '.join(VALID_MODELS)}"
            )
        user.ai_model = data.ai_model

    if data.currency is not None:
        if data.currency not in VALID_CURRENCIES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Divisa no v\u00e1lida. Opciones: {', '.join(VALID_CURRENCIES)}"
            )
        user.currency = data.currency

    if data.is_admin is not None:
        #impedir que un admin se quite sus propios permisos
        if user.id == current_admin.id and not data.is_admin:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No puedes quitarte tus propios permisos de administrador"
            )
        user.is_admin = data.is_admin

    try:
        db.commit()
        db.refresh(user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al actualizar el usuario: {str(e)}"
        )

    return AdminUserResponse(
        id=user.id,
        email=user.email,
        nombre=user.nombre,
        ai_model=user.ai_model,
        currency=user.currency,
        is_admin=user.is_admin
    )


@router.delete("/admin/users/{user_id}")
async def delete_admin_user(
    user_id: int,
    current_admin: Usuario = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    """
    Elimina un usuario. Un admin no puede eliminarse a s\u00ed mismo.
    Solo accesible por administradores.
    """
    if user_id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puedes eliminar tu propia cuenta desde el panel de admin"
        )

    user = get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado"
        )

    try:
        db.delete(user)
        db.commit()
        return {"message": f"Usuario {user.email} eliminado correctamente"}
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al eliminar el usuario: {str(e)}"
        )
