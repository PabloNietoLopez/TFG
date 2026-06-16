import { showToast } from '../modules/ui.js';

export const PerfilPage = {
    async init() {
        this.cacheDOM();
        this.bindEvents();
        await this.loadData();
    },

    cacheDOM() {
        this.inputNombre = document.getElementById('perfilNombre');
        this.inputEmail = document.getElementById('perfilEmail');
        this.inputPassword = document.getElementById('perfilPassword');
        this.inputPasswordConfirm = document.getElementById('perfilPasswordConfirm');
        
        this.btnSaveNombre = document.getElementById('btnSaveNombre');
        this.btnSaveEmail = document.getElementById('btnSaveEmail');
        this.btnSavePassword = document.getElementById('btnSavePassword');
    },

    bindEvents() {
        if (this.btnSaveNombre) {
            this.btnSaveNombre.addEventListener('click', () => this.saveField('nombre', this.inputNombre.value, this.btnSaveNombre));
        }
        if (this.btnSaveEmail) {
            this.btnSaveEmail.addEventListener('click', () => this.saveField('email', this.inputEmail.value, this.btnSaveEmail));
        }
        if (this.btnSavePassword) {
            this.btnSavePassword.addEventListener('click', () => {
                const p1 = this.inputPassword.value.trim();
                const p2 = this.inputPasswordConfirm.value.trim();
                
                if (p1 !== p2) {
                    this.showToast('Las contraseñas no coinciden.', 'error');
                    return;
                }
                this.saveField('password', p1, this.btnSavePassword);
            });
        }
    },

    async loadData() {
        try {
            const resp = await fetch('/api/auth/me');
            if (resp.ok) {
                const data = await resp.json();
                if (this.inputNombre) this.inputNombre.value = data.nombre || '';
                if (this.inputEmail) this.inputEmail.value = data.email || '';
            }
        } catch (error) {
            console.error('Error al cargar datos del perfil:', error);
        }
    },

    async saveField(fieldName, value, btn) {
        const val = value ? value.trim() : '';
        
        if (!val && fieldName !== 'password') {
            this.showToast(`El campo ${fieldName} no puede estar vacío.`, 'error');
            return;
        }

        if (fieldName === 'password') {
            if (!val) {
                this.showToast('Introduce una nueva contraseña.', 'error');
                return;
            }
            if (val.length < 6) {
                this.showToast('La contraseña debe tener al menos 6 caracteres.', 'error');
                return;
            }
        }

        const payload = { [fieldName]: val };
        try {
            btn.disabled = true;

            const resp = await fetch('/api/auth/me', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (resp.ok) {
                const data = await resp.json();
                
                // Actualizar localStorage
                localStorage.setItem('user_name', data.nombre || 'Usuario');
                localStorage.setItem('user_email', data.email || '');
                
                // Actualizar info del header visualmente
                this.updateHeaderUI(data.nombre, data.email);

                this.showToast('Actualizado correctamente.', 'success');
                if (fieldName === 'password') {
                    this.inputPassword.value = '';
                    this.inputPasswordConfirm.value = '';
                }
            } else {
                const err = await resp.json();
                this.showToast(err.detail || 'Error al actualizar.', 'error');
            }
        } catch (error) {
            console.error('Error al actualizar:', error);
            this.showToast('Error de conexión.', 'error');
        } finally {
            btn.disabled = false;
        }
    },

    updateHeaderUI(nombre, email) {
        const dropdownUserName = document.getElementById('dropdownUserName');
        const dropdownFullName = document.getElementById('dropdownFullName');
        const dropdownEmail    = document.getElementById('dropdownEmail');

        if (dropdownUserName) dropdownUserName.textContent = (nombre || 'Usuario');
        if (dropdownFullName) dropdownFullName.textContent = (nombre || 'Usuario');
        if (dropdownEmail)    dropdownEmail.textContent    = (email || 'email@ejemplo.com');
    },

    showToast(message, type = 'success') {
        showToast(message, type);
    },

};
