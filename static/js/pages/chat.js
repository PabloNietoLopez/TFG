import '../modules/config.js';
import * as auth from '../modules/auth.js';
import * as ui from '../modules/ui.js';
import * as api from '../modules/api.js';
import * as charts from '../modules/charts.js';
import { Sidebar } from '../components/sidebar.js';
import { getCurrency } from '../modules/currency.js';

// Mapa de roles
const ROLE_MAP = {
    'user': 'user',
    'model': 'bot'
};

let _state = null;
let _popstateRegistered = false;
let _pageshowtRegistered = false;
let _quizCache = {}; // Caché para guardar el último quiz pendiente por conversationId

/**
 * Destruye todas las instancias de Chart.js en el contenedor de mensajes
 * para liberar memoria y listeners antes de limpiar el DOM.
 */
function destroyAllCharts() {
    if (!_state || !_state.chatMessages) return;
    const canvases = _state.chatMessages.querySelectorAll('canvas');
    canvases.forEach(c => {
        const chart = (typeof Chart !== 'undefined') ? Chart.getChart(c) : null;
        if (chart) chart.destroy();
    });
}

// Handler registrado una sola vez
async function handlePopstate() {
    if (!_state) return;
    const path = window.location.pathname;
    const match = path.match(/\/chat\/(\d+)/);

    if (match) {
        const newId = parseInt(match[1]);
        if (_state.currentConversationId !== newId) {
            _state.currentConversationId = newId;
            Sidebar.setCurrentId(newId);
            await loadConversationHistory(newId);
        }
    } else if (path === '/chat' || path === '/chat/') {
        if (_state.currentConversationId !== null) {
            _state.currentConversationId = null;
            Sidebar.setCurrentId(null);

            destroyAllCharts();
            _state.chatMessages.innerHTML = '';
            _state.chatInterface.style.display = 'none';

            if (_state.quizContainer) _state.quizContainer.style.display = 'none';
            if (_state.inputWrapper) _state.inputWrapper.style.display = 'block';
            if (_state.messageInput) _state.messageInput.disabled = false;

            if (_state.welcomeScreen) {
                _state.welcomeScreen.style.display = 'flex';
                _state.welcomeScreen.style.opacity = '1';
            }
            if (_state.welcomeInput) {
                _state.welcomeInput.value = '';
                ui.autoResizeTextarea(_state.welcomeInput);
                _state.welcomeInput.focus();
            }
            _state.isFirstMessage = true;
        }
    }
}


// Funciones helper (usan _state)

function addMessage(text, type, shouldScroll = true, shouldAnimate = true, isHistory = false) {
    const { chatMessages } = _state;

    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${type}-message`;
    if (!shouldAnimate) messageDiv.classList.add('no-animation');

    if (type !== 'user') {
        const avatar = document.createElement('div');
        avatar.className = 'message-avatar';
        const avatarImg = document.createElement('img');
        avatarImg.src = '/static/images/logo.svg';
        avatarImg.alt = 'Asistente';
        avatarImg.style.cssText = 'width:100%;height:100%;object-fit:contain;';
        avatar.appendChild(avatarImg);
        messageDiv.appendChild(avatar);
    }

    const content = document.createElement('div');
    content.className = 'message-content';

    if (type !== 'user') {
        const header = document.createElement('div');
        header.className = 'message-header';

        const author = document.createElement('span');
        author.className = 'message-author';
        author.textContent = 'Asistente de Fondos de Inversión';

        const time = document.createElement('span');
        time.className = 'message-time';
        time.textContent = ui.getCurrentTime();

        header.appendChild(author);
        header.appendChild(time);
        content.appendChild(header);
    }

    const messageText = document.createElement('div');
    messageText.className = 'message-text';

    if (type === 'user') {
        if (text.startsWith('[Respuestas al cuestionario]')) {
            // Alineación absoluta a la derecha forzando el contenedor
            messageDiv.style.cssText = 'background: transparent !important; box-shadow: none !important; padding: 0 !important; display: flex !important; justify-content: flex-end !important; width: 100% !important; margin-bottom: 20px !important; border: none !important;';
            content.style.cssText = 'background: transparent !important; padding: 0 !important; border: none !important; width: 100% !important; max-width: 100% !important; display: flex !important; justify-content: flex-end !important;';
            messageText.style.cssText = 'background: transparent !important; padding: 0 !important; border: none !important; width: 100% !important; display: flex !important; justify-content: flex-end !important;';

            renderStaticQuizResponse(text, messageText);
        } else if (text.startsWith('[Consulta Noticia]')) {
            messageDiv.style.cssText = 'background: transparent !important; box-shadow: none !important; padding: 0 !important; display: flex !important; justify-content: flex-end !important; width: 100% !important; margin-bottom: 20px !important; border: none !important;';
            content.style.cssText = 'background: transparent !important; padding: 0 !important; border: none !important; width: 100% !important; max-width: 100% !important; display: flex !important; justify-content: flex-end !important;';
            messageText.style.cssText = 'background: transparent !important; padding: 0 !important; border: none !important; width: 100% !important; display: flex !important; justify-content: flex-end !important;';

            renderNewsQuery(text, messageText);
        } else {
            messageText.textContent = text;
        }
    } else {
        const chartData = charts.extractChartData(text);
        let cleanText = text;

        let quizData = null;
        const quizMatch = cleanText.match(/\[QUIZ_DATA\]([\s\S]*?)\[\/QUIZ_DATA\]/);
        if (quizMatch) {
            try {
                quizData = JSON.parse(quizMatch[1]);
            } catch (e) {
                console.error("Error parseando quiz info:", e);
            }
            // SIEMPRE eliminamos el bloque del texto visible, 
            // falle o no el parseo, para no mostrar basura al usuario
            cleanText = cleanText.replace(quizMatch[0], '');
        }

        if (chartData.length > 0) {
            cleanText = cleanText.replace(/\[CHART_DATA\]([\s\S]*?)\[\/CHART_DATA\]/g, '');
            cleanText = cleanText.replace(/```json\s*\{[\s\S]*?"chart_data"[\s\S]*?\}\s*```/g, '');
            cleanText = cleanText.replace(/```json\s*\{[\s\S]*?"chart_config"[\s\S]*?\}\s*```/g, '');
        }
        let portfolioData = null;
        const portfolioRegex = /\[PORTFOLIO_LINK\]([\s\S]*?)\[\/PORTFOLIO_LINK\]/g;
        let pMatch;
        while ((pMatch = portfolioRegex.exec(cleanText)) !== null) {
            const content = pMatch[1];
            if (content.includes('|')) {
                const parts = content.split('|');
                portfolioData = {
                    name: parts[0].trim(),
                    id: parts[1].trim()
                };
                cleanText = cleanText.replace(pMatch[0], '').trim();
            }
        }

        if (window.marked) {
            messageText.innerHTML = window.marked.parse(cleanText);
        } else {
            messageText.textContent = cleanText;
        }

        if (portfolioData) {
            const linkBox = document.createElement('div');
            linkBox.className = 'portfolio-link-card';
            linkBox.style.cssText = `
                margin-top: 15px;
                background: white;
                border: 1px solid var(--border);
                border-radius: 12px;
                padding: 12px 16px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: pointer;
                transition: all 0.2s ease;
            `;
            linkBox.innerHTML = `
                <div style="display: flex; align-items: center; gap: 12px;">
                    <div>
                        <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 500; text-transform: uppercase; letter-spacing: 0.02em;">Cartera Creada</div>
                        <div style="font-size: 0.95rem; color: var(--text-primary); font-weight: 700;">${portfolioData.name}</div>
                    </div>
                </div>
                <div style="color: var(--primary); font-weight: 600; font-size: 0.85rem; display: flex; align-items: center; gap: 4px;">
                    Ver ahora
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                </div>
            `;

            linkBox.addEventListener('mouseenter', () => {
                linkBox.style.background = 'var(--bg-accent)';
                linkBox.style.borderColor = 'var(--primary-light)';
            });
            linkBox.addEventListener('mouseleave', () => {
                linkBox.style.background = 'white';
                linkBox.style.borderColor = 'var(--border)';
            });

            linkBox.addEventListener('click', () => {
                // Navegar a carteras y seleccionar la creada
                if (window.AppController) {
                    window.AppController.navigateTo('carteras');
                    // Esperar un poco a que cargue la sección
                    setTimeout(() => {
                        document.dispatchEvent(new CustomEvent('selectCartera', { detail: portfolioData.id }));
                    }, 500);
                } else {
                    window.location.href = `/carteras?select=${portfolioData.id}`;
                }
            });

            messageText.appendChild(linkBox);
        }

        // Si la IA manda SOLO el quiz sin texto, ponemos un fallback para que no quede el mensaje vacío
        if (!cleanText || cleanText.length === 0) {
            messageText.textContent = "He preparado un breve cuestionario para poder ayudarte mejor. Por favor, complétalo en tu panel de entrada:";
            cleanText = messageText.textContent;
        }

        if (chartData.length > 0) {
            chartData.forEach((data, index) => {
                const chartContainer = charts.createChartContainer(data, index);
                messageText.appendChild(chartContainer);
            });
        }

        if (quizData) {
            if (!isHistory) {
                renderQuizInInput(quizData);
            } else if (_state.currentConversationId) {
                // Al cargar historial, guardamos el quiz. Pero si después en el historial 
                // aparece un mensaje del usuario empezando con [Respuestas al cuestionario], 
                // entonces sabremos que ya no debe mostrarse.
                _quizCache[_state.currentConversationId] = quizData;
            }
        }
    }

    // Si el usuario ya respondió en el historial, invalidamos el quiz de la caché
    if (isHistory && type === 'user' && text.startsWith('[Respuestas al cuestionario]')) {
        if (_state.currentConversationId) {
            delete _quizCache[_state.currentConversationId];
        }
    }

    content.appendChild(messageText);
    messageDiv.appendChild(content);
    chatMessages.appendChild(messageDiv);

    if (shouldScroll && type === 'user') {
        ui.scrollToBottom(chatMessages);
    }
}

async function loadConversationHistory(conversationId) {
    const { chatMessages, chatInterface, welcomeScreen } = _state;

    try {
        welcomeScreen.style.display = 'none';
        chatInterface.style.display = 'block';
        chatInterface.style.opacity = '0';
        chatInterface.style.transition = 'none';

        destroyAllCharts();
        chatMessages.innerHTML = '';

        if (_state.quizContainer) _state.quizContainer.style.display = 'none';
        if (_state.inputWrapper) _state.inputWrapper.style.display = 'block';
        if (_state.messageInput) _state.messageInput.disabled = false;

        const response = await api.get(`/api/chat/${conversationId}/history`);

        if (!response.ok) {
            if (response.status === 404) {
                ui.showToast('Conversación no encontrada', 'error');
                window.history.pushState({}, '', '/chat');
                _state.currentConversationId = null;
                chatInterface.style.display = 'none';
                welcomeScreen.style.display = 'flex';
                welcomeScreen.style.opacity = '1';
                return;
            }
            throw new Error('Error al cargar historial');
        }

        const messages = await response.json();

        if (messages.length > 0) {
            messages.forEach(msg => {
                const role = ROLE_MAP[msg.role] || 'user';
                addMessage(msg.content, role, false, false, true);
            });
            _state.isFirstMessage = false;
            ui.scrollToBottom(chatMessages, true);
        }

        requestAnimationFrame(() => {
            chatInterface.style.transition = 'opacity 0.3s ease';
            chatInterface.style.opacity = '1';

            // RESTAURAR QUIZ SOLO SI ERA EL ÚLTIMO MENSAJE DEL BOT Y NO FUE RESPONDIDO
            if (conversationId && _quizCache[conversationId]) {
                renderQuizInInput(_quizCache[conversationId]);
            }
        });

    } catch (error) {
        console.error('Error loading history:', error);
        ui.showToast('Error al cargar el historial', 'error');
        chatInterface.style.opacity = '1';
    }
}

async function checkAPIHealth() {
    try {
        const response = await fetch('/api/health');
        const data = await response.json();
        console.log('API Status:', data);
    } catch (error) {
        console.error('API no disponible:', error);
        ui.showToast('Error de conexión con el servidor', 'error');
    }
}


// Funcion principal de inicialización (llamada por app.js)
export async function initChat(conversationId) {
    // Verificar autenticación
    const isAuthenticated = await auth.verificarAutenticacion();
    if (!isAuthenticated) {
        window.location.replace('/');
        return;
    }

    // Obtener elementos del DOM (siempre frescos tras la inyección del HTML)
    const chatForm = document.getElementById('chatForm');
    const messageInput = document.getElementById('messageInput');
    const chatMessages = document.getElementById('chatMessages');
    const sendBtn = document.getElementById('sendBtn');
    const clearBtn = document.getElementById('clearBtn');
    const charCounter = document.getElementById('charCounter');
    const welcomeScreen = document.getElementById('welcomeScreen');
    const chatInterface = document.getElementById('chatInterface');
    const welcomeForm = document.getElementById('welcomeForm');
    const welcomeInput = document.getElementById('welcomeInput');
    const welcomeSendBtn = document.getElementById('welcomeSendBtn');
    const welcomeCharCounter = document.getElementById('welcomeCharCounter');

    const quizContainer = document.getElementById('quizContainer');
    const inputWrapper = document.getElementById('inputWrapper');

    // Actualizar estado de módulo (lo usarán popstate y los helpers)
    _state = {
        chatForm, messageInput, chatMessages, sendBtn, clearBtn, charCounter,
        welcomeScreen, chatInterface, welcomeForm, welcomeInput, welcomeSendBtn,
        welcomeCharCounter, quizContainer, inputWrapper,
        currentConversationId: conversationId || null,
        isFirstMessage: true
    };

    // Personalizar título con nombre del usuario
    const userName = localStorage.getItem('user_name');
    const welcomeTitle = document.getElementById('welcomeTitle');
    if (welcomeTitle && userName) welcomeTitle.textContent = `Hola, ${userName}`;

    // Setup textarea de bienvenida
    if (welcomeInput) {
        welcomeInput.addEventListener('input', () => {
            ui.autoResizeTextarea(welcomeInput);
            ui.updateCharCounter(welcomeInput, welcomeCharCounter);
            ui.toggleSendButton(welcomeInput, welcomeSendBtn);
        });
        welcomeInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                welcomeForm.dispatchEvent(new Event('submit'));
            }
        });
        welcomeInput.focus();
    }

    // Setup textarea del chat
    if (messageInput) {
        messageInput.addEventListener('input', () => {
            ui.autoResizeTextarea(messageInput);
            ui.updateCharCounter(messageInput, charCounter);
            ui.toggleSendButton(messageInput, sendBtn);
        });
        messageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                chatForm.dispatchEvent(new Event('submit'));
            }
        });
    }

    // Sidebar
    Sidebar.init({
        onNewChat: () => {
            if (chatInterface.style.display !== 'none') {
                _state.currentConversationId = null;
                window.history.pushState({}, '', '/chat');
                Sidebar.setCurrentId(null);

                destroyAllCharts();
                chatMessages.innerHTML = '';
                chatInterface.style.opacity = '0';
                chatInterface.style.transition = 'opacity 0.3s ease';

                if (_state.quizContainer) _state.quizContainer.style.display = 'none';
                if (_state.inputWrapper) _state.inputWrapper.style.display = 'block';
                if (_state.messageInput) _state.messageInput.disabled = false;

                setTimeout(() => {
                    chatInterface.style.display = 'none';
                    welcomeScreen.style.display = 'flex';
                    welcomeScreen.style.opacity = '0';

                    setTimeout(() => {
                        welcomeScreen.style.transition = 'opacity 0.3s ease';
                        welcomeScreen.style.opacity = '1';
                        welcomeInput.value = '';
                        ui.autoResizeTextarea(welcomeInput);
                        ui.toggleSendButton(welcomeInput, welcomeSendBtn);
                        welcomeInput.focus();
                        _state.isFirstMessage = true;
                    }, 50);
                }, 300);

                ui.showToast('Nueva conversación iniciada', 'success');
            }
        },
        onSelectConversation: async (id) => {
            _state.currentConversationId = id;
            window.history.pushState({}, '', `/chat/${id}`);
            Sidebar.setCurrentId(id);
            await loadConversationHistory(id);
        },
        onDeleteConversation: (id) => {
            if (_state.currentConversationId == id) {
                _state.currentConversationId = null;
                window.history.pushState({}, '', '/chat');
                Sidebar.setCurrentId(null);
                destroyAllCharts();
                chatMessages.innerHTML = '';
                chatInterface.style.display = 'none';
                welcomeScreen.style.display = 'flex';
                welcomeScreen.style.opacity = '1';
            }
        },
        onLogout: () => auth.logout()
    });

    Sidebar.setCurrentId(_state.currentConversationId);
    Sidebar.loadConversations();

    // Cargar historial si hay conversation_id
    if (_state.currentConversationId) {
        await loadConversationHistory(_state.currentConversationId);
    }

    // Formulario de bienvenida
    if (welcomeForm) {
        welcomeForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const mensaje = welcomeInput.value.trim();
            if (!mensaje) return;

            transitionToChatInterface();
            ui.setInputState(false, messageInput, sendBtn);
            addMessage(mensaje, 'user');
            ui.showTypingIndicator(chatMessages);

            try {
                const response = await api.post('/api/chat', {
                    mensaje,
                    conversation_id: _state.currentConversationId,
                    currency: getCurrency()
                });

                if (response.status === 401 || response.status === 403) { auth.logout(); return; }
                if (!response.ok) throw new Error('Error en la respuesta del servidor');

                const data = await response.json();
                ui.hideTypingIndicator();

                if (!_state.currentConversationId && data.conversation_id) {
                    _state.currentConversationId = data.conversation_id;
                    window.history.pushState({}, '', `/chat/${_state.currentConversationId}`);
                }

                Sidebar.loadConversations();
                addMessage(data.respuesta, 'bot');

            } catch (error) {
                ui.hideTypingIndicator();
                ui.showToast('Error al enviar el mensaje. Por favor, intenta de nuevo.', 'error');
                console.error('Error:', error);
            } finally {
                ui.setInputState(true, messageInput, sendBtn);
                if (messageInput) messageInput.focus();
                _state.isFirstMessage = false;
            }
        });
    }

    // Formulario del chat
    if (chatForm) {
        chatForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const mensaje = messageInput.value.trim();
            if (!mensaje) return;

            ui.setInputState(false, messageInput, sendBtn);
            addMessage(mensaje, 'user');

            messageInput.value = '';
            ui.autoResizeTextarea(messageInput);
            ui.updateCharCounter(messageInput, charCounter);
            ui.toggleSendButton(messageInput, sendBtn);

            ui.showTypingIndicator(chatMessages);

            try {
                const response = await api.post('/api/chat', {
                    mensaje,
                    conversation_id: _state.currentConversationId,
                    currency: getCurrency()
                });

                if (response.status === 401 || response.status === 403) { auth.logout(); return; }
                if (!response.ok) throw new Error('Error en la respuesta del servidor');

                const data = await response.json();
                ui.hideTypingIndicator();

                if (!_state.currentConversationId && data.conversation_id) {
                    _state.currentConversationId = data.conversation_id;
                    window.history.pushState({}, '', `/chat/${_state.currentConversationId}`);
                }

                Sidebar.loadConversations();

                if (data.conversation_id) {
                    setTimeout(() => Sidebar.loadConversations(), 3000);
                }

                addMessage(data.respuesta, 'bot');

            } catch (error) {
                ui.hideTypingIndicator();
                ui.showToast('Error al enviar el mensaje. Por favor, intenta de nuevo.', 'error');
                console.error('Error:', error);
            } finally {
                ui.setInputState(true, messageInput, sendBtn);
                if (messageInput) messageInput.focus();
            }
        });
    }

    // Limpiar chat
    if (clearBtn) {
        clearBtn.addEventListener('click', async () => {
            if (!confirm('¿Estás seguro de que quieres limpiar el chat?')) return;

            try {
                if (_state.currentConversationId) {
                    await api.del(`/api/chat/${_state.currentConversationId}`);
                }

                _state.currentConversationId = null;
                window.history.pushState({}, '', '/chat');

                chatInterface.style.opacity = '0';
                chatInterface.style.transition = 'opacity 0.3s ease';

                setTimeout(() => {
                    chatInterface.style.display = 'none';
                    destroyAllCharts();
                    chatMessages.innerHTML = '';
                    welcomeScreen.style.display = 'flex';
                    welcomeScreen.style.opacity = '0';

                    setTimeout(() => {
                        welcomeScreen.style.transition = 'opacity 0.3s ease';
                        welcomeScreen.style.opacity = '1';
                        welcomeInput.value = '';
                        ui.autoResizeTextarea(welcomeInput);
                        ui.updateCharCounter(welcomeInput, welcomeCharCounter);
                        ui.toggleSendButton(welcomeInput, welcomeSendBtn);
                        welcomeInput.focus();
                        _state.isFirstMessage = true;
                    }, 50);
                }, 300);

                ui.showToast('Chat limpiado correctamente', 'success');

            } catch (error) {
                ui.showToast('Error al limpiar el chat', 'error');
                console.error('Error:', error);
            }
        });
    }

    // Listener popstate (registrado una sola vez en la vida del módulo)
    if (!_popstateRegistered) {
        window.addEventListener('popstate', handlePopstate);
        _popstateRegistered = true;
    }

    // Verificar API
    checkAPIHealth();

    // Manejar acciones automáticas (noticias o acciones rápidas)
    if (window.pendingNewsContext || window.pendingChatAction) {
        let mensajeAuto = "";
        
        if (window.pendingNewsContext) {
            const { titulo, descripcion } = window.pendingNewsContext;
            window.pendingNewsContext = null;
            mensajeAuto = `[Consulta Noticia] Hola, me gustaría saber más sobre esta noticia: **${titulo}** ${descripcion || ''}`;
        } else {
            mensajeAuto = window.pendingChatAction;
            window.pendingChatAction = null;
        }

        // Esperar un breve instante para asegurar que la interfaz esté lista
        setTimeout(() => {
            const wInput = document.getElementById('welcomeInput');
            const wForm = document.getElementById('welcomeForm');
            const mInput = document.getElementById('messageInput');
            const cForm = document.getElementById('chatForm');

            // Si estamos en la pantalla de bienvenida (nueva convis)
            if (wInput && wForm && document.getElementById('welcomeScreen').style.display !== 'none') {
                wInput.value = mensajeAuto;
                wForm.dispatchEvent(new Event('submit'));
            }
            // Si ya estamos en una conversación
            else if (mInput && cForm) {
                mInput.value = mensajeAuto;
                cForm.dispatchEvent(new Event('submit'));
            }
        }, 500);
    }
}


// Helper: transición a interfaz de chat
function transitionToChatInterface() {
    const { welcomeScreen, chatInterface } = _state;
    welcomeScreen.style.opacity = '0';
    welcomeScreen.style.transition = 'opacity 0.3s ease';

    setTimeout(() => {
        welcomeScreen.style.display = 'none';
        chatInterface.style.display = 'block';
        chatInterface.style.opacity = '0';

        setTimeout(() => {
            chatInterface.style.transition = 'opacity 0.3s ease';
            chatInterface.style.opacity = '1';
        }, 50);
    }, 300);
}

function renderQuizInInput(quizData) {
    const { quizContainer, inputWrapper, messageInput } = _state;
    if (!quizContainer || !inputWrapper) return;

    quizContainer.innerHTML = '';
    quizContainer.style.display = 'block';
    inputWrapper.style.display = 'none';
    if (messageInput) messageInput.disabled = true;

    let currentStep = 0;
    const questions = quizData.questions || [];
    const answers = {};

    function showQuestion(index) {
        quizContainer.innerHTML = '';
        const q = questions[index];
        if (!q) return;

        // Título del Quiz (General)
        const quizTitleTxt = quizData.title || 'Cuestionario';

        // Header con progreso
        const header = document.createElement('div');
        header.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;';
        header.innerHTML = `
            <span style="font-size: 0.65rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em;">${quizTitleTxt}</span>
            <span style="font-size: 0.7rem; color: var(--text-muted);">${index + 1} de ${questions.length}</span>
        `;
        quizContainer.appendChild(header);

        // Pregunta (Etiqueta específica de este paso)
        const questionLabelTxt = q.label || q.text || 'Sin pregunta';
        const label = document.createElement('div');
        label.style.cssText = 'font-size: 1rem; font-weight: 600; color: var(--text-primary); margin-bottom: 16px; line-height: 1.3;';
        label.textContent = questionLabelTxt;
        quizContainer.appendChild(label);

        const inputGroup = document.createElement('div');
        inputGroup.style.marginBottom = '16px';

        if (q.type === 'pills' || q.type === 'multi-pills') {
            const pillsDiv = document.createElement('div');
            pillsDiv.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px;';
            (q.options || []).forEach(opt => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn btn-subtle btn-sm';
                btn.style.cssText = 'border-radius: var(--radius-md); padding: 8px 16px; font-size: 0.85rem; height: auto;';

                // EXTRAEMOS EL TEXTO DE LA OPCIÓN (por si la IA manda objetos en lugar de strings)
                const optText = (typeof opt === 'object' && opt !== null)
                    ? (opt.label || opt.text || opt.value || JSON.stringify(opt))
                    : String(opt);

                btn.textContent = optText;

                if (q.type === 'multi-pills') {
                    if (answers[q.id] && answers[q.id].includes(optText)) btn.classList.add('active');
                } else {
                    if (answers[q.id] === optText) btn.classList.add('active');
                }

                btn.addEventListener('click', () => {
                    if (q.type === 'multi-pills') {
                        if (!answers[q.id]) answers[q.id] = [];
                        const idx = answers[q.id].indexOf(optText);
                        if (idx === -1) {
                            answers[q.id].push(optText);
                            btn.classList.add('active');
                        } else {
                            answers[q.id].splice(idx, 1);
                            btn.classList.remove('active');
                        }
                    } else {
                        answers[q.id] = optText;
                        pillsDiv.querySelectorAll('.btn').forEach(b => b.classList.remove('active'));
                        btn.classList.add('active');
                    }
                });
                pillsDiv.appendChild(btn);
            });
            inputGroup.appendChild(pillsDiv);
        } else {
            const ta = document.createElement('textarea');
            ta.className = 'message-text';
            ta.style.cssText = 'width: 100%; border: 1px solid var(--border); border-radius: var(--radius-md); padding: 10px; font-size: 0.85rem; background: white; outline: none; min-height: 60px; font-family: inherit; resize: none;';
            ta.maxLength = 8000;
            ta.placeholder = q.placeholder || 'Escribe aquí...';
            ta.value = answers[q.id] || '';
            ta.addEventListener('input', () => { answers[q.id] = ta.value; });
            inputGroup.appendChild(ta);
            setTimeout(() => ta.focus(), 100);
        }
        quizContainer.appendChild(inputGroup);

        // Footer con botones de navegación
        const footer = document.createElement('div');
        footer.style.cssText = 'display: flex; gap: 8px; justify-content: flex-end;';

        // Botón Volver (solo si no es la primera)
        if (index > 0) {
            const prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            prevBtn.className = 'btn btn-subtle btn-sm';
            prevBtn.style.cssText = 'border-radius: var(--radius-md); padding: 0 16px;';
            prevBtn.textContent = 'Volver';
            prevBtn.addEventListener('click', () => {
                currentStep--;
                showQuestion(currentStep);
            });
            footer.appendChild(prevBtn);
        }

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'btn btn-primary-solid btn-sm';
        nextBtn.style.cssText = 'border-radius: var(--radius-md); padding: 0 20px;';
        nextBtn.textContent = index === questions.length - 1 ? 'Finalizar' : 'Siguiente';

        // Función para validar si se habilitar el botón
        const validate = () => {
            let isValid = false;
            if (q.type === 'multi-pills') {
                isValid = answers[q.id] && answers[q.id].length > 0;
            } else {
                isValid = answers[q.id] && answers[q.id].toString().trim().length > 0;
            }
            nextBtn.disabled = !isValid;
            nextBtn.style.opacity = isValid ? '1' : '0.5';
            nextBtn.style.cursor = isValid ? 'pointer' : 'not-allowed';
        };

        // Escuchar cambios para validar
        if (q.type === 'text') {
            const ta = inputGroup.querySelector('textarea');
            ta.addEventListener('input', validate);
        } else {
            const btns = inputGroup.querySelectorAll('button');
            btns.forEach(b => b.addEventListener('click', () => setTimeout(validate, 50)));
        }

        nextBtn.addEventListener('click', () => {
            if (!nextBtn.disabled) nextStep();
        });

        validate(); // Validación inicial

        footer.appendChild(nextBtn);
        quizContainer.appendChild(footer);
    }

    function nextStep() {
        if (currentStep < questions.length - 1) {
            currentStep++;
            showQuestion(currentStep);
        } else {
            finishQuiz();
        }
    }

    function finishQuiz() {
        quizContainer.style.display = 'none';
        inputWrapper.style.display = 'block';
        if (messageInput) {
            messageInput.disabled = false;
            messageInput.focus();
        }

        // LIMPIAR CACHÉ al finalizar
        if (_state.currentConversationId) {
            delete _quizCache[_state.currentConversationId];
        }

        const lines = questions.map(q => {
            const val = Array.isArray(answers[q.id]) ? answers[q.id].join(', ') : answers[q.id];
            const label = q.label || q.text || 'Pregunta';
            return val ? `- ${label} | ${val}` : null;
        }).filter(Boolean);

        const apiMessage = `[Respuestas al cuestionario]\n` + lines.join('\n');

        sendQuizResponseMessage(apiMessage);
    }

    showQuestion(0);
}

function createQuizContainer(quizData) {
    // Esta función queda obsoleta por renderQuizInInput pero la mantenemos por si se usa en historial o fallback
    const card = document.createElement('div');
    card.className = 'quiz-card';
    card.style.cssText = 'background: white; border: 1px solid var(--border); border-radius: var(--radius-lg); padding: var(--spacing-md); margin-top: var(--spacing-md); width: 100%; max-width: 320px; box-shadow: 0 4px 12px rgba(0,0,0,0.05);';
    // ... rest of the old implementation or just a simpler version
    card.innerHTML = `<div style="font-style: italic; color: var(--text-muted); font-size: 0.85rem;">Cuestionario completado en el panel de entrada</div>`;
    return card;
}

function onQuizSubmit(state, quizData, card) {
    // Esta también se delega a finishQuiz en el nuevo esquema
}

async function sendQuizResponseMessage(apiMessage) {
    addMessage(apiMessage, 'user');
    ui.showTypingIndicator(_state.chatMessages);

    try {
        const response = await api.post('/api/chat', {
            mensaje: apiMessage,
            conversation_id: _state.currentConversationId,
            currency: getCurrency()
        });

        if (response.status === 401 || response.status === 403) { auth.logout(); return; }
        if (!response.ok) throw new Error('Error en API');

        const data = await response.json();
        ui.hideTypingIndicator();

        if (!_state.currentConversationId && data.conversation_id) {
            _state.currentConversationId = data.conversation_id;
            window.history.pushState({}, '', `/chat/${_state.currentConversationId}`);
        }

        Sidebar.loadConversations();
        addMessage(data.respuesta, 'bot');

    } catch (error) {
        ui.hideTypingIndicator();
        ui.showToast('Error al enviar respuestas', 'error');
        console.error(error);
    }
}
function renderStaticQuizResponse(text, container) {
    const lines = text.split('\n').slice(1);

    container.innerHTML = '';
    const card = document.createElement('div');
    // Tarjeta blanca integrada con estilo de burbuja de usuario: sin sombra y pico superior derecho
    card.style.cssText = 'background: white; border: 1px solid var(--border); border-radius: 16px 0 16px 16px; padding: 20px; width: 100%; max-width: 450px; margin-left: auto !important; margin-right: 0 !important;';

    const header = document.createElement('div');
    header.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 16px;';
    header.innerHTML = `
        <img src="/static/images/check.svg" alt="Completado" style="all: unset; display: block; width: 16px; height: 16px;" width="16" height="16">
        <span style="font-size: 0.85rem; font-weight: 700; color: var(--text-primary);">Cuestionario</span>
    `;
    card.appendChild(header);

    const list = document.createElement('div');
    list.style.cssText = 'display: flex; flex-direction: column; gap: 16px;';

    lines.forEach((line, idx) => {
        if (!line.trim()) return;
        const cleanLine = line.replace(/^- /, '');
        let label = '';
        let value = '';

        if (cleanLine.includes(' | ')) {
            const parts = cleanLine.split(' | ');
            label = parts[0];
            value = parts.slice(1).join(' | ');
        } else if (cleanLine.includes(': ')) {
            const parts = cleanLine.split(': ');
            label = parts[0];
            value = parts.slice(1).join(': ');
        } else {
            // Fallback total
            label = 'Pregunta';
            value = cleanLine;
        }

        if (label && value) {
            const item = document.createElement('div');

            // Si no es el primer item, añadir una línea sutil de separación
            if (idx > 0) {
                item.style.borderTop = '1px solid #f3f4f6';
                item.style.paddingTop = '12px';
            }

            const labelDiv = document.createElement('div');
            labelDiv.style.cssText = 'font-size: 0.75rem; color: #6b7280; margin-bottom: 6px; font-weight: 500; line-height: 1.4;';
            labelDiv.textContent = label.trim();
            item.appendChild(labelDiv);

            const valueContainer = document.createElement('div');
            valueContainer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 6px;';

            // Si hay comas (selección múltiple), creamos varios badges
            const values = value.split(',').map(v => v.trim());
            values.forEach(v => {
                const badge = document.createElement('span');
                badge.style.cssText = 'background: #f0fdf4; color: #166534; font-size: 0.75rem; font-weight: 600; padding: 4px 10px; border-radius: 6px; border: 1px solid #dcfce7;';
                badge.textContent = v;
                valueContainer.appendChild(badge);
            });

            item.appendChild(valueContainer);
            list.appendChild(item);
        }
    });

    card.appendChild(list);
    container.appendChild(card);
}

function renderNewsQuery(text, container) {
    const raw = text.replace('[Consulta Noticia]', '').trim();

    // Extraer el título que está entre asteriscos **Título**
    let title = 'Consulta de noticia';
    const match = raw.match(/\*\*(.*?)\*\*/);
    if (match) {
        title = match[1];
    } else if (raw.includes(': ')) {
        // Fallback si no hay asteriscos
        title = raw.split(': ').pop().split('\n')[0];
    }

    container.innerHTML = '';
    const card = document.createElement('div');
    // Estilo similar al quiz: blanco, borde, radio asimétrico para usuario
    card.style.cssText = 'background: white; border: 1px solid var(--border); border-radius: 16px 0 16px 16px; padding: 16px; width: 100%; max-width: 450px; margin-left: auto !important; margin-right: 0 !important; box-shadow: 0 4px 12px rgba(0,0,0,0.03);';

    const header = document.createElement('div');
    header.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 12px;';
    header.innerHTML = `
        <div style="width: 24px; height: 24px; background: rgba(46, 90, 39, 0.1); border-radius: 6px; display: flex; align-items: center; justify-content: center;">
            <img src="/static/images/arrow-right.svg" alt="Noticia" style="width: 12px; height: 12px; filter: invert(30%) sepia(30%) saturate(800%) hue-rotate(80deg) brightness(90%) contrast(90%);" width="12" height="12">
        </div>
        <span style="font-size: 0.75rem; font-weight: 700; color: var(--primary); text-transform: uppercase; letter-spacing: 0.05em;">Consulta sobre noticia</span>
    `;
    card.appendChild(header);

    const titleDiv = document.createElement('div');
    titleDiv.style.cssText = 'font-size: 1rem; font-weight: 700; color: var(--text-primary); line-height: 1.4;';
    titleDiv.textContent = title;
    card.appendChild(titleDiv);

    container.appendChild(card);
}
