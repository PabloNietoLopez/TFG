// Lógica visual de la barra de navegación: tabs activos e indicador deslizante.
// Corresponde al contenido de templates/includes/navbar.html
export const NavbarComponent = {
    elements: {
        nav:       document.getElementById('navbar'),
        links:     document.querySelectorAll('.nav-item'),
        indicator: document.getElementById('indicator')
    },

    init(onNavigate) {
        this.setupListeners(onNavigate);
    },

    setupListeners(onNavigate) {
        this.elements.links.forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const sectionId = link.dataset.section;
                if (onNavigate) onNavigate(sectionId);
            });
        });

        // Recalcular posición del indicador al redimensionar ventana
        window.addEventListener('resize', () => {
            const activeLink = document.querySelector('.nav-item.active');
            if (activeLink) this.moveIndicator(activeLink);
        });
    },

    setActiveLink(sectionId) {
        this.elements.links.forEach(l => l.classList.remove('active'));
        const selectedLink = [...this.elements.links].find(l => l.dataset.section === sectionId);
        if (selectedLink) {
            selectedLink.classList.add('active');
            this.moveIndicator(selectedLink);
        } else {
            if (this.elements.indicator) {
                this.elements.indicator.style.opacity = '0';
            }
        }
    },

    moveIndicator(element) {
        const { offsetLeft, offsetWidth } = element;
        if (this.elements.indicator) {
            this.elements.indicator.style.left  = `${offsetLeft}px`;
            this.elements.indicator.style.width = `${offsetWidth}px`;
            this.elements.indicator.style.opacity = '1';
        }
    }
};
