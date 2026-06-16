# Comparador de fondos de inversión basado en LLMs (TFG)

Un asistente inteligente avanzado diseñado para el análisis, búsqueda y comparación de fondos de inversión y ETFs en tiempo real. Este proyecto utiliza la potencia de **Google Gemini 2.5 Flash** para interpretar consultas en lenguaje natural y ofrecer datos financieros precisos y visualizaciones interactivas.

---

## Características Principales

- **Chat Financiero Inteligente**: Entiende preguntas complejas sobre mercados y fondos ("¿Qué ETF del S&P 500 tiene menos comisiones?").
- **Datos en Tiempo Real**: Integración con **Yahoo Finance** para obtener precios, *holdings* y métricas actualizadas, y **NewsAPI** para el contexto del sector.
- **Panel General de Patrimonio**: Dashboard interactivo con resumen de inversiones, evolución temporal (Sparklines), distribución sectorial, nivel de riesgo y noticias financieras en tiempo real.
- **Visualizaciones Interactivas**: Generación automática de gráficos para facilitar el análisis:
  - Evolución de precios con selectores de periodo (1D, 1M, YTD, 5Y...).
  - Comparativas de rendimiento entre múltiples fondos.
  - Distribución sectorial de carteras.
- **Gestión de Usuarios**: Sistema de autenticación seguro con JWT y bcrypt, y persistencia de carteras e historial.
- **Arquitectura Moderna**: Backend rápido y asíncrono construido sobre **FastAPI**.

---

## Stack Tecnológico

- **Backend**: Python 3.10+, FastAPI, Uvicorn.
- **IA / LLM**: Google Gemini 2.5 (`google-genai` SDK).
- **Datos Financieros y Noticias**: `yfinance` para mercados, **NewsAPI** para actualidad financiera en tiempo real.
- **Base de Datos**: PostgreSQL, SQLAlchemy.
- **Frontend**: HTML5, CSS3, JavaScript (Jinja2 Templates).
- **Autenticación**: JWT (JSON Web Tokens).

---

## Requisitos Previos

Asegúrate de tener instalado en tu sistema:

1.  **Python 3.10** o superior.
2.  **PostgreSQL** (base de datos relacional).
3.  Una **API Key de Google AI Studio** (puedes obtenerla [aquí](https://makersuite.google.com/app/apikey)).
4.  Una **API Key de NewsAPI** (puedes obtenerla [aquí](https://newsapi.org/)).

---

## Instalación y Configuración

Sigue estos pasos para poner en marcha el proyecto localmente:

### 1. Clonar el repositorio

```bash
git clone https://github.com/tu-usuario/tfg-agente-ia.git
cd tfg-agente-ia
```

### 2. Configurar el entorno virtual

```bash
# Crear entorno virtual
python -m venv venv

# Activar entorno (Windows)
venv\Scripts\activate

# Activar entorno (macOS/Linux)
source venv/bin/activate
```

### 3. Instalar dependencias

```bash
pip install -r requirements.txt
```

### 4. Configurar variables de entorno

Crea un archivo `.env` en la raíz del proyecto y añade las siguientes configuraciones obligatorias:

```ini
# API Key de Google (Gemini)
GOOGLE_API_KEY=tu_api_key_de_google_aqui

# API Key de NewsAPI (Noticias en tiempo real)
NEWS_API_KEY=tu_api_key_de_newsapi_aqui

# Conexión a Base de Datos PostgreSQL
# Formato: postgresql://usuario:password@localhost:puerto/nombre_base_datos
DATABASE_URL=postgresql://postgres:admin@localhost:5432/tfg_db

# (Opcional) Clave secreta para tokens JWT y Bcrypt
JWT_SECRET_KEY=tu_super_clave_secreta_segura
```

> **Nota**: Asegúrate de crear la base de datos (por ejemplo, `tfg_db`) en tu servidor PostgreSQL antes de iniciar la aplicación.

---

## Ejecución

Una vez configurado todo, inicia el servidor de desarrollo:

```bash
# Ejecutar con Uvicorn (con recarga automática)
python app.py
# O alternativamente:
uvicorn app:app --reload
```

Abre tu navegador y visita: `http://127.0.0.1:8000`

---

## Estructura del Proyecto

```
.
├── app.py              # Punto de entrada de la aplicación FastAPI
├── config.py           # Configuración y variables de entorno
├── models/             # Modelos de base de datos (SQLAlchemy)
├── routers/            # Rutas de la API (Chat, Auth)
├── services/           # Lógica de negocio (IA, Finanzas, Auth)
├── static/             # Archivos estáticos (CSS, JS, Imágenes)
├── templates/          # Plantillas HTML (Jinja2)
├── requirements.txt    # Dependencias del proyecto
└── system_prompt.md    # Definición del comportamiento del Agente
```

---

## Aviso Legal

Este proyecto es un Trabajo de Fin de Grado (TFG) y tiene fines educativos y demostrativos. La información proporcionada por el agente se basa en datos de terceros y modelos de lenguaje, por lo que **no debe considerarse como asesoramiento financiero profesional**. Siempre verifica la información antes de tomar decisiones de inversión.
