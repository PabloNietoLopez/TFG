"""
Configuración de base de datos y modelos SQLAlchemy
Contiene: conexión, sesiones, base y modelo Usuario
"""
from datetime import datetime, timezone
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Float, ForeignKey, UniqueConstraint, Boolean
from sqlalchemy.orm import sessionmaker, declarative_base, relationship

from config import DATABASE_URL

#creo el engine de sqlalchemy
engine = create_engine(
    DATABASE_URL,
    echo=False,  # Cambiar a True para ver las queries SQL en consola (debug)
    pool_pre_ping=True  # Verifica conexiones antes de usarlas
)

#creo sesiones
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

#clase padre
Base = declarative_base()


class Usuario(Base):
    """
    Tabla de usuarios para autenticación.
    """
    __tablename__ = "usuarios"
    
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    nombre = Column(String(100), nullable=True)
    
    # Preferencias de usuario
    ai_model = Column(String(100), nullable=True, default="gemini-2.5-flash")
    currency = Column(String(10), nullable=True, default="EUR")
    
    #rol de administrador
    is_admin = Column(Boolean, default=False, nullable=False)
    
    #relacion con conversaciones
    conversaciones = relationship("Conversacion", back_populates="usuario", cascade="all, delete-orphan")
    
    #relacion con carteras
    carteras = relationship("Cartera", back_populates="usuario", cascade="all, delete-orphan")

class Conversacion(Base):
    """
    Tabla de metadata de conversaciones.
    Agrupa los mensajes de una sesión de chat.
    """
    __tablename__ = "conversaciones"
    
    id = Column(Integer, primary_key=True, index=True)
    usuario_id = Column(Integer, ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False, index=True)
    titulo = Column(String(200), nullable=True)  #titulo autogenerado
    divisa = Column(String(5), nullable=True)     #divisa fijada para esta conversación (EUR/USD)
    fecha_inicio = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    ultima_actualizacion = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), index=True)
    
    #relacion inversa con usuario
    usuario = relationship("Usuario", back_populates="conversaciones")
    
    #relacion con mensajes
    mensajes = relationship("Mensaje", back_populates="conversacion", cascade="all, delete-orphan", order_by="Mensaje.fecha")


class Mensaje(Base):
    """
    Tabla de mensajes individuales dentro de una conversación.
    """
    __tablename__ = "mensajes"
    
    id = Column(Integer, primary_key=True, index=True)
    conversacion_id = Column(Integer, ForeignKey("conversaciones.id", ondelete="CASCADE"), nullable=False, index=True)
    rol = Column(String(20), nullable=False)
    contenido = Column(Text, nullable=False)  #contenido del mensaje
    fecha = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    orden = Column(Integer, nullable=True) #para garantizar el orden si la fecha es igual
    
    #relacion con conversacion
    conversacion = relationship("Conversacion", back_populates="mensajes")


class Cartera(Base):
    """
    Tabla de carteras de inversión simuladas.
    Cada cartera tiene un nombre, fecha de compra, dinero invertido y activos.
    """
    __tablename__ = "carteras"
    
    id = Column(Integer, primary_key=True, index=True)
    usuario_id = Column(Integer, ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre = Column(String(200), nullable=False)
    fecha_compra = Column(DateTime, nullable=False)  #fecha simulada de compra
    dinero_invertido = Column(Float, nullable=False)  #cantidad invertida originalmente
    fecha_creacion = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    
    #relacion inversa con usuario
    usuario = relationship("Usuario", back_populates="carteras")
    
    #relacion con activos
    activos = relationship("ActivoCartera", back_populates="cartera", cascade="all, delete-orphan")

    # Restricción: el mismo usuario no puede tener dos carteras con el mismo nombre
    __table_args__ = (UniqueConstraint('usuario_id', 'nombre', name='_usuario_nombre_uc'),)


class ActivoCartera(Base):
    """
    Activos individuales dentro de una cartera.
    Cada activo tiene un ticker y un porcentaje del dinero total asignado.
    """
    __tablename__ = "activos_cartera"
    
    id = Column(Integer, primary_key=True, index=True)
    cartera_id = Column(Integer, ForeignKey("carteras.id", ondelete="CASCADE"), nullable=False, index=True)
    ticker = Column(String(20), nullable=False)
    porcentaje = Column(Float, nullable=False)  #porcentaje del dinero asignado a este activo
    fecha_compra = Column(DateTime, nullable=False) #fecha simulada de compra individual
    
    #relacion con cartera
    cartera = relationship("Cartera", back_populates="activos")


def get_db():
    """
    Generador que proporciona una sesión de base de datos.
    Uso en FastAPI:
        @app.get("/items")
        def get_items(db: Session = Depends(get_db)):
            return db.query(Item).all()
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Crea todas las tablas definidas en los modelos."""
    Base.metadata.create_all(bind=engine)
