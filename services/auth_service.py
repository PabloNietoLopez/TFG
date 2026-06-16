"""
Servicio de autenticación - Hash de passwords y manejo de JWT
"""
from datetime import datetime, timedelta, timezone
from typing import Optional

from pwdlib import PasswordHash
from pwdlib.hashers.bcrypt import BcryptHasher
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from config import JWT_SECRET_KEY, JWT_ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES
from models.database import Usuario

#contexto para hashear passwords con bcrypt
pwd_context = PasswordHash((BcryptHasher(),))


def hash_password(password: str) -> str:
    """Hashea una contraseña usando bcrypt"""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica si una contraseña coincide con su hash"""
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """
    Crea un token JWT con los datos proporcionados.
    Por defecto expira en ACCESS_TOKEN_EXPIRE_MINUTES.
    """
    to_encode = data.copy()
    
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)
    
    return encoded_jwt


def decode_token(token: str) -> Optional[dict]:
    """
    Decodifica un token JWT y retorna los datos.
    Retorna None si el token es inválido o ha expirado.
    """
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        return payload
    except JWTError:
        return None


def get_user_by_email(db: Session, email: str) -> Optional[Usuario]:
    """Busca un usuario por email"""
    return db.query(Usuario).filter(Usuario.email == email).first()


def get_user_by_id(db: Session, user_id: int) -> Optional[Usuario]:
    """Busca un usuario por ID"""
    return db.query(Usuario).filter(Usuario.id == user_id).first()


def create_user(db: Session, email: str, password: str, nombre: Optional[str] = None) -> Usuario:
    """
    Crea un nuevo usuario en la base de datos.
    La contraseña se hashea automáticamente.
    """
    hashed_password = hash_password(password)
    
    db_user = Usuario(
        email=email,
        password_hash=hashed_password,
        nombre=nombre
    )
    
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    
    return db_user


def authenticate_user(db: Session, email: str, password: str) -> Optional[Usuario]:
    """
    Verifica las credenciales de un usuario.
    Retorna el usuario si son correctas, None si no.
    """
    user = get_user_by_email(db, email)
    
    if not user:
        return None
    
    if not verify_password(password, user.password_hash):
        return None
    
    return user
