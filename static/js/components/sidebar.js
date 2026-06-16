import * as api from '../modules/api.js';
import * as ui from '../modules/ui.js';

export const Sidebar = {
    elements: {},
    callbacks: {},
    currentId: null,

    init(callbacks = {}) {
        this.elements = {
            sidebar: document.getElementById('sidebar'),
            btnCollapseSidebar: document.getElementById('btnCollapseSidebar'),
            btnNuevaConv: document.getElementById('btnNuevaConv'),
            logoutBtnSidebar: document.getElementById('logoutBtnSidebar'),
            listContainer: document.getElementById('conversacionesList'),
            emptyState: document.getElementById('sidebarEmpty')
        };
        this.callbacks = callbacks;
        this.setupListeners();
    },

    setupListeners() {
        const { sidebar, btnCollapseSidebar, btnNuevaConv, logoutBtnSidebar } = this.elements;

        if (logoutBtnSidebar) {
            logoutBtnSidebar.onclick = (e) => {
                e.preventDefault();
                if (this.callbacks.onLogout) this.callbacks.onLogout();
            };
        }

        if (btnCollapseSidebar) {
            btnCollapseSidebar.addEventListener('click', () => {
                sidebar.classList.toggle('collapsed');
            });
        }

        if (btnNuevaConv) {
            btnNuevaConv.addEventListener('click', () => {
                if (this.callbacks.onNewChat) this.callbacks.onNewChat();
            });
        }
    },

    setCurrentId(id) {
        this.currentId = id;
        this.updateSelection();
    },

    updateSelection() {
        if (!this.elements.listContainer) return;
        const items = this.elements.listContainer.querySelectorAll('.sidebar-item');
        items.forEach(item => {
            item.classList.remove('active');
            if (this.currentId && item.dataset.id == this.currentId) {
                item.classList.add('active');
            }
        });
    },

    async loadConversations() {
        try {
            const response = await api.get('/api/conversations');
            if (!response.ok) return;

            const conversations = await response.json();
            const { listContainer, emptyState } = this.elements;

            if (!listContainer || !emptyState) return;

            listContainer.innerHTML = '';
            listContainer.appendChild(emptyState);

            if (conversations.length === 0) {
                emptyState.style.display = 'flex';
            } else {
                emptyState.style.display = 'none';

                conversations.forEach(conv => {
                    const item = document.createElement('div');
                    item.className = 'sidebar-item';
                    item.dataset.id = conv.id;

                    if (this.currentId && conv.id == this.currentId) {
                        item.classList.add('active');
                    }

                    const deleteBtn = document.createElement('div');
                    deleteBtn.className = 'sidebar-item-delete';
                    deleteBtn.innerHTML = `<img src="/static/images/delete.svg" width="14" height="14" alt="Eliminar">`;
                    deleteBtn.title = 'Eliminar conversación';

                    const content = document.createElement('div');
                    content.className = 'sidebar-item-content';

                    const title = document.createElement('div');
                    title.className = 'sidebar-item-title';
                    title.textContent = conv.title || 'Nueva conversación';

                    content.appendChild(title);
                    item.appendChild(content);
                    item.appendChild(deleteBtn);

                    deleteBtn.addEventListener('click', async (e) => {
                        e.stopPropagation();
                        if (confirm('¿Estás seguro de que quieres eliminar esta conversación?')) {
                            try {
                                const response = await api.del(`/api/chat/${conv.id}`);
                                if (response.ok) {
                                    item.remove();

                                    if (listContainer.children.length <= 1) {
                                        emptyState.style.display = 'flex';
                                    }

                                    if (this.callbacks.onDeleteConversation) {
                                        this.callbacks.onDeleteConversation(conv.id);
                                    }
                                }
                            } catch (error) {
                                console.error('Error deleting conversation:', error);
                                ui.showToast('Error al eliminar conversación', 'error');
                            }
                        }
                    });

                    item.addEventListener('click', async () => {
                        if (this.currentId !== conv.id) {
                            if (this.callbacks.onSelectConversation) {
                                this.callbacks.onSelectConversation(conv.id);
                            }
                        }
                    });

                    listContainer.appendChild(item);
                });
            }
        } catch (error) {
            console.error('Error loading conversations:', error);
        }
    }
};
