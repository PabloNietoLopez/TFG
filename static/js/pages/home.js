/**
 *logica para landing page
 */

async function handleLogout() {
    try {
        await fetch('/api/auth/logout', { method: 'POST' });
        localStorage.removeItem('user_name');
        localStorage.removeItem('user_email');
        window.location.reload();
    } catch (e) {
        console.error('Error durante logout:', e);
    }
}

async function updateNavbar() {
    try {
        const response = await fetch('/api/auth/me');
        const navButtons = document.querySelector('.auth-buttons-container');

        if (!navButtons) return;

        if (response.ok) {
            //usuario logeado
            if (!navButtons.querySelector('#btnLogout')) {
                navButtons.innerHTML = `
                    <button id="btnLogout" class="nav-link">Cerrar Sesión</button>
                    <a href="/panel_general" class="action-button-primary">Ir a la App</a>
                `;

                //meter listener al boton recien creado
                document.getElementById('btnLogout').addEventListener('click', handleLogout);
            }
        } else {
            //usuario no logeado
            if (!navButtons.querySelector('a[href="/login"]')) {
                navButtons.innerHTML = `
                    <a href="/login" class="nav-link">Iniciar Sesión</a>
                    <a href="/register" class="action-button-primary">Registrarse</a>
                `;
            }
        }
    } catch (e) {
        console.log('User check failed', e);
    }
}

//ejecutar cuando se muestra la página
window.addEventListener('pageshow', () => {
    updateNavbar();

    const btnLogout = document.getElementById('btnLogout');
    if (btnLogout) {
        btnLogout.addEventListener('click', handleLogout);
    }
});
