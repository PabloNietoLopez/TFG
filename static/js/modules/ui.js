// Utilidades de UI

//timeout para el toast del login
let toastTimeout = null;

//mostrar mensaje toast del login
export function showLoginMessage(text, type) {
    const loginMessage = document.getElementById('loginMessage');
    if (!loginMessage) return;

    if (toastTimeout) {
        clearTimeout(toastTimeout);
    }

    loginMessage.classList.remove('show', 'hide', 'error', 'success');

    //añadir contenido y clases
    loginMessage.textContent = text;
    loginMessage.classList.add('show', type);

    toastTimeout = setTimeout(() => {
        hideLoginMessage();
    }, 2000);
}

//ocultar mensaje toast del login
export function hideLoginMessage() {
    const loginMessage = document.getElementById('loginMessage');
    if (!loginMessage) return;

    if (toastTimeout) {
        clearTimeout(toastTimeout);
        toastTimeout = null;
    }

    loginMessage.classList.add('hide');

    setTimeout(() => {
        loginMessage.classList.remove('show', 'hide', 'error', 'success');
    }, 300);
}

//mostrar mesajes toast del chat general
export function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    if (!toast) return;

    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

//estados de load a partir de aqui

export function setLoading(form, loading) {
    const btn = form.querySelector('.btn-submit');
    if (!btn) return;

    const btnText = btn.querySelector('.btn-text');
    const btnLoading = btn.querySelector('.btn-loading');

    btn.disabled = loading;
    if (btnText) btnText.style.display = loading ? 'none' : 'inline';
    if (btnLoading) btnLoading.style.display = loading ? 'inline-flex' : 'none';
}

//utilidades de ui del chat a partir de aqui

export function showTypingIndicator(chatMessages) {
    //en el caso de que ya exista el indicador lo eliminamos
    const existingIndicator = document.getElementById('typingIndicator');
    if (existingIndicator) {
        existingIndicator.remove();
    }

    //creamos nuevo indicador al final del mensaje
    const indicator = document.createElement('div');
    indicator.id = 'typingIndicator';
    indicator.className = 'typing-indicator';
    indicator.style.display = 'flex';

    indicator.innerHTML = `
        <div class="message-avatar"><img src="/static/images/logo.svg" alt="Asistente" style="width: 100%; height: 100%; object-fit: contain;"></div>
        <div class="message-content">
            <div class="typing-dots">
                <span></span>
                <span></span>
                <span></span>
            </div>
        </div>
    `;

    if (chatMessages) {
        chatMessages.appendChild(indicator);
        scrollToBottom(chatMessages);
    }
}

export function hideTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) {
        indicator.remove();
    }
}

export function scrollToBottom(element, immediate = false) {
    const el = element || document.getElementById('chatMessages');
    if (el) {
        if (immediate) {
            el.scrollTop = el.scrollHeight;
        } else {
            setTimeout(() => {
                el.scrollTop = el.scrollHeight;
            }, 100);
        }
    }
}

export function setInputState(enabled, input, button) {
    if (input) input.disabled = !enabled;
    if (button) button.disabled = !enabled;

    if (enabled && input) {
        input.focus();
    }
}

export function autoResizeTextarea(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    const scrollHeight = textarea.scrollHeight;

    if (scrollHeight > 176) {
        textarea.style.height = '176px';
        textarea.style.overflowY = 'auto';
    } else {
        textarea.style.height = scrollHeight + 'px';
        textarea.style.overflowY = 'hidden';
    }
}

export function toggleSendButton(input, button) {
    if (!input || !button) return;
    const hasText = input.value.trim().length > 0;
    if (hasText) {
        button.classList.add('visible');
    } else {
        button.classList.remove('visible');
    }
}

export function updateCharCounter(input, counter) {
    if (!input || !counter) return;
    const length = input.value.length;

    if (length >= 7500) {
        counter.textContent = `${length}/8000`;
        counter.style.visibility = 'visible';

        //ponemos en rojo los ultimos 200 caracteres
        if (length >= 7800) {
            counter.style.color = 'var(--error)';
        } else {
            counter.style.color = 'var(--text-muted)';
        }
    } else {
        counter.style.visibility = 'hidden';
    }
}

export function getCurrentTime() {
    const now = new Date();
    return now.toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit'
    });
}
