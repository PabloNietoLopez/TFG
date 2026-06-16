/**
 * Módulo de divisa - Formateo y conversión de valores monetarios
 *
 * Reglas de base:
 *   - Valores de cartera (dinero_invertido, valor_actual) → base EUR
 *   - Precios de fondos Yahoo Finance                     → base USD
 */

// Tipo de cambio fijo aproximado: 1 EUR = 1.09 USD
const EUR_USD_RATE = 1.09;

/** Devuelve la divisa que tiene seleccionada el usuario */
export function getCurrency() {
    return localStorage.getItem('currency') || 'EUR';
}

/** Símbolo de la divisa del usuario */
export function getCurrencySymbol() {
    return getCurrency() === 'EUR' ? '€' : '$';
}

/**
 * Convierte 'value' desde 'baseCurrency' a la divisa del usuario.
 * Útil cuando solo necesitas el número sin formatear (ej. callbacks de Chart.js).
 * @param {number} value
 * @param {'EUR'|'USD'} baseCurrency  Divisa original del valor
 * @returns {number}
 */
export function convertMoney(value, baseCurrency = 'EUR') {
    const userCurrency = getCurrency();
    if (baseCurrency === 'EUR' && userCurrency === 'USD') return value * EUR_USD_RATE;
    if (baseCurrency === 'USD' && userCurrency === 'EUR') return value / EUR_USD_RATE;
    return value;
}

/**
 * Formatea 'value' en la divisa del usuario, convirtiendo si es necesario.
 * @param {number} value
 * @param {'EUR'|'USD'} baseCurrency  Divisa original del valor
 * @returns {string}  Ej: "1.234,56 €" o "$1,234.56"
 */
export function formatMoney(value, baseCurrency = 'EUR') {
    const converted = convertMoney(value, baseCurrency);
    const userCurrency = getCurrency();

    if (userCurrency === 'EUR') {
        return converted.toLocaleString('es-ES', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }) + ' €';
    } else {
        return '$' + converted.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }
}

/**
 * Como formatMoney pero con divisa destino explícita (no lee localStorage).
 * Usar para reproducir charts del historial con la divisa con la que se generaron.
 * @param {number} value
 * @param {'EUR'|'USD'} baseCurrency  Divisa original del valor
 * @param {'EUR'|'USD'} targetCurrency Divisa destino fija
 * @returns {string}
 */
export function formatMoneyAs(value, baseCurrency, targetCurrency) {
    let converted = value;
    if (baseCurrency === 'EUR' && targetCurrency === 'USD') converted = value * EUR_USD_RATE;
    if (baseCurrency === 'USD' && targetCurrency === 'EUR') converted = value / EUR_USD_RATE;

    if (targetCurrency === 'EUR') {
        return converted.toLocaleString('es-ES', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }) + ' €';
    } else {
        return '$' + converted.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }
}
