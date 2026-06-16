"""
Router de Chat - Endpoints para interactuar con el agente de IA
"""
import os
import re
import json
import logging
from fastapi import APIRouter, Depends, BackgroundTasks
from fastapi.responses import JSONResponse
from google import genai
from google.genai import types

from config import GOOGLE_API_KEY, MODEL_NAME
from models.schemas import MensajeChat, RespuestaChat
from models.database import Usuario, Conversacion, Mensaje, get_db
from models.database import SessionLocal
from routers.auth import get_current_user
from services.tools import FUND_TOOLS, FUNCIONES_GRAFICAS, ejecutar_funcion
from sqlalchemy.orm import Session
from datetime import datetime, timezone

# Configurar logging
logger = logging.getLogger(__name__)

# Configuración de divisas soportadas
VALID_CURRENCIES = ["EUR", "USD"]

# Cargar el system prompt desde el archivo que hemos creado para ello
def _cargar_system_prompt() -> str:
    """Carga el system prompt desde el archivo markdown"""
    prompt_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "system_prompt.md")
    with open(prompt_path, "r", encoding="utf-8") as f:
        return f.read()

SYSTEM_PROMPT = _cargar_system_prompt()

# Crear router para el chat
router = APIRouter(tags=["chat"])

# Cliente de Gemini
client = genai.Client(api_key=GOOGLE_API_KEY)

def generar_titulo_conversacion(conversation_id: int, mensaje_usuario: str, respuesta_ia: str, model_name: str = MODEL_NAME):
    """
    Genera un titulo corto para la conversacion usando gemini en segundo plano
    """
    db = SessionLocal()
    try:
        #promt para generar titulo con la ia
        prompt_titulo = f"""
        Genera un título MUY CORTO (máximo 4-5 palabras) para una conversación que empieza así:
        Usuario: {mensaje_usuario[:500]}
        IA: {respuesta_ia[:500]}
        
        Solo devuelve el título, sin comillas ni texto adicional.
        """
        
        #cliente de gemini, intentamos usar el global o creamo uno nuevo
        client_bg = genai.Client(api_key=GOOGLE_API_KEY)
        response = client_bg.models.generate_content(
            model=model_name,
            contents=prompt_titulo
        )
        
        titulo = response.text.strip()
        if len(titulo) > 50:
            titulo = titulo[:47] + "..."
            
        #actualizamos titulo en la base de datos
        conversacion = db.query(Conversacion).filter(Conversacion.id == conversation_id).first()
        if conversacion:
            conversacion.titulo = titulo
            db.commit()
    except Exception as e:
        logger.error(f"Error generando título: {e}")
    finally:
        db.close()

@router.post("/chat", response_model=RespuestaChat)
async def chat(
    mensaje_chat: MensajeChat,
    background_tasks: BackgroundTasks,
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Punto de entrada para enviar mensajes al agente de IA.
    Incluye function calling con tools de datos financieros.
    """
    try:
        # Determinar el modelo a usar según preferencia del usuario
        user_model = (current_user.ai_model or MODEL_NAME) if current_user.ai_model else MODEL_NAME

        conversation_id = mensaje_chat.conversation_id
        
        #gestion conversacion
        conversation = None
        if conversation_id:
            conversation = db.query(Conversacion).filter(
                Conversacion.id == conversation_id,
                Conversacion.usuario_id == current_user.id
            ).first()
            
            if not conversation:
                conversation_id = None
        
        if not conversation_id:
            # Nueva conversación: determinamos la divisa inicial
            initial_currency = mensaje_chat.currency or current_user.currency or "EUR"
            if initial_currency not in VALID_CURRENCIES:
                initial_currency = "EUR"
            
            conversation = Conversacion(
                usuario_id=current_user.id,
                titulo="Nueva conversación",
                divisa=initial_currency
            )
            db.add(conversation)
            db.commit()
            db.refresh(conversation)
            conversation_id = conversation.id
        else:
            # Conversación existente: si no tiene divisa (legada), la fijamos ahora
            if not conversation.divisa:
                current_pref = mensaje_chat.currency or current_user.currency or "EUR"
                conversation.divisa = current_pref if current_pref in VALID_CURRENCIES else "EUR"
                db.commit()
            
        # Construir historial del system prompt con la fecha y HORA actual inyectada
        dias_semana = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
        ahora = datetime.now()
        dia_nombre = dias_semana[ahora.weekday()]
        current_date_str = ahora.strftime("%d/%m/%Y")
        current_time_str = ahora.strftime("%H:%M")
        # Obtener divisa fijada de la conversación (Fuente de Verdad absoluta para este chat)
        user_currency = conversation.divisa or "EUR"
        currency_symbol = "€" if user_currency == "EUR" else "$"
        currency_instruction = (
            f"DIVISA DEL USUARIO: {user_currency}. "
            f"Usa siempre el símbolo '{currency_symbol}' al expresar valores monetarios. "
            f"Convierte los precios de fondos (que suelen cotizar en USD) a {user_currency} si es necesario."
        )
        prompt_con_fecha = f"{SYSTEM_PROMPT}\n\nFECHA ACTUAL: {dia_nombre}, {current_date_str} {current_time_str}\n{currency_instruction}"
        
        historial_gemini = [
            types.Content(
                role='user',
                parts=[types.Part(text=prompt_con_fecha)]
            ),
            types.Content(
                role='model',
                parts=[types.Part(text="Entendido. Soy tu asistente especializado en fondos de inversión. ¿En qué puedo ayudarte hoy?")]
            )
        ]
        
        #obtengo mensajes de la BD
        mensajes_db = db.query(Mensaje).filter(
            Mensaje.conversacion_id == conversation_id
        ).order_by(Mensaje.fecha.desc(), Mensaje.id.desc()).limit(20).all()
        
        mensajes_db.reverse()
        
        for msg in mensajes_db:
            historial_gemini.append(types.Content(
                role=msg.rol,
                parts=[types.Part(text=msg.contenido)]
            ))
            
        #mapeo orden e inserto mensaje usuario
        ultimo_mensaje = db.query(Mensaje).filter(
            Mensaje.conversacion_id == conversation_id
        ).order_by(Mensaje.orden.desc()).first()
        
        nuevo_orden = (ultimo_mensaje.orden + 1) if ultimo_mensaje and ultimo_mensaje.orden is not None else 1
        
        nuevo_mensaje_usuario = Mensaje(
            conversacion_id=conversation_id,
            rol='user',
            contenido=mensaje_chat.mensaje,
            fecha=datetime.now(timezone.utc),
            orden=nuevo_orden
        )
        db.add(nuevo_mensaje_usuario)
        
        historial_gemini.append(types.Content(
            role='user',
            parts=[types.Part(text=mensaje_chat.mensaje)]
        ))
        
        # Generar respuesta con Gemini
        config = types.GenerateContentConfig(
            tools=[FUND_TOOLS]
        )
        
        respuesta = client.models.generate_content(
            model=user_model,
            contents=historial_gemini,
            config=config
        )

        # Loop de function calling (máximo 5 iteraciones)
        max_iteraciones = 5
        iteracion = 0
        graficas_generadas = []
        graficas_ids = set()
        cartera_creada_info = None

        while iteracion < max_iteraciones:
            iteracion += 1
            
            # Guard: verificar que la respuesta tenga contenido válido
            if not respuesta.candidates or not respuesta.candidates[0].content:
                logger.warning("Respuesta vacía de Gemini en iteración %d", iteracion)
                break

            # Verificar function calls
            function_calls = []
            if respuesta.candidates[0].content.parts:
                for part in respuesta.candidates[0].content.parts:
                    if hasattr(part, 'function_call') and part.function_call:
                        function_calls.append(part.function_call)
            
            if not function_calls:
                break
                
            # Añadir respuesta intermedia al historial (Tool Call)
            historial_gemini.append(respuesta.candidates[0].content)
            
            # Ejecutar cada function call
            function_responses = []
            for fc in function_calls:
                nombre_funcion = fc.name
                argumentos = dict(fc.args) if fc.args else {}
                
                # Ejecutar (ahora es asíncrona)
                resultado = await ejecutar_funcion(nombre_funcion, argumentos, current_user.id)
                
                if nombre_funcion == "crear_cartera" and not resultado.get("error"):
                    c_id = resultado.get("cartera_id")
                    c_mensaje = resultado.get("mensaje", "")
                    c_nombre = c_mensaje.split("'")[1] if "'" in c_mensaje else "Ver Cartera"
                    cartera_creada_info = {"id": c_id, "nombre": c_nombre}

                if nombre_funcion in FUNCIONES_GRAFICAS and not resultado.get("error"):
                    grafica_id = f"{nombre_funcion}_{json.dumps(argumentos, sort_keys=True)}"
                    if grafica_id not in graficas_ids:
                        graficas_ids.add(grafica_id)
                        graficas_generadas.append(resultado)
                
                function_responses.append(
                    types.Part(
                        function_response=types.FunctionResponse(
                            name=nombre_funcion,
                            response=resultado
                        )
                    )
                )
                
            # Añadir resultados al historial
            historial_gemini.append(types.Content(
                role='user',
                parts=function_responses
            ))

            # Generar nueva respuesta con los resultados
            respuesta = client.models.generate_content(
                model=user_model,
                contents=historial_gemini,
                config=config
            )

        # Extraer texto de la respuesta para la IA
        texto_respuesta = ""
        if respuesta.candidates:
            parts = respuesta.candidates[0].content.parts or []
            for part in parts:
                if hasattr(part, 'text') and part.text:
                    texto_respuesta += part.text
        
        if not texto_respuesta:
            texto_respuesta = "Lo siento, no he podido obtener información suficiente sobre ese tema. Por favor, intenta ser más específico o prueba con otra pregunta."

        # Detectar si se creó una cartera para añadir el tag especial
        if cartera_creada_info:
            texto_respuesta += f"\n\n[PORTFOLIO_LINK]{cartera_creada_info['nombre']}|{cartera_creada_info['id']}[/PORTFOLIO_LINK]"

        #adjuntar graficas si las hay
        if graficas_generadas:
            for grafica in graficas_generadas:
                # Embeber la divisa activa del usuario en el momento de generación,
                # así el frontend reproduce el chart con la misma divisa siempre
                grafica["display_currency"] = user_currency
                texto_respuesta += f"\n\n[CHART_DATA]{json.dumps(grafica)}[/CHART_DATA]"

        #guardamos mensaje del modelo en BD
        nuevo_mensaje_modelo = Mensaje(
            conversacion_id=conversation_id,
            rol='model',
            contenido=texto_respuesta,
            fecha=datetime.now(timezone.utc),
            orden=nuevo_orden + 1
        )
        db.add(nuevo_mensaje_modelo)
        
        conversation.ultima_actualizacion = datetime.now(timezone.utc)
        db.commit()

        #generamos titulo en segundo plano si es nueva conversacion
        if conversation.titulo == "Nueva conversación":
            background_tasks.add_task(
                generar_titulo_conversacion, 
                conversation_id, 
                mensaje_chat.mensaje, 
                texto_respuesta,
                user_model
            )

        return RespuestaChat(
            respuesta=texto_respuesta,
            conversation_id=conversation_id,
            session_id=str(conversation_id)
        )

    except Exception as e:
        db.rollback()
        logger.error(f"Error en chat: {str(e)}")
        return JSONResponse(
            status_code=500,
            content={"error": f"Error al procesar el mensaje: {str(e)}"}
        )


@router.get("/chat/{conversation_id}/history")
async def get_conversation_history(
    conversation_id: int,
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Obtiene el historial de mensajes de una conversación
    """
    #verificar propiedad
    conversation = db.query(Conversacion).filter(
        Conversacion.id == conversation_id,
        Conversacion.usuario_id == current_user.id
    ).first()
    
    if not conversation:
        return JSONResponse(status_code=404, content={"error": "Conversación no encontrada"})
        
    #obtengo mensajes
    mensajes = db.query(Mensaje).filter(
        Mensaje.conversacion_id == conversation_id
    ).order_by(Mensaje.fecha, Mensaje.id).all()
    
    formatted_messages = []
    for msg in mensajes:
        formatted_messages.append({
            "role": msg.rol,
            "content": msg.contenido,
            "timestamp": msg.fecha.isoformat()
        })
        
    return formatted_messages


@router.get("/conversations")
async def get_conversations(
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Obtiene la lista de conversaciones del usuario
    """
    conversations = db.query(Conversacion).filter(
        Conversacion.usuario_id == current_user.id
    ).order_by(Conversacion.ultima_actualizacion.desc()).all()
    
    return [
        {
            "id": c.id,
            "title": c.titulo,
            "updated_at": c.ultima_actualizacion.isoformat()
        }
        for c in conversations
    ]


@router.delete("/chat/{conversation_id}")
async def limpiar_chat(
    conversation_id: int,
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Endpoint para eliminar una conversación
    """
    conversation = db.query(Conversacion).filter(
        Conversacion.id == conversation_id,
        Conversacion.usuario_id == current_user.id
    ).first()
    
    if conversation:
        db.delete(conversation)
        db.commit()
        return {"message": "Conversación eliminada", "conversation_id": conversation_id}
    
    return JSONResponse(status_code=404, content={"error": "Conversación no encontrada"})


@router.delete("/conversations")
async def eliminar_todas_conversaciones(
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Elimina TODAS las conversaciones del usuario
    """
    try:
        db.query(Conversacion).filter(Conversacion.usuario_id == current_user.id).delete()
        db.commit()
        return {"message": "Todas las conversaciones han sido eliminadas"}
    except Exception as e:
        db.rollback()
        logger.error(f"Error eliminando todas las conversaciones: {e}")
        return JSONResponse(status_code=500, content={"error": "No se pudieron eliminar las conversaciones"})


# Regex para validar formato de ticker (letras, números, guiones, puntos, ^, =)
_TICKER_REGEX = re.compile(r'^[A-Za-z0-9\.\-\^=]{1,12}$')

@router.get("/chart/period/{ticker}/{periodo}")
async def obtener_periodo_grafica(ticker: str, periodo: str):
    """
    Endpoint para cargar datos de un período específico bajo demanda.
    Se usa cuando el usuario cambia de pestaña en una gráfica de precios.
    """
    if not _TICKER_REGEX.match(ticker):
        return JSONResponse(status_code=400, content={"error": True, "mensaje": "Ticker inválido"})

    from services.fund_service import obtener_datos_periodo_individual
    
    try:
        result = obtener_datos_periodo_individual(ticker, periodo)
        return JSONResponse(content=result)
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": True, "mensaje": str(e)}
        )


@router.get("/chart/period-multiple/{periodo}")
async def obtener_periodo_grafica_multiple(periodo: str, tickers: str):
    """
    Endpoint para cargar datos de un período para múltiples fondos bajo demanda.
    Los tickers se pasan como parámetro de query separados por coma.
    Ejemplo: /api/chart/period-multiple/1y?tickers=SPY,QQQ,VTI
    """
    from services.fund_service import obtener_datos_periodo_multiple
    
    try:
        tickers_list = [t.strip() for t in tickers.split(",") if t.strip()]
        if len(tickers_list) < 2:
            return JSONResponse(
                status_code=400,
                content={"error": True, "mensaje": "Se necesitan al menos 2 tickers"}
            )
        result = obtener_datos_periodo_multiple(tickers_list, periodo)
        return JSONResponse(content=result)
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": True, "mensaje": str(e)}
        )
