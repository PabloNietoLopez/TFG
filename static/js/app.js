import { NavbarComponent } from './components/navbar.js';
import { HeaderComponent } from './components/header.js';

// Mapeo sección → ruta del fragmento en el servidor
const SECTION_ROUTES = {
    panel_general: '/sections/panel_general',
    chat: '/sections/chat',
    carteras: '/sections/carteras',
    ajustes: '/sections/ajustes',
    perfil: '/sections/perfil',
};

// Secciones cuyo HTML se cachea (son estáticas y no necesitan reinicialización JS)
const CACHEABLE_SECTIONS = ['panel_general'];

// Caché de HTML para secciones estáticas
const sectionCache = {};

export const AppController = {
    container: document.getElementById('section-container'),
    currentSection: null,

    init() {
        // 1. Inicializar el Header (dropdown usuario, logout)
        HeaderComponent.init();

        // 2. Inicializar la visual del Navbar y reaccionar a sus clicks
        NavbarComponent.init((sectionId) => {
            this.navigateTo(sectionId, true);
        });

        // 3. Escuchar botones de atrás/adelante del navegador nativo
        window.addEventListener('popstate', (e) => {
            if (e.state && e.state.section) {
                this.navigateTo(e.state.section, false);
            }
        });

        // 4. Determinar qué sección abrir basándonos en la URL actual de golpe
        const path = window.location.pathname;
        let initialSection = 'panel_general'; // por defecto

        if (path.includes('/panel_general')) initialSection = 'panel_general';
        else if (path.includes('/chat')) initialSection = 'chat';
        else if (path.includes('/carteras')) initialSection = 'carteras';
        else if (path.includes('/ajustes')) initialSection = 'ajustes';
        else if (path.includes('/perfil')) initialSection = 'perfil';

        setTimeout(() => this.navigateTo(initialSection, false), 100);
    },

    // Navegación principal SPA
    async navigateTo(sectionId, pushState = true) {
        if (this.currentSection === sectionId) return;

        // Cambiar la URL visible en el navegador si es necesario
        if (pushState) {
            // Evitamos sobreescribir las URLs del chat largo como /chat/123
            if (sectionId !== 'chat' || window.location.pathname === '/chat' || !window.location.pathname.startsWith('/chat/')) {
                window.history.pushState({ section: sectionId }, '', `/${sectionId}`);
            }
        }

        // Delegar la actualización visual al componente
        NavbarComponent.setActiveLink(sectionId);

        // Cargar el HTML de la ruta
        if (sectionId === 'chat' && pushState) {
            window.currentConversationId = null;
        }
        if (sectionId === 'carteras' && pushState) {
            window.currentCarteraId = null;
        }
        
        await this.loadSection(sectionId);
        this.currentSection = sectionId;
    },

    // Fetch + inyección del fragmento HTML
    async loadSection(sectionId) {
        const container = this.container;
        if (!container) return;

        // Fade out del contenedor actual
        container.style.transition = 'opacity 0.15s ease';
        container.style.opacity = '0';

        // Esperar a que la animación de salida termine para que el cambio de contenido sea invisible
        await new Promise(r => setTimeout(r, 150));

        try {
            let html;

            // Usar caché para secciones estáticas
            if (CACHEABLE_SECTIONS.includes(sectionId) && sectionCache[sectionId]) {
                html = sectionCache[sectionId];
            } else {
                const route = SECTION_ROUTES[sectionId];
                if (!route) {
                    console.error(`Sección desconocida: ${sectionId}`);
                    return;
                }
                const res = await fetch(route);
                if (!res.ok) {
                    if (res.status === 401) { window.location.replace('/'); return; }
                    throw new Error(`Error ${res.status} cargando sección ${sectionId}`);
                }
                html = await res.text();

                // Cachear si es sección estática
                if (CACHEABLE_SECTIONS.includes(sectionId)) {
                    sectionCache[sectionId] = html;
                }
            }

            // Inyectar HTML en el contenedor
            container.innerHTML = html;

            // Inicializar JS específico de la sección post-carga
            await this.initSectionJS(sectionId);

        } catch (err) {
            console.error('Error al cargar sección:', err);
            container.innerHTML = `<div class="section-placeholder"><p>Error al cargar la sección.</p></div>`;
        }

        // Fade in
        requestAnimationFrame(() => {
            container.style.transition = 'opacity 0.35s ease';
            container.style.opacity = '1';
        });
    },

    // Inicialización JS por sección
    async initSectionJS(sectionId) {
        if (sectionId === 'chat') {
            // El módulo ES está cacheado: solo llamamos a initChat() con el conversation_id
            // que base.html inyectó en window.currentConversationId
            const { initChat } = await import('/static/js/pages/chat.js');
            await initChat(window.currentConversationId);
        } else if (sectionId === 'panel_general') {
            const { DashboardPage } = await import('/static/js/pages/dashboard.js');
            await DashboardPage.init();
        } else if (sectionId === 'carteras') {
            const { CarterasPage } = await import('/static/js/pages/carteras.js');
            await CarterasPage.init(window.currentCarteraId);
        } else if (sectionId === 'ajustes') {
            const { AjustesPage } = await import('/static/js/pages/ajustes.js');
            AjustesPage.init();
        } else if (sectionId === 'perfil') {
            const { PerfilPage } = await import('/static/js/pages/perfil.js');
            PerfilPage.init();
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    AppController.init();
});

// Exponer AppController al objeto window para acceso global desde otros módulos
window.AppController = AppController;
