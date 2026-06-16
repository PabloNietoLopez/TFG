/**
 * Módulo de Autenticación
 * Funciones para login, registro y logout
 */

export async function verificarAutenticacion() {
    try {
        const response = await fetch('/api/auth/me');

        const contentType = response.headers.get('content-type');
        if (!response.ok || !contentType || !contentType.includes('application/json')) {
            //en caso de que token sea invaliso, expirado, o no JSON
            return false;
        }

        return true;
    } catch (error) {
        console.error('Error verificando autenticación:', error);
        return false;
    }
}

export async function obtenerDatosUsuario() {
    try {
        const response = await fetch('/api/auth/me');

        if (response.ok) {
            const user = await response.json();
            localStorage.setItem('user_name', user.nombre || '');
            localStorage.setItem('user_email', user.email);
            localStorage.setItem('is_admin', user.is_admin ? 'true' : 'false');
        }
    } catch (error) {
        console.error('Error obteniendo datos de usuario:', error);
    }
}

export async function checkTokenAndRedirect() {
    try {
        const response = await fetch('/api/auth/me');
        const contentType = response.headers.get('content-type');
        if (response.ok && contentType && contentType.includes('application/json')) {
            //siempre que el token sea valido, redirigir al chat
            if (window.location.pathname !== '/panel_general') {
                window.location.href = '/panel_general';
            }
        }
    } catch (error) {
        console.error('Error verificando token:', error);
    }
}

export async function login(email, password) {
    const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password })
    });
    return response;
}

export async function register(nombre, email, password) {
    const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password, nombre: nombre || null })
    });
    return response;
}

export async function logout() {
    try {
        await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {
        console.error('Error cerrando sesión:', e);
    }

    localStorage.removeItem('user_name');
    localStorage.removeItem('user_email');
    localStorage.removeItem('is_admin');
    window.location.replace('/');
}
