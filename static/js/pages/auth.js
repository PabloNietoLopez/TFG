import * as auth from '../modules/auth.js';

// Elementos del DOM
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const showRegisterLink = document.getElementById('showRegister');
const showLoginLink = document.getElementById('showLogin');
const formsContainer = document.querySelector('.login-forms-container');
const loginMessage = document.getElementById('loginMessage');


//inicio las escucha de eventos para el registro
document.addEventListener('DOMContentLoaded', () => {
    auth.checkTokenAndRedirect();

    // Si la URL es /register ponemos el formulario de registro
    if (window.location.pathname === '/register') {
        if (registerForm && !registerForm.classList.contains('active')) {
            loginForm.classList.remove('active');
            registerForm.classList.add('active');
            document.title = 'Registro - Comparador de Fondos de Inversión';
        }
    }
});


//funcion para cambiar de formulario, usada animacion
function switchForm(showForm, hideForm) {
    if (!formsContainer) return;

    //saber la altura actual
    const currentHeight = formsContainer.offsetHeight;
    formsContainer.style.height = currentHeight + 'px';
    hideForm.classList.remove('active');

    //mostramos un formulario temporal para que pueda medir la altura
    showForm.style.position = 'absolute';
    showForm.style.visibility = 'hidden';
    showForm.classList.add('active');

    const newHeight = showForm.offsetHeight;
    showForm.style.position = '';
    showForm.style.visibility = '';
    formsContainer.offsetHeight;

    //ponemos la nueva altura
    formsContainer.style.height = newHeight + 'px';
    setTimeout(() => {
        formsContainer.style.height = '';
    }, 400);
}

//cambiar entre los formularios con links
if (showRegisterLink) {
    showRegisterLink.addEventListener('click', (e) => {
        e.preventDefault();
        if (!registerForm.classList.contains('active')) {
            switchForm(registerForm, loginForm);
            document.title = 'Registro - Comparador de Fondos de Inversión';
            //esta funcion es para que podamos cambiar el tipo de formulario pero sin recargar la pagina
            history.pushState(null, '', '/register');
        }
    });
}

if (showLoginLink) {
    showLoginLink.addEventListener('click', (e) => {
        e.preventDefault();
        if (!loginForm.classList.contains('active')) {
            switchForm(loginForm, registerForm);
            document.title = 'Iniciar Sesión - Comparador de Fondos de Inversión';
            history.pushState(null, '', '/login');
        }
    });
}

function showLoginMessage(message, type) {
    if (!loginMessage) return;
    loginMessage.textContent = message;
    loginMessage.className = `toast ${type} show`;

    //ocultamos el mensaje que desaparece al pcoo
    setTimeout(() => {
        loginMessage.classList.remove('show');
        loginMessage.classList.add('hide');
        setTimeout(() => {
            loginMessage.className = 'toast';
        }, 300);
    }, 3000);
}

function setLoading(form, loading) {
    const btn = form.querySelector('.btn-submit');
    const btnText = btn.querySelector('.btn-text');
    const btnLoading = btn.querySelector('.btn-loading');

    if (loading) {
        btn.disabled = true;
        btnText.style.display = 'none';
        btnLoading.style.display = 'inline-flex';
    } else {
        btn.disabled = false;
        btnText.style.display = '';
        btnLoading.style.display = 'none';
    }
}

//login
if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;

        if (!email || !password) {
            showLoginMessage('Por favor, completa todos los campos', 'error');
            return;
        }

        setLoading(loginForm, true);

        try {
            const response = await auth.login(email, password);
            const data = await response.json();

            if (response.ok) { //si todo bien le mandamos al chat
                await auth.obtenerDatosUsuario();
                window.location.replace('/panel_general');
            } else { //si algo mal se le muestra mensaje de error
                showLoginMessage(data.detail || 'Email o contraseña incorrectos', 'error');
            }
        } catch (error) {
            console.error('Error en login:', error);
            showLoginMessage('Error de conexión. Intenta de nuevo.', 'error');
        } finally {
            setLoading(loginForm, false);
        }
    });
}

//registro
if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nombre = document.getElementById('registerName').value.trim();
        const email = document.getElementById('registerEmail').value.trim();
        const password = document.getElementById('registerPassword').value;
        const passwordConfirm = document.getElementById('registerPasswordConfirm').value;

        //revisamos que no le falta ningun campo vital o hay algo mal
        if (!email || !password) {
            showLoginMessage('Por favor, completa los campos obligatorios', 'error');
            return;
        }
        if (password.length < 6) {
            showLoginMessage('La contraseña debe tener al menos 6 caracteres', 'error');
            return;
        }
        if (password !== passwordConfirm) {
            showLoginMessage('Las contraseñas no coinciden', 'error');
            return;
        }

        setLoading(registerForm, true);

        try {
            const response = await auth.register(nombre, email, password);
            const data = await response.json();

            if (response.ok) {//si se registra bien hacemos un login automatico para que no tenga que volver a meter las credenciales el usuario
                const loginResponse = await auth.login(email, password);

                if (loginResponse.ok) {
                    await auth.obtenerDatosUsuario();
                    window.location.replace('/panel_general');
                } else {
                    showLoginMessage('Cuenta creada pero error al iniciar sesión. Intenta manualmente.', 'error');
                }
            } else {
                showLoginMessage(data.detail || 'Error al crear la cuenta', 'error');
            }
        } catch (error) { //revisamos los posibles errores que puedan surgir
            console.error('Error en registro:', error);
            showLoginMessage('Error de conexión. Intenta de nuevo.', 'error');
        } finally {
            setLoading(registerForm, false);
        }
    });
}
