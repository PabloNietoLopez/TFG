"""
Schemas Pydantic para validación de datos en la API
"""
from pydantic import BaseModel, EmailStr
from typing import Optional, List


#Squemas del chat para la IA
class MensajeChat(BaseModel):
    """Modelo para las peticiones de chat"""
    mensaje: str
    conversation_id: Optional[int] = None
    session_id: Optional[str] = None
    currency: Optional[str] = None  # Divisa activa en el cliente al enviar el mensaje

class RespuestaChat(BaseModel):
    """Modelo para la respuesta del chat"""
    respuesta: str
    conversation_id: int
    session_id: str


#squemas de autenticación

class UserRegister(BaseModel):
    """Datos para registrar un usuario"""
    email: EmailStr
    password: str
    nombre: Optional[str] = None


class UserLogin(BaseModel):
    """Datos para iniciar sesión"""
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    """Respuesta con token JWT"""
    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    """Datos del usuario (sin password)"""
    id: int
    email: str
    nombre: Optional[str] = None
    is_admin: bool = False

class UserProfileUpdate(BaseModel):
    """Datos para actualizar el perfil del usuario"""
    nombre: Optional[str] = None
    email: Optional[EmailStr] = None
    password: Optional[str] = None


#esquemas de carteras de inversion

class ActivoCarteraCreate(BaseModel):
    """Un activo dentro de una cartera nueva"""
    ticker: str
    porcentaje: float  #porcentaje del dinero asignado (o calculado)
    cifra: Optional[float] = None #Dinero directo asignado (opcional)
    fecha_compra: str #fecha simulada de compra individual

class CarteraCreate(BaseModel):
    """Datos para crear una cartera nueva"""
    nombre: str
    fecha_compra: str  #formato YYYY-MM-DD
    dinero_invertido: float
    activos: List[ActivoCarteraCreate]  #minimo 1 activo


# Esquemas de preferencias de usuario
VALID_MODELS = {"gemini-2.5-flash", "gemini-2.5-pro"}
VALID_CURRENCIES = {"EUR", "USD"}

class UserPreferences(BaseModel):
    """Preferencias actuales del usuario"""
    ai_model: Optional[str] = "gemini-2.5-flash"
    currency: Optional[str] = "EUR"

class UserPreferencesUpdate(BaseModel):
    """Datos para actualizar las preferencias del usuario"""
    ai_model: Optional[str] = None
    currency: Optional[str] = None


#esquemas de configuracion de administrador

class AppConfigResponse(BaseModel):
    """Configuración actual de la aplicación (solo lectura para admin)"""
    MODEL_NAME: str
    APP_TITLE: str
    APP_DESCRIPTION: str
    APP_VERSION: str
    JWT_ALGORITHM: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int

class AppConfigUpdate(BaseModel):
    """Datos para actualizar la configuración de la app (admin)"""
    MODEL_NAME: Optional[str] = None
    APP_TITLE: Optional[str] = None
    APP_DESCRIPTION: Optional[str] = None
    APP_VERSION: Optional[str] = None
    JWT_ALGORITHM: Optional[str] = None
    ACCESS_TOKEN_EXPIRE_MINUTES: Optional[int] = None


#eesquemas de gestión de usuarios (admin)

class AdminUserResponse(BaseModel):
    """Datos de un usuario visibles para el administrador"""
    id: int
    email: str
    nombre: Optional[str] = None
    ai_model: Optional[str] = None
    currency: Optional[str] = None
    is_admin: bool = False

class AdminUserUpdate(BaseModel):
    """Datos que un administrador puede actualizar de cualquier usuario"""
    nombre: Optional[str] = None
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    ai_model: Optional[str] = None
    currency: Optional[str] = None
    is_admin: Optional[bool] = None
