/**
 * Lógica para la sección de Dashboard (Panel General)
 */
import { formatMoney } from '../modules/currency.js';

export const DashboardPage = {
    _sparklineChart: null,
    _donutChart: null,

    async init() {
        // Sin await, los datos cargan en paralelo
        this.loadNews();
        this.loadMarkets();
        this.loadPatrimonio();
    },

    // ─── PATRIMONIO ──────────────────────────────────────────────
    async loadPatrimonio() {
        try {
            const response = await fetch('/api/resumen');
            if (!response.ok) throw new Error('Error al cargar resumen');
            const data = await response.json();
            this.renderPatrimonio(data);
        } catch (error) {
            console.error('Error cargando patrimonio:', error);
            // En caso de error mostramos el estado vacío
            this.renderPatrimonio({ sin_carteras: true });
        }
    },

    renderPatrimonio(data) {
        const elEmpty   = document.getElementById('patrimonioEmpty');
        const elContent = document.getElementById('patrimonioContent');

        if (!elEmpty || !elContent) return;

        if (data.sin_carteras) {
            elEmpty.classList.remove('hidden');
            elContent.classList.add('hidden');
            return;
        }

        elEmpty.classList.add('hidden');

        // ── Valor principal ──
        const totalActual   = data.total_actual   ?? 0;
        const totalInvertido = data.total_invertido ?? 0;
        const rendimiento    = data.rendimiento_global ?? 0;
        const positivo = rendimiento >= 0;

        document.getElementById('patrimonioValor').textContent =
            formatMoney(totalActual);

        const badge = document.getElementById('patrimonioBadge');
        badge.textContent = (positivo ? '+' : '') + rendimiento.toFixed(2) + '%';
        badge.className = 'patrimonio-badge ' + (positivo ? 'positivo' : 'negativo');

        document.getElementById('patrimonioInvertido').textContent =
            'Invertido: ' + formatMoney(totalInvertido);

        // ── Sparkline Real ──
        const rendimientoPeriodo = data.rendimiento_periodo ?? 0;
        const positivoPeriodo = rendimientoPeriodo >= 0;
        
        const elTendencia = document.getElementById('patrimonioTendencia');
        if (elTendencia) {
            elTendencia.textContent = `(${positivoPeriodo ? '↑' : '↓'} ${Math.abs(rendimientoPeriodo).toFixed(2)}%)`;
            elTendencia.className = 'patrimonio-trend ' + (positivoPeriodo ? 'positivo' : 'negativo');
        }

        this._renderSparkline(data.puntos_evolucion || [], positivoPeriodo);

        // ── KPIs inferiores ──
        const kpiRend = document.getElementById('kpiRendimiento');
        kpiRend.textContent = (positivo ? '+' : '') + rendimiento.toFixed(2) + '%';
        kpiRend.className   = 'kpi-value ' + (positivo ? 'positivo' : 'negativo');

        const kpiRiesgo = document.getElementById('kpiRiesgo');
        const nivel = data.nivel_riesgo ?? 'Moderado';
        kpiRiesgo.textContent = nivel;
        kpiRiesgo.dataset.nivel = nivel;
        kpiRiesgo.className = 'kpi-value risk-badge';

        document.getElementById('kpiCarteras').textContent = data.num_carteras ?? '—';
        
        // ── Distribución ──
        this._renderDistributionChart(data.distribucion || []);

        // Solo mostramos todo cuando ya está poblado para aplicar el fade-in sin parpadeos de guiones
        elContent.classList.remove('hidden');
    },

    _renderSparkline(puntos, positivo) {
        const canvas = document.getElementById('patrimonioSparkline');
        if (!canvas) return;

        if (this._sparklineChart) {
            this._sparklineChart.destroy();
            this._sparklineChart = null;
        }

        if (!puntos || puntos.length === 0) return;

        const color = positivo ? '#059669' : '#EF4444';
        const colorBg = positivo ? 'rgba(5, 150, 105, 0.1)' : 'rgba(239, 68, 68, 0.07)';

        if (typeof Chart === 'undefined') return;

        this._sparklineChart = new Chart(canvas, {
            type: 'line',
            data: {
                labels: Array(puntos.length).fill(''),
                datasets: [{
                    data: puntos,
                    borderColor: color,
                    backgroundColor: colorBg,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.4, // Mantener curvatura elegante
                    pointRadius: 0,
                    pointHoverRadius: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false, // Desactivar el dibujado de izq a dcha
                plugins: { 
                    legend: { display: false }, 
                    tooltip: { enabled: false } 
                },
                scales: {
                    x: { display: false },
                    y: { display: false, grace: '5%' }
                }
            }
        });
    },

    _renderDistributionChart(items) {
        const canvas = document.getElementById('patrimonioDonut');
        const legendContainer = document.getElementById('distribution-legend');
        if (!canvas) return;

        if (this._donutChart) {
            this._donutChart.destroy();
            this._donutChart = null;
        }

        if (!items || items.length === 0) {
            if (legendContainer) legendContainer.innerHTML = '';
            return;
        }

        if (typeof Chart === 'undefined') return;

        const labels = items.map(i => i.label);
        const values = items.map(i => i.valor);
        const total = values.reduce((a, b) => a + b, 0);
        
        // Paleta de colores premium (10 colores para evitar repeticiones)
        const colors = [
            '#059669', // Esmeralda
            '#0284c7', // Azul cielo
            '#4f46e5', // Indigo
            '#7c3aed', // Violeta
            '#db2777', // Rosa
            '#f59e0b', // Ámbar
            '#10b981', // Verde mar
            '#6366f1', // Azul lavanda
            '#8b5cf6', // Violeta claro
            '#4b5563'  // Gris Slate
        ];

        // ── Generar Leyenda Manual (Izquierda) ──
        if (legendContainer) {
            const itemsHtml = items.map((item, i) => {
                let pctRaw = (item.valor / total) * 100;
                let pctText = pctRaw.toFixed(1);
                if (pctRaw > 0 && pctRaw < 0.1) {
                    pctText = '<0.1';
                }
                const color = colors[i % colors.length];
                return `
                    <div class="legend-item">
                        <div class="legend-label-group">
                            <div class="legend-color" style="background-color: ${color}"></div>
                            <span class="legend-name" title="${item.label}">${item.label}</span>
                        </div>
                        <span class="legend-pct">${pctText}%</span>
                    </div>
                `;
            }).join('');
            legendContainer.innerHTML = `<div class="legend-items-wrapper">${itemsHtml}</div>`;
        }

        this._donutChart = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: values,
                    backgroundColor: colors,
                    borderWidth: 0,
                    hoverOffset: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '72%',
                layout: {
                    padding: 0
                },
                plugins: {
                    legend: {
                        display: false // Ocultamos la leyenda nativa
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const val = context.raw;
                                let pctRaw = (val / total) * 100;
                                let pctText = pctRaw.toFixed(1);
                                if (pctRaw > 0 && pctRaw < 0.1) {
                                    pctText = '<0.1';
                                }
                                return ` ${context.label}: ${formatMoney(val)} (${pctText}%)`;
                            }
                        }
                    }
                }
            }
        });
    },


    async loadNews() {
        const container = document.getElementById('news-container');
        if (!container) return;

        try {
            const response = await fetch('/api/news');
            if (!response.ok) throw new Error("Error al cargar noticias");

            const data = await response.json();
            this.renderNews(data.noticias || []);
        } catch (error) {
            console.error("Error cargando noticias:", error);
            container.innerHTML = `<p class="error-msg">No se pudieron cargar las noticias en este momento.</p>`;
        }
    },

    renderNews(newsList) {
        const container = document.getElementById('news-container');
        if (!container || !newsList.length) {
            container.innerHTML = '<p class="no-data-msg">No hay noticias recientes sobre fondos.</p>';
            return;
        }

        // Guardar la lista actual de noticias para poder referenciarlas por índice sin problemas de comillas
        window._currentNewsList = newsList;

        const html = newsList.map((item, index) => {
            return `
            <div class="news-card" style="animation-delay: ${index * 0.1}s">
                <div class="news-content">
                    <span class="news-source">${item.source} • ${this.formatDate(item.publishedAt)}</span>
                    <h5 class="news-title">
                        <a href="${item.url}" target="_blank" rel="noopener noreferrer">${item.title}</a>
                    </h5>
                </div>
                <div class="news-ask-btn" onclick="window.consultarNoticiaConIAByIndex(${index})" title="Preguntar a la IA">
                    <img src="/static/images/arrow-right.svg" width="14" height="14" alt="Preguntar a la IA">
                </div>
            </div>
        `}).join('');

        container.innerHTML = `<div class="news-grid-vertical">${html}</div>`;

        // Definir funciones globales si no existen
        if (!window.consultarNoticiaConIAByIndex) {
            window.consultarNoticiaConIAByIndex = (index) => {
                const item = window._currentNewsList[index];
                if (!item) return;

                window.pendingNewsContext = {
                    titulo: item.title,
                    descripcion: item.description
                };
                if (window.AppController) {
                    window.AppController.navigateTo('chat');
                }
            };
        }

        // --- MANEJADORES DE ACCIONES RÁPIDAS ---
        if (!window.quickActionCrearCartera) {
            window.quickActionCrearCartera = () => {
                window.pendingChatAction = "Hola, me gustaría crear una nueva cartera de inversión. ¿Me puedes ayudar?";
                if (window.AppController) window.AppController.navigateTo('chat');
            };
        }

        if (!window.quickActionGenerarInforme) {
            window.quickActionGenerarInforme = () => {
                // Ahora pedimos un análisis global de TODO el patrimonio
                window.pendingChatAction = "Hola, ¿podrías analizar mi patrimonio total? Hazme un informe de cómo van todas mis carteras en conjunto, mi rendimiento global y mi diversificación actual.";
                if (window.AppController) window.AppController.navigateTo('chat');
            };
        }

        if (!window.quickActionConsultarMercado) {
            window.quickActionConsultarMercado = () => {
                window.pendingChatAction = "Hola, ¿hay alguna oportunidad de mercado interesante hoy? Analiza los mercados actuales y dime qué activos podrían ser una buena adición a mi patrimonio.";
                if (window.AppController) window.AppController.navigateTo('chat');
            };
        }
    },

    async loadMarkets() {
        const container = document.getElementById('market-container');
        if (!container) return;

        try {
            const response = await fetch('/api/markets');
            if (!response.ok) throw new Error("Error al cargar mercados");

            const markets = await response.json();
            this.renderMarkets(markets);
        } catch (error) {
            console.error("Error cargando mercados:", error);
            container.innerHTML = `<p class="error-msg">No se pudieron cargar los datos de mercado.</p>`;
        }
    },

    renderMarkets(marketList) {
        const container = document.getElementById('market-container');
        if (!container || !marketList.length) {
            container.innerHTML = '<p class="no-data-msg">No hay datos de mercado disponibles.</p>';
            return;
        }

        const html = marketList.map((item, index) => {
            const positivo = item.variacion >= 0;
            const signo = positivo ? '+' : '';
            const clase = positivo ? 'positive' : 'negative';
            // Convertir si la moneda del índice es USD o EUR; resto mostrar tal cual
            const supported = ['USD', 'EUR'];
            const precioStr = supported.includes(item.moneda)
                ? formatMoney(item.precio, item.moneda)
                : `${item.precio.toLocaleString('es-ES')} <small>${item.moneda}</small>`;
            return `
            <div class="market-row" style="animation-delay: ${index * 0.08}s">
                <div class="market-info">
                    <span class="market-name">${item.nombre}</span>
                    <span class="market-ticker">${item.ticker}</span>
                </div>
                <div class="market-price-block">
                    <span class="market-price">${precioStr}</span>
                    <span class="market-change ${clase}">${signo}${item.variacion.toFixed(2)}%</span>
                </div>
            </div>
        `;}).join('');

        container.innerHTML = `<div class="market-grid-vertical">${html}</div>`;
    },

    formatDate(dateStr) {
        const date = new Date(dateStr);
        return date.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
    }
};
