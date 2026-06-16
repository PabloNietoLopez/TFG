//API Wrapper 
// despues de esto no necesitamos introducir el token manualmente sino que el navegador lo envia con cookies

export async function get(url) {
    const response = await fetch(url);

    if (response.status === 401 || response.status === 403) {
        //volvemos a enviar al login si la sesion se acaba
        window.location.href = '/login';
    }

    return response;
}

export async function post(url, data) {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
    });

    return response;
}

export async function del(url) {
    const response = await fetch(url, {
        method: 'DELETE'
    });

    return response;
}
