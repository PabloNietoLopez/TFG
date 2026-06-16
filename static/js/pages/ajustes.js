import { showToast } from '../modules/ui.js';

export const AjustesPage = {

    init() {
        this.initModelSelector();
        this.initCurrencyToggle();
        this.initDangerZone();
        this._loadPreferencesFromServer();
    },

    // ─── Cargar preferencias desde el servidor ───────────────────
    async _loadPreferencesFromServer() {
        try {
            const res = await fetch('/api/auth/preferences');
            if (!res.ok) return;
            const prefs = await res.json();

            // Aplicar modelo de IA
            if (prefs.ai_model) {
                const select = document.getElementById('selectModelo');
                if (select) {
                    select.value = prefs.ai_model;
                    localStorage.setItem('ai_model', prefs.ai_model);
                }
            }

            // Aplicar divisa
            if (prefs.currency) {
                const group = document.getElementById('toggleDivisa');
                if (group) {
                    const buttons = group.querySelectorAll('.ajustes-toggle-btn');
                    buttons.forEach(btn => {
                        btn.classList.toggle('active', btn.dataset.value === prefs.currency);
                    });
                    localStorage.setItem('currency', prefs.currency);
                }
            }
        } catch (err) {
            console.warn('No se pudieron cargar las preferencias del servidor:', err);
        }
    },

    // ─── Guardar preferencias en el servidor ─────────────────────
    async _savePreference(key, value) {
        try {
            const res = await fetch('/api/auth/preferences', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ [key]: value })
            });
            if (!res.ok) {
                const err = await res.json();
                console.error('Error guardando preferencia:', err);
            }
        } catch (err) {
            console.error('Error de red guardando preferencia:', err);
        }
    },

    // ─── Selector de Modelo IA ──────────────────────────────────
    initModelSelector() {
        const select = document.getElementById('selectModelo');
        if (!select) return;

        const control = select.parentElement;

        // Cargar preferencia guardada (localStorage como caché rápida)
        const saved = localStorage.getItem('ai_model');
        if (saved) select.value = saved;

        // Manejo de la rotación del chevron
        select.addEventListener('mousedown', () => control.classList.add('is-open'));
        select.addEventListener('blur', () => control.classList.remove('is-open'));
        select.addEventListener('change', (e) => {
            control.classList.remove('is-open');
            const value = select.value;
            localStorage.setItem('ai_model', value);
            this._savePreference('ai_model', value);
            this._showToast(`Modelo cambiado a ${select.options[select.selectedIndex].text}`);
        });
    },

    // ─── Toggle de Divisa ───────────────────────────────────────
    initCurrencyToggle() {
        const group = document.getElementById('toggleDivisa');
        if (!group) return;

        const buttons = group.querySelectorAll('.ajustes-toggle-btn');

        // Cargar preferencia guardada (localStorage como caché rápida)
        const saved = localStorage.getItem('currency') || 'EUR';
        buttons.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.value === saved);
        });

        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                buttons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const value = btn.dataset.value;
                localStorage.setItem('currency', value);
                this._savePreference('currency', value);
                this._showToast(`Divisa cambiada a ${value}`);
            });
        });
    },

    // ─── Zona de Borrado ─────────────────────────────────────────
    initDangerZone() {
        const btnConvos = document.getElementById('btnDeleteConversations');
        const btnPortfolios = document.getElementById('btnDeletePortfolios');
        const btnAccount = document.getElementById('btnDeleteAccount');

        if (btnConvos) {
            btnConvos.addEventListener('click', () => {
                this._confirmAction(
                    '¿Eliminar todas las conversaciones?',
                    'Esta acción eliminará permanentemente todo el historial de chat.',
                    () => this._deleteAllConversations()
                );
            });
        }

        if (btnPortfolios) {
            btnPortfolios.addEventListener('click', () => {
                this._confirmAction(
                    '¿Eliminar todas las carteras?',
                    'Todas tus carteras e inversiones serán eliminadas de forma irreversible.',
                    () => this._deleteAllPortfolios()
                );
            });
        }

        if (btnAccount) {
            btnAccount.addEventListener('click', () => {
                this._confirmAction(
                    '¿Eliminar tu cuenta?',
                    'Se borrarán todos tus datos de forma permanente. Esta acción no se puede deshacer.',
                    () => this._deleteAccount()
                );
            });
        }
    },

    // ─── Acciones destructivas ──────────────────────────────────
    async _deleteAllConversations() {
        try {
            const res = await fetch('/api/conversations', { method: 'DELETE' });
            if (!res.ok) throw new Error('Error al eliminar conversaciones');
            this._showToast('Todas las conversaciones han sido eliminadas', 'success');
        } catch (err) {
            console.error(err);
            this._showToast('Error al eliminar conversaciones', 'error');
        }
    },

    async _deleteAllPortfolios() {
        try {
            const res = await fetch('/api/carteras', { method: 'DELETE' });
            if (!res.ok) throw new Error('Error al eliminar carteras');
            this._showToast('Todas las carteras han sido eliminadas', 'success');
        } catch (err) {
            console.error(err);
            this._showToast('Error al eliminar carteras', 'error');
        }
    },

    async _deleteAccount() {
        try {
            const res = await fetch('/api/auth/account', { method: 'DELETE' });
            if (!res.ok) throw new Error('Error al eliminar cuenta');
            window.location.replace('/');
        } catch (err) {
            console.error(err);
            this._showToast('Error al eliminar la cuenta', 'error');
        }
    },

    // ─── Diálogo de confirmación ────────────────────────────────
    _confirmAction(title, message, onConfirm) {
        const existing = document.querySelector('.ajustes-confirm-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.className = 'ajustes-confirm-overlay';
        overlay.innerHTML = `
            <div class="ajustes-confirm-dialog">
                <div class="ajustes-confirm-icon">
                    <img src="/static/images/warning.svg" alt="" width="28" height="28">
                </div>
                <h5 class="ajustes-confirm-title">${title}</h5>
                <p class="ajustes-confirm-msg">${message}</p>
                <div class="ajustes-confirm-actions">
                    <button class="btn btn-sm btn-ghost ajustes-confirm-cancel">Cancelar</button>
                    <button class="btn btn-sm ajustes-confirm-delete">Eliminar</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('visible'));

        overlay.querySelector('.ajustes-confirm-cancel').addEventListener('click', () => {
            overlay.classList.remove('visible');
            setTimeout(() => overlay.remove(), 200);
        });

        overlay.querySelector('.ajustes-confirm-delete').addEventListener('click', () => {
            overlay.classList.remove('visible');
            setTimeout(() => overlay.remove(), 200);
            onConfirm();
        });

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('visible');
                setTimeout(() => overlay.remove(), 200);
            }
        });
    },

};
