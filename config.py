"""
Configuración centralizada de la aplicación
"""
import os
from dotenv import load_dotenv

# Cargar variables de entorno
load_dotenv()

#Aqui configuramos la API de Google
GOOGLE_API_KEY = os.getenv('GOOGLE_API_KEY')
if not GOOGLE_API_KEY:
    raise ValueError("No se encontró GOOGLE_API_KEY en el archivo .env")

NEWS_API_KEY = os.getenv('NEWS_API_KEY')
if not NEWS_API_KEY:
    raise ValueError("No se encontró NEWS_API_KEY en el archivo .env")

MODEL_NAME = 'gemini-2.5-flash'

# Aqui configuramos la app como tal
APP_TITLE = "Agente IA-TFG"
APP_DESCRIPTION = "Agente de IA usando Google Gemini 2.5 Flash"
APP_VERSION = "1.0.0"

#Aqui configuramos la base de datos (PostgreSQL)
DATABASE_URL = os.getenv('DATABASE_URL')
if not DATABASE_URL:
    raise ValueError("No se encontró DATABASE_URL en el archivo .env")

#autenticacion
JWT_SECRET_KEY = os.getenv('JWT_SECRET_KEY')
if not JWT_SECRET_KEY:
    raise ValueError("No se encontró JWT_SECRET_KEY en el archivo .env")

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 24 horas (igualamos cookie y token)


#diccionario mutable con las configuraciones editables por admin en runtime
#si se reinicia el servidor, vuelven a los valores por defecto de arriba
APP_CONFIG = {
    "MODEL_NAME": MODEL_NAME,
    "APP_TITLE": APP_TITLE,
    "APP_DESCRIPTION": APP_DESCRIPTION,
    "APP_VERSION": APP_VERSION,
    "JWT_ALGORITHM": JWT_ALGORITHM,
    "ACCESS_TOKEN_EXPIRE_MINUTES": ACCESS_TOKEN_EXPIRE_MINUTES,
}

