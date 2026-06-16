//config global
export const API_BASE = '/api';

//config de marked
if (window.marked) {
    window.marked.setOptions({
        breaks: true,  //saltos de línea
        gfm: true      //github
    });
}
