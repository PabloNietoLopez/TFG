// Módulo de Gráficas
import { showToast } from './ui.js';
import { formatMoney, formatMoneyAs, getCurrency } from './currency.js';


/**
 * Extrae datos de gráficas de la respuesta del servidor
 * Busca objetos JSON con la estructura de chart_data o chart_config
 */
export function extractChartData(text) {
    const charts = [];
    const seenCharts = new Set(); // Para evitar duplicados

    // Función para crear una firma única de una gráfica
    function getChartSignature(chartData) {
        return JSON.stringify({
            tipo: chartData.tipo_grafica,
            ticker: chartData.ticker,
            tickers: chartData.tickers,
            periodo: chartData.periodo || chartData.periodo_seleccionado,
            fondos: chartData.fondos_comparados
        });
    }

    // Función para verificar si es un objeto de gráfica válido
    function isValidChartData(chartData) {
        if (chartData && chartData.chart_data) return true;
        if (chartData && chartData.chart_config && chartData.tipo_grafica) return true;
        return false;
    }

    // Buscar bloques de datos de gráfica con marcadores especiales
    const chartBlockRegex = /\[CHART_DATA\]([\s\S]*?)\[\/CHART_DATA\]/g;
    let match;

    while ((match = chartBlockRegex.exec(text)) !== null) {
        try {
            const chartData = JSON.parse(match[1].trim());
            if (isValidChartData(chartData)) {
                const signature = getChartSignature(chartData);
                if (!seenCharts.has(signature)) {
                    seenCharts.add(signature);
                    charts.push(chartData);
                }
            }
        } catch (e) {
            console.warn('Error parseando datos de gráfica:', e);
        }
    }

    // Buscar bloques JSON con chart_data o chart_config
    const jsonBlockRegex = /```json\s*(\{[\s\S]*?(?:"chart_data"|"chart_config")[\s\S]*?\})\s*```/g;

    while ((match = jsonBlockRegex.exec(text)) !== null) {
        try {
            const chartData = JSON.parse(match[1]);
            if (isValidChartData(chartData)) {
                const signature = getChartSignature(chartData);
                if (!seenCharts.has(signature)) {
                    seenCharts.add(signature);
                    charts.push(chartData);
                }
            }
        } catch (e) {
            console.warn('Error parseando bloque JSON de gráfica:', e);
        }
    }

    return charts;
}

/**
 * Crea un contenedor de gráfica con Chart.js
 */
export function createChartContainer(data, index) {
    // Si es una gráfica con períodos (individual o múltiple), usar el contenedor con pestañas
    if (data.tipo_grafica === 'precio_con_periodos') {
        return createChartContainerWithPeriods(data, index);
    }
    if (data.tipo_grafica === 'evolucion_multiple_periodos') {
        return createChartContainerMultiplePeriods(data, index);
    }

    const container = document.createElement('div');
    container.className = 'chart-container';

    // Título de la gráfica
    const title = document.createElement('div');
    title.className = 'chart-title';

    if (data.tipo_grafica === 'precio') {
        title.innerHTML = `Evolución de ${data.nombre || data.ticker}`;
        if (data.rendimiento !== undefined) {
            const rendColor = data.rendimiento >= 0 ? 'var(--success)' : 'var(--error)';
            const rendSign = data.rendimiento >= 0 ? '+' : '';
            title.innerHTML += ` <span style="color: ${rendColor}; font-weight: 600;">(${rendSign}${data.rendimiento}%)</span>`;
        }
    } else if (data.tipo_grafica === 'sectores') {
        title.innerHTML = `Distribución sectorial de ${data.nombre || data.ticker}`;
    } else if (data.tipo_grafica === 'comparacion') {
        title.innerHTML = `Comparación de rentabilidades`;
    } else if (data.tipo_grafica === 'evolucion_multiple') {
        title.innerHTML = `Evolución comparativa (${data.fondos_comparados || ''} fondos)`;
        if (data.periodo) {
            const periodoText = { '1mo': '1 mes', '3mo': '3 meses', '6mo': '6 meses', '1y': '1 año', '2y': '2 años', '5y': '5 años', 'max': 'máximo' };
            title.innerHTML += ` - ${periodoText[data.periodo] || data.periodo}`;
        }
    } else {
        title.innerHTML = `Gráfica`;
    }

    container.appendChild(title);

    // Canvas para Chart.js
    const canvasWrapper = document.createElement('div');
    canvasWrapper.className = 'chart-canvas-wrapper';

    const canvas = document.createElement('canvas');
    canvas.id = `chart-${Date.now()}-${index}`;
    canvasWrapper.appendChild(canvas);
    container.appendChild(canvasWrapper);

    // Renderizar con Chart.js después de añadir al DOM
    setTimeout(() => {
        renderChart(canvas, data.chart_data);
    }, 100);

    return container;
}

/**
 * Crea un contenedor de gráfica con pestañas de período
 * Los períodos se cargan bajo demanda para mejorar el rendimiento
 */
export function createChartContainerWithPeriods(data, index) {
    const container = document.createElement('div');
    container.className = 'chart-container chart-with-periods';

    const chartId = `chart-periods-${Date.now()}-${index}`;
    let chartInstance = null;

    // Cache local de períodos cargados
    const loadedPeriods = { ...data.periodos_data };

    // 1. Título/Nombre del fondo (ocupa toda la fila superior)
    const fundName = document.createElement('div');
    fundName.className = 'chart-fund-name';
    fundName.textContent = data.nombre || data.ticker;
    container.appendChild(fundName);

    // 2. Header que contendrá Precio (izq) y Pestañas (der)
    const header = document.createElement('div');
    header.className = 'chart-periods-header';

    const priceInfo = document.createElement('div');
    priceInfo.className = 'chart-price-info';
    priceInfo.id = `price-info-${chartId}`;

    // Obtener datos del período seleccionado
    const selectedPeriod = data.periodo_seleccionado || '1y';
    const periodData = loadedPeriods[selectedPeriod];

    if (periodData) {
        // Usar la divisa embebida al generar; si no existe (charts legados) usar preferencia actual
        const displayCurrency = data.display_currency || getCurrency();
        const nativeCurrency = data.moneda || 'USD';
        const fmt = (val) => formatMoneyAs(val, nativeCurrency, displayCurrency);

        const priceValue = document.createElement('span');
        priceValue.className = 'chart-price-value';
        const rawPrice = data.precio_actual ?? parseFloat(periodData.precio_fin);
        priceValue.textContent = fmt(rawPrice);

        const priceChange = document.createElement('span');
        priceChange.className = `chart-price-change ${periodData.rendimiento >= 0 ? 'positive' : 'negative'}`;
        const changeSign = periodData.rendimiento >= 0 ? '+' : '';
        priceChange.textContent = `${changeSign}${fmt(Math.abs(periodData.cambio_absoluto))} (${changeSign}${periodData.rendimiento}%)`;

        priceInfo.appendChild(priceValue);
        priceInfo.appendChild(priceChange);
    }

    // Pestañas de períodos (derecha)
    const periodTabs = document.createElement('div');
    periodTabs.className = 'chart-period-tabs';

    data.periodos_disponibles.forEach(periodo => {
        const tab = document.createElement('button');
        tab.className = `btn btn-tab chart-period-tab ${periodo.key === selectedPeriod ? 'active' : ''}`;
        tab.textContent = periodo.label;
        tab.dataset.period = periodo.key;

        tab.addEventListener('click', async () => {
            // Si ya está activa, no hacer nada
            if (tab.classList.contains('active')) return;

            // Actualizar pestaña activa
            periodTabs.querySelectorAll('.chart-period-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            // Config extendida con la divisa embebida del chart
            const configConDivisa = {
                ...data.chart_config,
                display_currency: data.display_currency,
                native_currency: data.moneda || 'USD'
            };

            // Verificar si ya tenemos los datos en cache
            if (loadedPeriods[periodo.key]) {
                const cachedData = loadedPeriods[periodo.key];
                updateChartUI(cachedData, chartId, data.precio_actual, chartInstance, configConDivisa);
            } else {
                // Mostrar indicador de carga
                tab.classList.add('loading');
                tab.textContent = '...';

                try {
                    // Cargar datos del período bajo demanda
                    const response = await fetch(`/api/chart/period/${data.ticker}/${periodo.key}`);
                    const result = await response.json();

                    if (!result.error && result.data) {
                        // Guardar en cache local
                        loadedPeriods[periodo.key] = result.data;
                        updateChartUI(result.data, chartId, data.precio_actual, chartInstance, configConDivisa);
                    } else {
                        console.error('Error cargando período:', result.mensaje);
                        showToast('Error al cargar el período', 'error');
                    }
                } catch (e) {
                    console.error('Error en petición de período:', e);
                    showToast('Error de conexión', 'error');
                } finally {
                    // Restaurar texto de la pestaña
                    tab.classList.remove('loading');
                    tab.textContent = periodo.label;
                }
            }
        });

        periodTabs.appendChild(tab);
    });

    header.appendChild(priceInfo);
    header.appendChild(periodTabs);
    container.appendChild(header);

    // Canvas para Chart.js
    const canvasWrapper = document.createElement('div');
    canvasWrapper.className = 'chart-canvas-wrapper';

    const canvas = document.createElement('canvas');
    canvas.id = chartId;
    canvasWrapper.appendChild(canvas);
    container.appendChild(canvasWrapper);

    // Info adicional (estadísticas)
    const statsRow = document.createElement('div');
    statsRow.className = 'chart-stats-row';
    statsRow.id = `stats-${chartId}`;

    if (periodData) {
        statsRow.innerHTML = `
            <div class="chart-stat">
                <span class="chart-stat-label">Apertura</span>
                <span class="chart-stat-value">${periodData.precio_inicio}</span>
            </div>
            <div class="chart-stat">
                <span class="chart-stat-label">Mín. período</span>
                <span class="chart-stat-value">${periodData.precio_minimo}</span>
            </div>
            <div class="chart-stat">
                <span class="chart-stat-label">Máx. período</span>
                <span class="chart-stat-value">${periodData.precio_maximo}</span>
            </div>
        `;
    }
    container.appendChild(statsRow);

    // Renderizar gráfica inicial
    setTimeout(() => {
        if (periodData) {
            // Mismo config extendido que se pasa a los tabs, para que el eje Y
            // use la divisa embebida y no getCurrency() al re-renderizar historial
            const configInicial = {
                ...data.chart_config,
                display_currency: data.display_currency,
                native_currency: data.moneda || 'USD'
            };
            chartInstance = renderChartWithPeriodData(canvas, periodData, configInicial);
        }
    }, 100);

    return container;
}

/**
 * Crea un contenedor de gráfica para comparación múltiple con pestañas de período
 */
export function createChartContainerMultiplePeriods(data, index) {
    const container = document.createElement('div');
    container.className = 'chart-container chart-with-periods';

    const chartId = `chart-multi-periods-${Date.now()}-${index}`;
    let chartInstance = null;

    // Cache local de períodos cargados
    const loadedPeriods = { ...data.periodos_data };
    const tickers = data.tickers || [];

    // 1. Título/Nombre de la comparativa
    const fundName = document.createElement('div');
    fundName.className = 'chart-fund-name';
    fundName.textContent = `Comparativa: ${tickers.join(' vs ')}`;
    container.appendChild(fundName);

    // 2. Header que contendrá Rendimientos (izq) y Pestañas (der)
    const header = document.createElement('div');
    header.className = 'chart-periods-header';

    // Informacion del fondo
    const priceInfo = document.createElement('div');
    priceInfo.className = 'chart-price-info';
    priceInfo.id = `price-info-${chartId}`;

    // Mostrar rendimientos
    const selectedPeriod = data.periodo_seleccionado || '1y';
    const periodData = loadedPeriods[selectedPeriod];

    if (periodData && periodData.rendimientos) {
        const rendText = Object.entries(periodData.rendimientos)
            .map(([ticker, rend]) => {
                const sign = rend >= 0 ? '+' : '';
                const color = rend >= 0 ? 'var(--success)' : 'var(--error)';
                return `<span style="color: ${color}; margin-right: 12px;">${ticker}: ${sign}${rend}%</span>`;
            })
            .join('');
        priceInfo.innerHTML = rendText;
    }

    // Pestañas de períodos (derecha)
    const periodTabs = document.createElement('div');
    periodTabs.className = 'chart-period-tabs';

    const periodLabels = { '1d': '1D', '5d': '5D', '1mo': '1M', '6mo': '6M', 'ytd': 'YTD', '1y': '1Y', '5y': '5Y', 'max': 'MAX' };

    data.periodos_disponibles.forEach(periodo => {
        const tab = document.createElement('button');
        tab.className = `btn btn-tab chart-period-tab ${periodo.key === selectedPeriod ? 'active' : ''}`;
        tab.textContent = periodLabels[periodo.key] || periodo.label;
        tab.dataset.period = periodo.key;

        tab.addEventListener('click', async () => {
            if (tab.classList.contains('active')) return;

            periodTabs.querySelectorAll('.chart-period-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            if (loadedPeriods[periodo.key]) {
                const cachedData = loadedPeriods[periodo.key];
                updateMultiChartUI(cachedData, chartId, chartInstance, data.chart_config);
            } else {
                tab.classList.add('loading');
                tab.textContent = '...';

                try {
                    const tickersParam = tickers.join(',');
                    const response = await fetch(`/api/chart/period-multiple/${periodo.key}?tickers=${tickersParam}`);
                    const result = await response.json();

                    if (!result.error && result.data) {
                        loadedPeriods[periodo.key] = result.data;
                        updateMultiChartUI(result.data, chartId, chartInstance, data.chart_config);
                    } else {
                        console.error('Error cargando período:', result.mensaje);
                        showToast('Error al cargar el período', 'error');
                    }
                } catch (e) {
                    console.error('Error en petición de período:', e);
                    showToast('Error de conexión', 'error');
                } finally {
                    tab.classList.remove('loading');
                    tab.textContent = periodLabels[periodo.key] || periodo.label;
                }
            }
        });

        periodTabs.appendChild(tab);
    });

    header.appendChild(priceInfo);
    header.appendChild(periodTabs);
    container.appendChild(header);

    // Canvas para Chart.js
    const canvasWrapper = document.createElement('div');
    canvasWrapper.className = 'chart-canvas-wrapper';

    const canvas = document.createElement('canvas');
    canvas.id = chartId;
    canvasWrapper.appendChild(canvas);
    container.appendChild(canvasWrapper);

    // Nota informativa
    const note = document.createElement('div');
    note.className = 'chart-note';
    note.textContent = 'Base 100: Los precios se normalizan para facilitar la comparación';
    note.style.cssText = 'font-size: 0.75rem; color: var(--text-muted); text-align: center; padding: 0.5rem; opacity: 0.7;';
    container.appendChild(note);

    // Renderizar gráfica inicial
    setTimeout(() => {
        if (periodData) {
            chartInstance = renderMultiChartWithPeriodData(canvas, periodData, data.chart_config);
        }
    }, 100);

    return container;
}

/**
 * Actualiza la UI de la gráfica múltiple con nuevos datos de período
 */
function updateMultiChartUI(periodData, chartId, chartInstance, chartConfig) {
    // Actualizar rendimientos
    const priceInfoEl = document.getElementById(`price-info-${chartId}`);
    if (priceInfoEl && periodData.rendimientos) {
        const rendText = Object.entries(periodData.rendimientos)
            .map(([ticker, rend]) => {
                const sign = rend >= 0 ? '+' : '';
                const color = rend >= 0 ? 'var(--success)' : 'var(--error)';
                return `<span style="color: ${color}; margin-right: 12px;">${ticker}: ${sign}${rend}%</span>`;
            })
            .join('');
        priceInfoEl.innerHTML = rendText;
    }

    // Actualizar gráfica
    if (chartInstance && periodData.datasets) {
        chartInstance.data.labels = periodData.fechas;
        chartInstance.data.datasets = periodData.datasets;
        chartInstance.update('none');
    }
}

/**
 * Renderiza una gráfica múltiple con datos de período
 */
function renderMultiChartWithPeriodData(canvas, periodData, chartConfig) {
    try {
        const ctx = canvas.getContext('2d');

        const config = {
            type: chartConfig.type,
            data: {
                labels: periodData.fechas,
                datasets: periodData.datasets
            },
            options: {
                ...chartConfig.options,
                interaction: {
                    mode: 'index',
                    intersect: false
                },
                plugins: {
                    ...chartConfig.options?.plugins,
                    legend: {
                        ...chartConfig.options?.plugins?.legend,
                        labels: {
                            ...chartConfig.options?.plugins?.legend?.labels,
                            font: {
                                family: "'Plus Jakarta Sans', sans-serif",
                                size: 12,
                                weight: '600'
                            }
                        }
                    }
                }
            }
        };

        return new Chart(ctx, config);
    } catch (e) {
        console.error('Error renderizando gráfica múltiple:', e);
        canvas.parentElement.innerHTML = '<p style="color: var(--error); text-align: center;">Error al renderizar la gráfica</p>';
        return null;
    }
}

/**
 * Actualiza la UI de la gráfica con nuevos datos de período
 */
function updateChartUI(periodData, chartId, precioActual, chartInstance, chartConfig) {
    // Usar la divisa embebida al generar; si no hay, usar preferencia actual
    const displayCurrency = chartConfig.display_currency || getCurrency();
    const nativeCurrency  = chartConfig.native_currency  || 'USD';
    const fmt = (val) => formatMoneyAs(val, nativeCurrency, displayCurrency);

    // Actualizar info de precio
    const priceInfoEl = document.getElementById(`price-info-${chartId}`);
    if (priceInfoEl) {
        const changeSign = periodData.rendimiento >= 0 ? '+' : '';
        priceInfoEl.innerHTML = `
            <span class="chart-price-value">${fmt(precioActual)}</span>
            <span class="chart-price-change ${periodData.rendimiento >= 0 ? 'positive' : 'negative'}">
                ${changeSign}${fmt(Math.abs(periodData.cambio_absoluto))} (${changeSign}${periodData.rendimiento}%)
            </span>
        `;
    }

    // Actualizar estadísticas
    const statsEl = document.getElementById(`stats-${chartId}`);
    if (statsEl) {
        statsEl.innerHTML = `
            <div class="chart-stat">
                <span class="chart-stat-label">Apertura</span>
                <span class="chart-stat-value">${periodData.precio_inicio}</span>
            </div>
            <div class="chart-stat">
                <span class="chart-stat-label">Mín. período</span>
                <span class="chart-stat-value">${periodData.precio_minimo}</span>
            </div>
            <div class="chart-stat">
                <span class="chart-stat-label">Máx. período</span>
                <span class="chart-stat-value">${periodData.precio_maximo}</span>
            </div>
        `;
    }

    // Actualizar gráfica
    updateChartWithPeriodData(chartInstance, periodData, chartConfig);
}

/**
 * Renderiza una gráfica con datos de período
 */
function renderChartWithPeriodData(canvas, periodData, chartConfig) {
    try {
        const ctx = canvas.getContext('2d');

        const config = {
            type: chartConfig.type,
            data: {
                labels: periodData.fechas,
                datasets: [{
                    data: periodData.precios,
                    borderColor: periodData.color_principal,
                    backgroundColor: (context) => {
                        const chart = context.chart;
                        const { ctx, chartArea } = chart;
                        if (!chartArea) return null;
                        const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                        const color = context.dataset.backgroundColorData || 'rgba(16, 185, 129, 0.1)';
                        gradient.addColorStop(0, color);
                        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
                        return gradient;
                    },
                    backgroundColorData: periodData.color_fondo,
                    borderWidth: 3,
                    fill: 'start',
                    tension: 0,
                    pointRadius: 0,
                    pointHoverRadius: 6,
                    pointHoverBackgroundColor: periodData.color_principal,
                    pointHoverBorderColor: periodData.color_principal,
                    pointHoverBorderWidth: 2,
                    hoverBackgroundColor: periodData.color_principal,
                    hoverBorderColor: periodData.color_principal
                }]
            },
            options: {
                ...chartConfig.options,
                animation: {
                    duration: 0
                },
                transitions: {
                    active: {
                        animation: {
                            duration: 0
                        }
                    }
                }
            }
        };

        // Resolver currencyCallback serializado desde el backend
        if (config.options?.scales?.y?.ticks?.callback === 'currencyCallback') {
            const displayCur  = chartConfig.display_currency || getCurrency();
            const nativeCur   = chartConfig.native_currency  || 'USD';
            config.options.scales.y.ticks.callback = (val) => formatMoneyAs(val, nativeCur, displayCur);
        }

        return new Chart(ctx, config);
    } catch (e) {
        console.error('Error renderizando gráfica:', e);
        canvas.parentElement.innerHTML = '<p style="color: var(--error); text-align: center;">Error al renderizar la gráfica</p>';
        return null;
    }
}

/**
 * Actualiza una gráfica existente con nuevos datos de período
 */
function updateChartWithPeriodData(chartInstance, periodData, chartConfig) {
    if (!chartInstance) return;

    try {
        chartInstance.data.labels = periodData.fechas;
        chartInstance.data.datasets[0].data = periodData.precios;
        chartInstance.data.datasets[0].borderColor = periodData.color_principal;
        chartInstance.data.datasets[0].backgroundColorData = periodData.color_fondo;
        chartInstance.data.datasets[0].pointHoverBackgroundColor = periodData.color_principal;
        chartInstance.data.datasets[0].pointHoverBorderColor = periodData.color_principal;
        chartInstance.data.datasets[0].hoverBackgroundColor = periodData.color_principal;
        chartInstance.data.datasets[0].hoverBorderColor = periodData.color_principal;

        // Actualizar estadísticas
        const statsEl = chartInstance.canvas.parentElement.parentElement.querySelector('.chart-stats-row');
        if (statsEl) {
            statsEl.innerHTML = `
                <div class="chart-stat">
                    <span class="chart-stat-label">Apertura</span>
                    <span class="chart-stat-value">${periodData.precio_inicio}</span>
                </div>
                <div class="chart-stat">
                    <span class="chart-stat-label">Mín. período</span>
                    <span class="chart-stat-value">${periodData.precio_minimo}</span>
                </div>
                <div class="chart-stat">
                    <span class="chart-stat-label">Máx. período</span>
                    <span class="chart-stat-value">${periodData.precio_maximo}</span>
                </div>
            `;
        }

        chartInstance.update('none');
    } catch (e) {
        console.error('Error actualizando gráfica:', e);
    }
}

/**
 * Renderiza una gráfica usando Chart.js
 */
export function renderChart(canvas, chartConfig) {
    try {
        const ctx = canvas.getContext('2d');

        // Procesar opciones especiales
        if (chartConfig.options?.scales?.y?.ticks?.callback === 'percentageCallback') {
            chartConfig.options.scales.y.ticks.callback = function (value) {
                return value + '%';
            };
        }
        if (chartConfig.options?.scales?.y?.ticks?.callback === 'currencyCallback') {
            chartConfig.options.scales.y.ticks.callback = function (value) {
                return formatMoney(value, 'USD');
            };
        }

        // Configuración de tooltips para porcentajes en donut
        if (chartConfig.type === 'doughnut') {
            chartConfig.options.plugins.tooltip = {
                callbacks: {
                    label: function (context) {
                        const label = context.label || '';
                        const value = context.raw || 0;
                        return `${label}: ${value.toFixed(1)}%`;
                    }
                }
            };
        }

        new Chart(ctx, chartConfig);
    } catch (e) {
        console.error('Error renderizando gráfica:', e);
        canvas.parentElement.innerHTML = '<p style="color: var(--error); text-align: center;">Error al renderizar la gráfica</p>';
    }
}
