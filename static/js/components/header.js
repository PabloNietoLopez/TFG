// Lógica del encabezado: dropdown de usuario, datos del perfil, logout y panel admin.
// Corresponde al contenido de templates/includes/header.html
export const HeaderComponent = {

    init() {
        this.populateUserData();
        this.setupUserDropdown();
        this.setupLogout();
        this.setupProfile();
        this.setupAdminPanel();
    },

    setupProfile() {
        const navPerfilBtn = document.getElementById('navPerfilBtn');
        if (!navPerfilBtn) return;
        navPerfilBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const dropdownMenu = document.querySelector('.dropdown-menu');
            const toggleBtn = document.querySelector('.dropdown-toggle');
            const chevron = document.querySelector('.chevron');
            this.closeDropdown(dropdownMenu, toggleBtn, chevron);

            if (window.AppController) {
                window.AppController.navigateTo('perfil');
            }
        });
    },

    populateUserData() {
        const userName = localStorage.getItem('user_name') || 'Usuario';
        const userEmail = localStorage.getItem('user_email') || '';
        const isAdmin = localStorage.getItem('is_admin') === 'true';

        const dropdownUserName = document.getElementById('dropdownUserName');
        const dropdownFullName = document.getElementById('dropdownFullName');
        const dropdownEmail = document.getElementById('dropdownEmail');
        const navAdminBtn = document.getElementById('navAdminBtn');

        if (dropdownUserName) dropdownUserName.textContent = userName;
        if (dropdownFullName) dropdownFullName.textContent = userName;
        if (dropdownEmail) dropdownEmail.textContent = userEmail || 'email@ejemplo.com';

        // Mostrar u ocultar el botón de admin según el rol
        if (navAdminBtn) {
            navAdminBtn.style.display = isAdmin ? 'flex' : 'none';
        }
    },

    setupUserDropdown() {
        const toggleBtn = document.querySelector('.dropdown-toggle');
        const dropdownMenu = document.querySelector('.dropdown-menu');
        const chevron = document.querySelector('.chevron');

        if (!toggleBtn || !dropdownMenu) return;

        toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = dropdownMenu.style.display === 'block';
            isOpen
                ? this.closeDropdown(dropdownMenu, toggleBtn, chevron)
                : this.openDropdown(dropdownMenu, toggleBtn, chevron);
        });

        // Cerrar al hacer clic fuera
        document.addEventListener('click', (e) => {
            if (!dropdownMenu.contains(e.target) && !toggleBtn.contains(e.target)) {
                this.closeDropdown(dropdownMenu, toggleBtn, chevron);
            }
        });
    },

    setupLogout() {
        const navLogoutBtn = document.getElementById('navLogoutBtn');
        if (!navLogoutBtn) return;

        navLogoutBtn.addEventListener('click', async () => {
            try {
                await fetch('/api/auth/logout', { method: 'POST' });
                localStorage.removeItem('user_name');
                localStorage.removeItem('user_email');
                localStorage.removeItem('is_admin');
                window.location.replace('/');
            } catch (e) {
                console.error('Error en logout:', e);
            }
        });
    },

    // ─── adminpanel ─────────────────────────────────────────────
    setupAdminPanel() {
        const navAdminBtn = document.getElementById('navAdminBtn');
        const adminOverlay = document.getElementById('adminOverlay');
        const adminCloseBtn = document.getElementById('adminCloseBtn');
        const adminCancelBtn = document.getElementById('adminCancelBtn');
        const adminSaveBtn = document.getElementById('adminSaveBtn');

        if (!navAdminBtn || !adminOverlay) return;

        //abrir modal
        navAdminBtn.addEventListener('click', (e) => {
            e.preventDefault();
            //cerrar dropdown
            const dropdownMenu = document.querySelector('.dropdown-menu');
            const toggleBtn = document.querySelector('.dropdown-toggle');
            const chevron = document.querySelector('.chevron');
            this.closeDropdown(dropdownMenu, toggleBtn, chevron);
            //abrir modal admin
            this.openAdminModal();
        });

        //cerrar modal
        if (adminCloseBtn) adminCloseBtn.addEventListener('click', () => this.closeAdminModal());
        if (adminCancelBtn) adminCancelBtn.addEventListener('click', () => this.closeAdminModal());

        //cerrar al hacer clic en el overlay
        adminOverlay.addEventListener('click', (e) => {
            if (e.target === adminOverlay) this.closeAdminModal();
        });

        //cerrar con escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                //cerrar modales en orden de prioridad (el más interno primero)
                const userEditOverlay = document.getElementById('adminUserEditOverlay');
                if (userEditOverlay && userEditOverlay.style.display !== 'none') {
                    this.closeUserEditModal();
                    return;
                }
                if (adminOverlay.style.display !== 'none') {
                    this.closeAdminModal();
                }
            }
        });

        //guardar cambios de config
        if (adminSaveBtn) adminSaveBtn.addEventListener('click', () => this.saveAdminConfig());

        //tabs
        this.setupAdminTabs();

        //usereditmodal
        this.setupUserEditModal();
    },

    // ─── admintabs ──────────────────────────────────────────────
    setupAdminTabs() {
        const tabs = document.querySelectorAll('.admin-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const targetTab = tab.dataset.tab;

                //actualizar tabs activos
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');

                //actualizar paneles
                document.querySelectorAll('.admin-tab-panel').forEach(panel => {
                    panel.classList.remove('active');
                });
                const targetPanel = document.querySelector(`[data-tab-panel="${targetTab}"]`);
                if (targetPanel) targetPanel.classList.add('active');

                //cargar usuarios cuando se cambia a la pestaña de usuarios
                if (targetTab === 'users') {
                    this.loadUsersList();
                }
            });
        });
    },

    async openAdminModal() {
        const overlay = document.getElementById('adminOverlay');
        if (!overlay) return;

        //resetear a la pestaña de config
        document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.admin-tab-panel').forEach(p => p.classList.remove('active'));
        const configTab = document.querySelector('[data-tab="config"]');
        const configPanel = document.querySelector('[data-tab-panel="config"]');
        if (configTab) configTab.classList.add('active');
        if (configPanel) configPanel.classList.add('active');

        //cargar configuración actual del servidor
        try {
            const res = await fetch('/api/auth/admin/config');
            if (!res.ok) throw new Error('Error al cargar configuración');
            const config = await res.json();

            document.getElementById('adminModelName').value = config.MODEL_NAME || '';
            document.getElementById('adminAppTitle').value = config.APP_TITLE || '';
            document.getElementById('adminAppDescription').value = config.APP_DESCRIPTION || '';
            document.getElementById('adminAppVersion').value = config.APP_VERSION || '';
            document.getElementById('adminJwtAlgorithm').value = config.JWT_ALGORITHM || '';
            document.getElementById('adminTokenExpire').value = config.ACCESS_TOKEN_EXPIRE_MINUTES || '';
        } catch (err) {
            console.error('Error cargando config admin:', err);
        }

        //mostrar con animación
        overlay.style.display = 'flex';
        requestAnimationFrame(() => {
            overlay.classList.add('active');
        });
    },

    closeAdminModal() {
        const overlay = document.getElementById('adminOverlay');
        if (!overlay) return;

        overlay.classList.remove('active');
        setTimeout(() => {
            overlay.style.display = 'none';
        }, 250);
    },

    async saveAdminConfig() {
        const saveBtn = document.getElementById('adminSaveBtn');
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = 'Guardando...';
        }

        const data = {
            MODEL_NAME: document.getElementById('adminModelName').value.trim(),
            APP_TITLE: document.getElementById('adminAppTitle').value.trim(),
            APP_DESCRIPTION: document.getElementById('adminAppDescription').value.trim(),
            APP_VERSION: document.getElementById('adminAppVersion').value.trim(),
            JWT_ALGORITHM: document.getElementById('adminJwtAlgorithm').value.trim(),
            ACCESS_TOKEN_EXPIRE_MINUTES: parseInt(document.getElementById('adminTokenExpire').value) || null,
        };

        //eliminar campos vacíos para no enviarlos como null
        Object.keys(data).forEach(key => {
            if (data[key] === '' || data[key] === null) delete data[key];
        });

        try {
            const res = await fetch('/api/auth/admin/config', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || 'Error al guardar');
            }

            //toast de éxito
            this.showToast('Configuración actualizada correctamente', 'success');
            this.closeAdminModal();
        } catch (err) {
            console.error('Error guardando config:', err);
            this.showToast(err.message || 'Error al guardar la configuración', 'error');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Guardar cambios';
            }
        }
    },

    // ───adminusersmanagement──────────────────────────────────

    async loadUsersList() {
        const container = document.getElementById('adminUsersList');
        if (!container) return;

        container.innerHTML = '<div class="admin-users-loading">Cargando usuarios...</div>';

        try {
            const res = await fetch('/api/auth/admin/users');
            if (!res.ok) throw new Error('Error al cargar usuarios');
            const users = await res.json();

            if (users.length === 0) {
                container.innerHTML = '<div class="admin-users-empty">No hay usuarios registrados.</div>';
                return;
            }

            container.innerHTML = users.map(user => `
                <div class="admin-user-card" data-user-id="${user.id}">
                    <div class="admin-user-info">
                        <div class="admin-user-name">
                            ${this.escapeHtml(user.nombre || 'Sin nombre')}
                            ${user.is_admin ? '<span class="admin-user-badge">Admin</span>' : ''}
                        </div>
                        <div class="admin-user-email">${this.escapeHtml(user.email)}</div>
                    </div>
                    <div class="admin-user-actions">
                        <button class="btn btn-icon btn-ghost btn-xs" title="Editar"
                                onclick="document.dispatchEvent(new CustomEvent('admin-edit-user', {detail: ${user.id}}))">
                            <img src="/static/images/edit.svg" width="14" height="14" alt="Editar">
                        </button>
                        <button class="btn btn-icon btn-ghost btn-xs" title="Eliminar"
                                onclick="document.dispatchEvent(new CustomEvent('admin-delete-user', {detail: ${user.id}}))">
                            <img src="/static/images/delete.svg" width="14" height="14" alt="Eliminar">
                        </button>
                    </div>
                </div>
            `).join('');

        } catch (err) {
            console.error('Error cargando usuarios:', err);
            container.innerHTML = '<div class="admin-users-empty">Error al cargar usuarios.</div>';
        }
    },

    // ─── usereditmodal ─────────────────────────────────────────

    setupUserEditModal() {
        const editOverlay = document.getElementById('adminUserEditOverlay');
        const editCloseBtn = document.getElementById('adminUserEditCloseBtn');
        const editCancelBtn = document.getElementById('adminUserEditCancelBtn');
        const editSaveBtn = document.getElementById('adminUserEditSaveBtn');

        if (!editOverlay) return;

        //cerrar modal edición
        if (editCloseBtn) editCloseBtn.addEventListener('click', () => this.closeUserEditModal());
        if (editCancelBtn) editCancelBtn.addEventListener('click', () => this.closeUserEditModal());

        editOverlay.addEventListener('click', (e) => {
            if (e.target === editOverlay) this.closeUserEditModal();
        });

        //guardar
        if (editSaveBtn) editSaveBtn.addEventListener('click', () => this.saveUserEdit());

        //evento personalizado para abrir edición
        document.addEventListener('admin-edit-user', async (e) => {
            const userId = e.detail;
            await this.openUserEditModal(userId);
        });

        //evento personalizado para eliminar usuario
        document.addEventListener('admin-delete-user', (e) => {
            const userId = e.detail;
            this.confirmDeleteUser(userId);
        });
    },

    async openUserEditModal(userId) {
        const overlay = document.getElementById('adminUserEditOverlay');
        if (!overlay) return;

        //buscar datos del usuario desde la lista cargada o desde el servidor
        try {
            const res = await fetch('/api/auth/admin/users');
            if (!res.ok) throw new Error('Error al cargar usuarios');
            const users = await res.json();
            const user = users.find(u => u.id === userId);

            if (!user) {
                this.showToast('Usuario no encontrado', 'error');
                return;
            }

            //rellenar formulario
            document.getElementById('adminEditUserId').value = user.id;
            document.getElementById('adminEditNombre').value = user.nombre || '';
            document.getElementById('adminEditEmail').value = user.email || '';
            document.getElementById('adminEditPassword').value = '';
            document.getElementById('adminEditModel').value = user.ai_model || 'gemini-2.5-flash';
            document.getElementById('adminEditCurrency').value = user.currency || 'EUR';
            document.getElementById('adminEditIsAdmin').checked = user.is_admin;

        } catch (err) {
            console.error('Error cargando datos del usuario:', err);
            this.showToast('Error al cargar datos del usuario', 'error');
            return;
        }

        //mostrar con animación
        overlay.style.display = 'flex';
        requestAnimationFrame(() => {
            overlay.classList.add('active');
        });
    },

    closeUserEditModal() {
        const overlay = document.getElementById('adminUserEditOverlay');
        if (!overlay) return;

        overlay.classList.remove('active');
        setTimeout(() => {
            overlay.style.display = 'none';
        }, 250);
    },

    async saveUserEdit() {
        const saveBtn = document.getElementById('adminUserEditSaveBtn');
        const userId = document.getElementById('adminEditUserId').value;

        if (!userId) return;

        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = 'Guardando...';
        }

        const data = {};
        const nombre = document.getElementById('adminEditNombre').value.trim();
        const email = document.getElementById('adminEditEmail').value.trim();
        const password = document.getElementById('adminEditPassword').value.trim();
        const aiModel = document.getElementById('adminEditModel').value;
        const currency = document.getElementById('adminEditCurrency').value;
        const isAdmin = document.getElementById('adminEditIsAdmin').checked;

        //solo enviar campos que tienen valor
        if (nombre !== '') data.nombre = nombre;
        if (email !== '') data.email = email;
        if (password !== '') data.password = password;
        if (aiModel) data.ai_model = aiModel;
        if (currency) data.currency = currency;
        data.is_admin = isAdmin;

        try {
            const res = await fetch(`/api/auth/admin/users/${userId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || 'Error al actualizar usuario');
            }

            this.showToast('Usuario actualizado correctamente', 'success');
            this.closeUserEditModal();
            //recargar lista de usuarios
            await this.loadUsersList();

        } catch (err) {
            console.error('Error actualizando usuario:', err);
            this.showToast(err.message || 'Error al actualizar el usuario', 'error');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Guardar';
            }
        }
    },

    confirmDeleteUser(userId) {
        //buscar el email del usuario desde el DOM
        const card = document.querySelector(`.admin-user-card[data-user-id="${userId}"]`);
        const email = card ? card.querySelector('.admin-user-email').textContent : 'este usuario';

        //crear overlay de confirmación
        const overlay = document.createElement('div');
        overlay.className = 'admin-delete-confirm-overlay';
        overlay.innerHTML = `
            <div class="admin-delete-confirm-dialog">
                <div class="ajustes-confirm-icon">
                    <img src="/static/images/warning.svg" width="24" height="24" alt="Advertencia">
                </div>
                <h3 class="ajustes-confirm-title">¿Eliminar usuario?</h3>
                <p class="ajustes-confirm-msg">Se eliminará permanentemente la cuenta de <strong>${this.escapeHtml(email)}</strong> y todos sus datos asociados. Esta acción no se puede deshacer.</p>
                <div class="ajustes-confirm-actions">
                    <button class="btn btn-md btn-ghost ajustes-confirm-cancel" id="adminDeleteCancelBtn">Cancelar</button>
                    <button class="btn btn-md ajustes-confirm-delete" id="adminDeleteConfirmBtn">Eliminar</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('visible'));

        //cancelar
        overlay.querySelector('#adminDeleteCancelBtn').addEventListener('click', () => {
            overlay.classList.remove('visible');
            setTimeout(() => overlay.remove(), 200);
        });

        //cerrar al clic en overlay
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('visible');
                setTimeout(() => overlay.remove(), 200);
            }
        });

        //confirmar eliminación
        overlay.querySelector('#adminDeleteConfirmBtn').addEventListener('click', async () => {
            try {
                const res = await fetch(`/api/auth/admin/users/${userId}`, {
                    method: 'DELETE'
                });

                if (!res.ok) {
                    const err = await res.json();
                    throw new Error(err.detail || 'Error al eliminar');
                }

                this.showToast('Usuario eliminado correctamente', 'success');
                overlay.classList.remove('visible');
                setTimeout(() => overlay.remove(), 200);

                //recargar lista
                await this.loadUsersList();

            } catch (err) {
                console.error('Error eliminando usuario:', err);
                this.showToast(err.message || 'Error al eliminar el usuario', 'error');
                overlay.classList.remove('visible');
                setTimeout(() => overlay.remove(), 200);
            }
        });
    },

    // ─── utilidades ──────────────────────────────────────────────

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    showToast(message, type = 'success') {
        const toast = document.getElementById('toast');
        if (!toast) return;
        toast.textContent = message;
        toast.className = `toast ${type} show`;
        setTimeout(() => { toast.classList.remove('show'); }, 3000);
    },

    openDropdown(menu, btn, chevron) {
        menu.style.display = 'block';
        btn.classList.add('active');
        if (chevron) chevron.classList.add('open');

        menu.style.opacity = '0';
        menu.style.transform = 'translateY(10px)';
        requestAnimationFrame(() => {
            menu.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
            menu.style.opacity = '1';
            menu.style.transform = 'translateY(0)';
        });
    },

    closeDropdown(menu, btn, chevron) {
        if (menu.style.display === 'none') return;
        menu.style.opacity = '0';
        menu.style.transform = 'translateY(10px)';

        setTimeout(() => {
            menu.style.display = 'none';
            btn.classList.remove('active');
            if (chevron) chevron.classList.remove('open');
        }, 200);
    }
};
