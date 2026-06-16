"""
Archivo principal, este es el punto de entrada de toda la app
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import uvicorn

from config import APP_TITLE, APP_DESCRIPTION, APP_VERSION, MODEL_NAME
from routers.chat import router as chat_router
from routers.auth import router as auth_router
from routers.panel_general import router as panel_general_router
from routers.carteras import router as carteras_router
from models.database import init_db
from services.auth_service import decode_token

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Inicializa la BD al arrancar"""
    init_db()
    yield


# Creamos la app FastAPI
app = FastAPI(
    title=APP_TITLE,
    description=APP_DESCRIPTION,
    version=APP_VERSION,
    lifespan=lifespan
)

# Configuramos archivos estáticos y plantillas
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates") #Para meter datos python dentro de html de forma dinamica

# Incluir routers
app.include_router(chat_router, prefix="/api")
app.include_router(auth_router, prefix="/api/auth")
app.include_router(panel_general_router, prefix="/api")
app.include_router(carteras_router, prefix="/api/carteras")

#Pagina de inicio
@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    token = request.cookies.get("access_token")
    user_is_logged_in = False
    if token and decode_token(token):
        user_is_logged_in = True

    return templates.TemplateResponse(request, "index.html", {"user_is_logged_in": user_is_logged_in})


#Pagina de chat y shell para otras secciones
@app.get("/chat", response_class=HTMLResponse)
@app.get("/panel_general", response_class=HTMLResponse)
@app.get("/carteras", response_class=HTMLResponse)
@app.get("/ajustes", response_class=HTMLResponse)
@app.get("/perfil", response_class=HTMLResponse)
async def shell_page(request: Request):
    token = request.cookies.get("access_token")
    if not token or not decode_token(token):
        return RedirectResponse("/")
        
    return templates.TemplateResponse(request, "base.html", {"conversation_id": None, "cartera_id": None})

@app.get("/carteras/{cartera_id}", response_class=HTMLResponse)
async def carteras_id_page(request: Request, cartera_id: int):
    token = request.cookies.get("access_token")
    if not token or not decode_token(token):
        return RedirectResponse("/")
        
    return templates.TemplateResponse(request, "base.html", {"conversation_id": None, "cartera_id": cartera_id})

@app.get("/chat/{conversation_id}", response_class=HTMLResponse)
async def chat_conversation(request: Request, conversation_id: int):
    token = request.cookies.get("access_token")
    if not token or not decode_token(token):
        return RedirectResponse("/")
        
    return templates.TemplateResponse(request, "base.html", {"conversation_id": conversation_id, "cartera_id": None})


#Pagina de login
@app.get("/login", response_class=HTMLResponse)
async def login_page(request: Request):
    token = request.cookies.get("access_token")
    if token and decode_token(token):
        return RedirectResponse("/panel_general")
        
    return templates.TemplateResponse(request, "auth.html")


#Pagina de register
@app.get("/register", response_class=HTMLResponse)
async def register_page(request: Request):
    token = request.cookies.get("access_token")
    if token and decode_token(token):
        return RedirectResponse("/panel_general")

    return templates.TemplateResponse(request, "auth.html")


@app.get("/api/health")
async def health_check():
    """Verifica que la API está funcionando"""
    return {"status": "ok", "model": MODEL_NAME}


# Rutas de secciones (fragmentos HTML para carga dinámica)

def _require_auth(request: Request):
    """Helper: devuelve el token decodificado o None si no está autenticado."""
    token = request.cookies.get("access_token")
    return decode_token(token) if token else None

@app.get("/sections/panel_general", response_class=HTMLResponse)
async def section_panel_general(request: Request):
    if not _require_auth(request):
        return RedirectResponse("/")
    return templates.TemplateResponse(request, "sections/panel_general.html")

@app.get("/sections/chat", response_class=HTMLResponse)
async def section_chat(request: Request):
    if not _require_auth(request):
        return RedirectResponse("/")
    return templates.TemplateResponse(request, "sections/chat_section.html")

@app.get("/sections/carteras", response_class=HTMLResponse)
async def section_carteras(request: Request):
    if not _require_auth(request):
        return RedirectResponse("/")
    return templates.TemplateResponse(request, "sections/carteras.html")

@app.get("/sections/ajustes", response_class=HTMLResponse)
async def section_ajustes(request: Request):
    if not _require_auth(request):
        return RedirectResponse("/")
    return templates.TemplateResponse(request, "sections/ajustes.html")

@app.get("/sections/perfil", response_class=HTMLResponse)
async def section_perfil(request: Request):
    if not _require_auth(request):
        return RedirectResponse("/")
    return templates.TemplateResponse(request, "perfil.html")


#uvicorn indica app.py y la variable app
if __name__ == "__main__":
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)