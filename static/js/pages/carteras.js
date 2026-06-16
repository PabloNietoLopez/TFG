/**
 * Lógica para la sección de Carteras
 * Maneja: lista de carteras, top 3 (siempre 3 slots), gráficos (donut + evolución),
 */
import { showToast } from '../modules/ui.js';
import { formatMoney, convertMoney, getCurrencySymbol } from '../modules/currency.js';

export const CarterasPage = {
    //estado interno
    carteras: [],
    carteraSeleccionada: null,
    activosModal: [],
    activosEditModal: [],
    editCarteraId: null,
    donutChart: null,
    evolucionChart: null,
    evolucionCache: {}, // { "id_periodo_mode": data_evolucion }
    detalleCache: {},   // { carteraId: datos_detallados }
    chartMode: 'total', // 'total' o 'individual'
    currentPeriod: 'max', // Periodo actual de la gráfica
    _popstateRegistered: false,

    async init(carteraId = null) {
        this.carteras = [];
        this.carteraSeleccionada = null;
        this.activosModal = [];
        this.evolucionCache = {};
        this.detalleCache = {};
        this.chartMode = 'total';
        this.currentPeriod = 'max';
        document.getElementById('section-carteras')?.classList.add('empty-state-active');
        this.bindEvents();
        await this.loadCarteras();

        // Si venimos de una URL con ID (/carteras/123)
        if (carteraId) {
            this.selectCartera(carteraId);
        }
    },

    // VINCULAR EVENTOS
    bindEvents() {
        //boton nueva cartera
        const btnNueva = document.getElementById('btnNuevaCartera');
        if (btnNueva) btnNueva.addEventListener('click', () => this.openModal());

        //modal
        const btnClose = document.getElementById('modalCloseBtn');
        if (btnClose) btnClose.addEventListener('click', () => this.closeModal());

        const overlay = document.getElementById('modalNuevaCartera');
        if (overlay) overlay.addEventListener('click', (e) => {
            if (e.target === overlay) this.closeModal();
        });

        const btnCrear = document.getElementById('btnCrearCartera');
        if (btnCrear) btnCrear.addEventListener('click', () => this.crearCartera());

        //añadir activo
        const btnAdd = document.getElementById('btnAddActivo');
        if (btnAdd) btnAdd.addEventListener('click', () => this.addActivo());

        //ticker search
        const tickerInput = document.getElementById('tickerSearchInput');
        if (tickerInput) {
            let debounceTimer;
            tickerInput.addEventListener('input', () => {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => this.buscarTicker(), 300);
            });
            tickerInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); this.addActivo(); }
            });
        }

        const cifraInput = document.getElementById('tickerCifra');
        if (cifraInput) {
            cifraInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); this.addActivo(); }
            });
        }

        //buscador de carteras
        const buscarInput = document.getElementById('buscarCarteraInput');
        if (buscarInput) {
            buscarInput.addEventListener('input', () => this.filtrarCarteras());
        }

        //cerrar sugerencias al hacer click fuera
        document.addEventListener('click', (e) => {
            const suggestions = document.getElementById('tickerSuggestions');
            const tickerInput = document.getElementById('tickerSearchInput');
            if (suggestions && !suggestions.contains(e.target) && e.target !== tickerInput) {
                suggestions.style.display = 'none';
            }
        });

        //fecha máxima = ayer (Yahoo no tiene datos de hoy hasta el cierre)
        const fechaInput = document.getElementById('carteraFecha');
        if (fechaInput) {
            const ayer = new Date();
            ayer.setDate(ayer.getDate() - 1);
            fechaInput.max = ayer.toISOString().split('T')[0];
        }

        //EVENTOS DE LA EDICION DE CARTERAS
        const btnEditClose = document.getElementById('modalEditCloseBtn');
        if (btnEditClose) btnEditClose.addEventListener('click', () => this.closeEditModal());

        const editOverlay = document.getElementById('modalEditarCartera');
        if (editOverlay) editOverlay.addEventListener('click', (e) => {
            if (e.target === editOverlay) this.closeEditModal();
        });

        const btnGuardar = document.getElementById('btnGuardarCartera');
        if (btnGuardar) btnGuardar.addEventListener('click', () => this.editarCartera());

        const btnEditAdd = document.getElementById('btnEditAddActivo');
        if (btnEditAdd) btnEditAdd.addEventListener('click', () => this.addActivoEdit());

        const editTickerInput = document.getElementById('editTickerSearchInput');
        if (editTickerInput) {
            let editDebounceTimer;
            editTickerInput.addEventListener('input', () => {
                clearTimeout(editDebounceTimer);
                editDebounceTimer = setTimeout(() => this.buscarTickerEdit(), 300);
            });
            editTickerInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); this.addActivoEdit(); }
            });
        }

        const editCifraInput = document.getElementById('editTickerCifra');
        if (editCifraInput) {
            editCifraInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); this.addActivoEdit(); }
            });
        }

        const editFechaInput = document.getElementById('editCarteraFecha');
        if (editFechaInput) {
            const ayer2 = new Date();
            ayer2.setDate(ayer2.getDate() - 1);
            editFechaInput.max = ayer2.toISOString().split('T')[0];
        }

        //cerrar sugerencias del modal de edicion al hacer click fuera
        document.addEventListener('click', (e) => {
            const editSuggestions = document.getElementById('editTickerSuggestions');
            const editTickerIn = document.getElementById('editTickerSearchInput');
            if (editSuggestions && !editSuggestions.contains(e.target) && e.target !== editTickerIn) {
                editSuggestions.style.display = 'none';
            }
        });

        //custom events para cartera selection/deletion
        document.removeEventListener('selectCartera', this._handleSelectCartera);
        document.removeEventListener('deleteCartera', this._handleDeleteCartera);
        document.removeEventListener('editCartera', this._handleEditCartera);

        this._handleSelectCartera = (e) => this.selectCartera(e.detail);
        this._handleDeleteCartera = async (e) => {
            if (confirm('¿Eliminar esta cartera?')) {
                await this.deleteCartera(e.detail);
            }
        };
        this._handleEditCartera = (e) => {
            this.openEditModal(e.detail);
        };

        document.addEventListener('selectCartera', this._handleSelectCartera);
        document.addEventListener('deleteCartera', this._handleDeleteCartera);
        document.addEventListener('editCartera', this._handleEditCartera);

        // Popstate listener para navegación atrás/adelante entre carteras
        if (!this._popstateRegistered) {
            window.addEventListener('popstate', () => this.handlePopstate());
            this._popstateRegistered = true;
        }

        // Tabs de modo de gráfica (Total vs Activos)
        const tabsModo = document.querySelectorAll('.chart-mode-tabs .btn-tab');
        tabsModo.forEach(tab => {
            tab.addEventListener('click', () => {
                const mode = tab.dataset.mode;
                if (!mode || mode === this.chartMode) return;

                // Actualizar UI de pestañas
                tabsModo.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');

                this.chartMode = mode;
                if (this.carteraSeleccionada) {
                    const renderId = Symbol();
                    this._currentRenderId = renderId;
                    this.loadEvolucion(this.carteraSeleccionada.id, this.currentPeriod, renderId);
                }
            });
        });
    },

    //cargar datos básicos
    async loadCarteras() {
        try {
            const res = await fetch('/api/carteras');
            if (res.ok) {
                this.carteras = await res.json();
            }
            this.renderCarterasList();
            this.loadTopCarterasAsync();
            // Ya no seleccionamos la primera por defecto por petición del usuario
            /*
            if (this.carteras.length > 0) {
                this.selectCartera(this.carteras[0].id);
            }
            */
        } catch (err) {
            console.error('Error cargando carteras:', err);
        }
    },

    async loadTopCarterasAsync() {
        try {
            const res = await fetch('/api/carteras/top');
            if (res.ok) {
                const topCarteras = await res.json();
                this.renderTopCarteras(topCarteras);
            }
        } catch (e) {
            console.error('Error cargando top:', e);
        }
    },

    renderTopCarteras(topCarteras) {
        const grid = document.getElementById('topCarterasGrid');
        if (!grid) return;

        if (!topCarteras || topCarteras.length === 0) {
            grid.innerHTML = '<div class="carteras-list-empty"><p>No hay carteras creadas</p></div>';
            return;
        }

        // Mostrar solo las carteras que existen (máximo 3)
        grid.innerHTML = topCarteras.slice(0, 3).map((c, i) => {
            const positivo = c.rendimiento >= 0;
            const signo = positivo ? '+' : '';
            const clase = positivo ? 'positive' : 'negative';
            const isSelected = (this.carteraSeleccionada && String(this.carteraSeleccionada.id) === String(c.id)) ? 'selected' : '';

            return `
                <div class="top-cartera-card ${isSelected}" data-id="${c.id}" style="animation-delay: ${i * 0.08}s"
                     onclick="document.dispatchEvent(new CustomEvent('selectCartera', {detail: '${c.id}'}))">
                    <div class="top-card-header">
                        <div class="top-card-rank">${i + 1}º</div>
                        <div class="top-card-nombre">${c.nombre || 'Cartera'}</div>
                    </div>
                    <div class="top-card-stats">
                        <div class="top-card-valor">${formatMoney(c.valor_actual)}</div>
                        <div class="top-card-change ${clase}">${signo}${c.rendimiento.toFixed(2)}%</div>
                    </div>
                </div>
            `;
        }).join('');
    },

    renderCarterasList() {
        const container = document.getElementById('carterasListContainer');
        if (!container) return;
        if (!this.carteras || this.carteras.length === 0) {
            container.innerHTML = `<div class="carteras-list-empty"><p>No hay carteras creadas</p></div>`;
            return;
        }
        container.innerHTML = this.carteras.map((c, i) => {
            const activeClass = (this.carteraSeleccionada && String(this.carteraSeleccionada.id) === String(c.id)) ? 'active' : '';
            return `
                <div class="sidebar-item ${activeClass}" data-id="${c.id}" style="animation-delay: ${i * 0.05}s" onclick="document.dispatchEvent(new CustomEvent('selectCartera', {detail: '${c.id}'}))">
                    <div class="sidebar-item-content">
                        <div class="sidebar-item-title">${c.nombre}</div>
                        <div style="font-size: 0.75rem; opacity: 0.7;">
                            ${new Date(c.fecha_compra).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </div>
                    </div>
                    <div class="sidebar-item-edit" onclick="event.stopPropagation(); document.dispatchEvent(new CustomEvent('editCartera', {detail: ${c.id}}))" title="Editar">
                        <img src="/static/images/edit.svg" width="14" height="14" alt="Editar">
                    </div>
                    <div class="sidebar-item-delete" onclick="event.stopPropagation(); document.dispatchEvent(new CustomEvent('deleteCartera', {detail: ${c.id}}))" title="Eliminar">
                        <img src="/static/images/delete.svg" width="14" height="14" alt="Eliminar">
                    </div>
                </div>
            `;
        }).join('');
    },

    filtrarCarteras() {
        const query = document.getElementById('buscarCarteraInput')?.value?.toLowerCase() || '';
        const items = document.querySelectorAll('.sidebar-item');
        items.forEach(item => {
            const nombre = item.querySelector('.sidebar-item-title')?.textContent?.toLowerCase() || '';
            item.style.display = nombre.includes(query) ? '' : 'none';
        });
    },

    async selectCartera(carteraId) {
        if (this.carteraSeleccionada && String(this.carteraSeleccionada.id) === String(carteraId)) {
            document.querySelectorAll('.sidebar-item').forEach(c => c.classList.remove('active'));
            document.querySelectorAll(`.sidebar-item[data-id="${carteraId}"]`).forEach(c => c.classList.add('active'));
            return;
        }

        // Actualizar URL (si no estamos ya en esa ruta por un popstate)
        const targetPath = `/carteras/${carteraId}`;
        if (carteraId && window.location.pathname !== targetPath) {
            window.currentCarteraId = carteraId;
            window.history.pushState({ section: 'carteras', id: carteraId }, '', targetPath);
        }

        const renderId = Symbol();
        this._currentRenderId = renderId;
        let cartera = this.carteras.find(c => String(c.id) === String(carteraId));
        if (!cartera) {
            try {
                const res = await fetch(`/api/carteras/${carteraId}`);
                if (res.ok) {
                    cartera = await res.json();
                    this.detalleCache[carteraId] = cartera;
                    this.carteras.push(cartera);
                    if (this._currentRenderId === renderId) this.renderCarterasList();
                } else {
                    showToast('Cartera no encontrada o ha sido eliminada', 'error');
                    return;
                }
            } catch (e) {
                console.error(e);
                showToast('Error al cargar la cartera', 'error');
                return;
            }
        }
        if (this._currentRenderId !== renderId) return;
        this.carteraSeleccionada = cartera;
        document.getElementById('section-carteras')?.classList.remove('empty-state-active');
        document.querySelectorAll('.sidebar-item').forEach(c => c.classList.remove('active'));
        const sidebarItem = document.querySelector(`.sidebar-item[data-id="${carteraId}"]`);
        if (sidebarItem) {
            sidebarItem.classList.add('active');
            sidebarItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        document.querySelectorAll('.top-cartera-card').forEach(c => c.classList.remove('selected'));
        document.querySelectorAll(`.top-cartera-card[data-id="${carteraId}"]`).forEach(c => c.classList.add('selected'));

        const detallePromise = this.detalleCache[carteraId]
            ? Promise.resolve(this.detalleCache[carteraId])
            : fetch(`/api/carteras/${carteraId}`).then(r => r.ok ? r.json() : null).catch(() => null);

        const evolucionPromise = this.loadEvolucion(carteraId, this.currentPeriod, renderId);
        const detallada = await detallePromise;
        if (this._currentRenderId !== renderId) return;
        if (detallada) {
            Object.assign(cartera, detallada);
            this.detalleCache[carteraId] = cartera;
            this.renderCarterasList();
        }
        this.updateDineroPanel(cartera);
        this.updateHistorialPanel(cartera);
        this.updateDonutChart(cartera);
        await evolucionPromise;
    },

    updateDineroPanel(cartera) {
        const total = document.getElementById('dineroTotal');
        const cambio = document.getElementById('dineroCambio');
        const invertido = document.getElementById('dineroInvertido');

        if (total) {
            const valor = cartera.valor_actual || 0;
            total.textContent = formatMoney(valor);
        }

        if (cambio) {
            const rend = cartera.rendimiento || 0;
            const positivo = rend >= 0;
            cambio.textContent = `${positivo ? '+' : ''}${rend.toFixed(2)}%`;
            cambio.className = `dinero-cambio ${positivo ? 'positive' : 'negative'}`;
        }

        if (invertido) {
            const inv = cartera.dinero_invertido || 0;
            invertido.textContent = formatMoney(inv);
        }
    },

    updateHistorialPanel(cartera) {
        const list = document.getElementById('historialList');
        if (!list || !cartera.activos) return;
        if (cartera.activos.length === 0) {
            list.innerHTML = `<div class="carteras-list-empty">Sin activos en esta cartera</div>`;
            return;
        }
        const html = cartera.activos.map((a, index) => {
            const rend = a.rendimiento || 0;
            const positivo = rend >= 0;
            const signo = positivo ? '+' : '';
            const clase = positivo ? 'positive' : 'negative';
            const precioActual = a.precio_actual || 0;
            const pCompra = a.precio_compra || 0;
            const uds = a.unidades || 0;

            return `
                <div class="market-row" style="animation-delay: ${index * 0.05}s">
                    <div class="market-info">
                        <span class="market-name">${a.nombre || a.ticker}</span>
                        <div style="display: flex; gap: 6px; align-items: center;">
                            <span class="market-ticker">${a.ticker}</span>
                            <span style="font-size: 0.7rem; color: var(--text-muted);">•</span>
                            <span style="font-size: 0.75rem; color: var(--text-muted); font-weight: 500;">
                                ${new Date(a.fecha_compra).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </span>
                        </div>
                    </div>
                    <div class="market-price-block" style="text-align: right;">
                        <span class="market-price">${formatMoney(a.valor_actual || 0)}</span>
                        <span class="market-change ${clase}">${signo}${rend.toFixed(2)}%</span>
                    </div>
                </div>
            `;
        }).join('');
        list.innerHTML = `<div class="market-grid-vertical">${html}</div>`;
    },

    updateDonutChart(cartera) {
        const wrapper = document.querySelector('.donut-chart-wrapper');
        if (!wrapper) return;
        const oldCanvas = document.getElementById('carteraDonutChart');
        if (oldCanvas) {
            const chartArea = Chart.getChart(oldCanvas);
            if (chartArea) chartArea.destroy();
        }
        wrapper.innerHTML = '<canvas id="carteraDonutChart"></canvas>';
        const canvas = document.getElementById('carteraDonutChart');
        if (!cartera.activos || cartera.activos.length === 0) return;
        const colores = ['#5EBC9A', '#6B9EDC', '#9284D1', '#F5AF5F', '#E8857A', '#7CC2C2', '#FACC63', '#B2D89B'];
        this.donutChart = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: cartera.activos.map(a => a.ticker),
                datasets: [{
                    data: cartera.activos.map(a => a.porcentaje),
                    backgroundColor: colores.slice(0, cartera.activos.length),
                    borderColor: '#ffffff',
                    borderWidth: 3,
                    hoverOffset: 12
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '70%',
                plugins: {
                    legend: {
                        display: true,
                        position: 'bottom',
                        labels: {
                            color: '#475569',
                            font: { size: 11, family: "'Plus Jakarta Sans', sans-serif", weight: '600' },
                            padding: 15,
                            usePointStyle: true,
                            pointStyle: 'circle'
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(255, 255, 255, 0.95)',
                        titleColor: '#1e293b',
                        bodyColor: '#1e293b',
                        borderColor: '#e2e8f0',
                        borderWidth: 1,
                        padding: 10,
                        displayColors: true,
                        callbacks: {
                            label: (ctx) => ` ${ctx.label}: ${ctx.parsed.toFixed(1)}%`
                        }
                    }
                }
            }
        });
    },

    async loadEvolucion(carteraId, periodo, renderId) {
        const wrapper = document.querySelector('.evolucion-canvas-wrapper');
        if (!wrapper) return;
        const cacheKey = `${carteraId}_${periodo}_${this.chartMode}`;
        let data = this.evolucionCache[cacheKey];
        if (!data) {
            wrapper.style.opacity = '0.5';
            try {
                const isIndividual = this.chartMode === 'individual';
                const res = await fetch(`/api/carteras/${carteraId}/evolucion?periodo=${periodo}&individual=${isIndividual}`);
                if (renderId && this._currentRenderId !== renderId) return;
                if (!res.ok) throw new Error('Error');
                data = await res.json();
                if (!data.error) this.evolucionCache[cacheKey] = data;
            } catch (err) { wrapper.style.opacity = '1'; return; }
            wrapper.style.opacity = '1';
        }
        if (!data || data.error) {
            if (this.evolucionChart) this.evolucionChart.destroy();
            const msg = data?.mensaje || 'No hay datos disponibles para este periodo';
            wrapper.innerHTML = `
                <div class="chart-error-container" style="height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:20px;">
                    <img src="/static/images/arrow_increasing.svg" alt="Error" style="width:40px; opacity:0.3; margin-bottom:10px;">
                    <p style="color:var(--text-muted); font-size:0.9rem; max-width:250px;">${msg}</p>
                </div>
            `;
            return;
        }
        if (this.evolucionChart) this.evolucionChart.destroy();
        const oldCanvas = document.getElementById('carteraEvolucionChart');
        if (oldCanvas) {
            const chartArea = Chart.getChart(oldCanvas);
            if (chartArea) chartArea.destroy();
        }
        wrapper.innerHTML = '<canvas id="carteraEvolucionChart" style="opacity: 0; transition: opacity 0.4s ease;"></canvas>';
        const canvas = document.getElementById('carteraEvolucionChart');
        const ctx = canvas.getContext('2d');

        const isMultiline = this.chartMode === 'individual' && data.datasets;
        let datasets = [];

        if (isMultiline) {
            const colores = ['#5EBC9A', '#6B9EDC', '#9284D1', '#F5AF5F', '#E8857A', '#7CC2C2', '#FACC63', '#B2D89B'];
            datasets = data.datasets.map((ds, i) => ({
                label: ds.label,
                data: ds.data,
                borderColor: colores[i % colores.length],
                borderWidth: 2,
                fill: false,
                tension: 0,
                pointRadius: 0,
                pointHoverRadius: 4
            }));
        } else {
            datasets = [{
                label: 'Valor cartera',
                data: data.valores,
                borderColor: data.color || '#2E5A27',
                borderWidth: 3,
                fill: false,
                tension: 0,
                pointRadius: 0,
                pointHoverRadius: 6,
                pointHoverBackgroundColor: data.color || '#2E5A27',
                pointHoverBorderColor: '#ffffff',
                pointHoverBorderWidth: 2
            }];
        }

        this.evolucionChart = new Chart(ctx, {
            type: 'line',
            plugins: [{
                afterRender: (chart) => { chart.canvas.style.opacity = '1'; }
            }],
            data: {
                labels: data.fechas,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false
                },
                plugins: {
                    legend: {
                        display: isMultiline,
                        position: 'top',
                        labels: {
                            boxWidth: 10,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            font: { size: 10, family: "'Plus Jakarta Sans', sans-serif" }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(255, 255, 255, 0.95)',
                        titleColor: '#1e293b',
                        bodyColor: '#1e293b',
                        borderColor: '#e2e8f0',
                        borderWidth: 1,
                        padding: 12,
                        displayColors: isMultiline,
                        callbacks: {
                            label: (ctx) => {
                                const val = formatMoney(ctx.parsed.y);
                                return isMultiline ? ` ${ctx.dataset.label}: ${val}` : ` ${val}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        display: true,
                        grid: { display: false },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 10, family: "'Plus Jakarta Sans', sans-serif" },
                            maxRotation: 0,
                            autoSkip: true,
                            maxTicksLimit: 6
                        }
                    },
                    y: {
                        display: true,
                        position: 'right',
                        grid: { color: 'rgba(148, 163, 184, 0.1)', drawBorder: false },
                        ticks: {
                            color: '#94a3b8',
                            font: { size: 10, family: "'Plus Jakarta Sans', sans-serif" },
                            callback: (val) => formatMoney(val)
                        }
                    }
                }
            }
        });
    },

    openModal() {
        this.activosModal = [];
        this.renderActivosModal();
        document.getElementById('carteraNombre').value = '';
        document.getElementById('carteraFecha').value = '';
        document.getElementById('tickerSearchInput').value = '';
        document.getElementById('tickerCifra').value = '';
        document.getElementById('modalError').style.display = 'none';
        document.getElementById('modalNuevaCartera').style.display = 'flex';
    },

    closeModal() {
        document.getElementById('modalNuevaCartera').style.display = 'none';
        const suggestions = document.getElementById('tickerSuggestions');
        if (suggestions) suggestions.style.display = 'none';
    },

    async buscarTicker() {
        const input = document.getElementById('tickerSearchInput');
        const suggestions = document.getElementById('tickerSuggestions');
        if (!input || !suggestions) return;
        const query = input.value.trim();
        if (query.length < 1) { suggestions.style.display = 'none'; return; }
        try {
            const res = await fetch(`/api/carteras/buscar-ticker?q=${encodeURIComponent(query)}`);
            if (!res.ok) return;
            const tickers = await res.json();
            if (tickers.length === 0) { suggestions.style.display = 'none'; return; }
            suggestions.innerHTML = tickers.map(t => `
                <div class="ticker-suggestion-item" data-ticker="${t.ticker}">
                    <span class="suggestion-ticker">${t.ticker}</span>
                    <span class="suggestion-nombre">${t.nombre}</span>
                </div>
            `).join('');
            suggestions.querySelectorAll('.ticker-suggestion-item').forEach(item => {
                item.addEventListener('click', () => {
                    input.value = item.dataset.ticker;
                    suggestions.style.display = 'none';
                    document.getElementById('carteraFecha')?.focus();
                });
            });
            suggestions.style.display = 'block';
        } catch (err) { console.error(err); }
    },

    async addActivo() {
        const tickerInput = document.getElementById('tickerSearchInput');
        const cifraInput = document.getElementById('tickerCifra');
        const fechaInput = document.getElementById('carteraFecha');
        const btnAdd = document.getElementById('btnAddActivo');
        if (!tickerInput || !cifraInput || !fechaInput) return;
        const ticker = tickerInput.value.trim().toUpperCase();
        const cifra = parseFloat(cifraInput.value);
        const fecha = fechaInput.value;
        if (!ticker) return;
        if (!fecha) { this.showModalError('Selecciona la fecha de compra'); return; }
        if (isNaN(cifra) || cifra <= 0) return;

        // Permitimos mismo ticker en fechas distintas si el usuario quiere, o no? 
        // Por simplificar, si el ticker ya está en esta misma fecha, podemos sumar, pero vamos a dejarlo como items separados o avisar.
        // User dijo "los activos se pueden comprar en diferentes fechas".

        btnAdd.disabled = true; btnAdd.style.opacity = '0.5';
        try {
            const res = await fetch(`/api/carteras/verificar-activo?ticker=${ticker}&fecha=${fecha}`);
            const data = await res.json();
            if (!data.valido) { this.showModalError(data.mensaje); return; }

            this.activosModal.push({ ticker, cifra, fecha_compra: fecha });
            this.renderActivosModal();

            // Limpiar
            tickerInput.value = '';
            cifraInput.value = '';
            tickerInput.focus();
            document.getElementById('modalError').style.display = 'none';
        } catch (e) { this.showModalError('Error al validar'); }
        finally { btnAdd.disabled = false; btnAdd.style.opacity = '1'; }
    },

    renderActivosModal() {
        const list = document.getElementById('activosAddedList');
        const totalLabel = document.getElementById('labelTotalInvertido');
        if (!list) return;
        const total = this.activosModal.reduce((sum, a) => sum + a.cifra, 0);
        list.innerHTML = this.activosModal.map((a, i) => `
            <div class="activo-added-item">
                <div style="display: flex; flex-direction: column;">
                    <span class="added-ticker">${a.ticker}</span>
                    <span style="font-size: 0.7rem; opacity: 0.7;">${a.fecha_compra}</span>
                </div>
                <span class="added-porcentaje">${formatMoney(a.cifra)}</span>
                <button class="btn btn-icon btn-xs btn-remove-activo" data-index="${i}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            </div>
        `).join('');
        list.querySelectorAll('.btn-remove-activo').forEach(btn => {
            btn.addEventListener('click', () => {
                this.activosModal.splice(parseInt(btn.dataset.index), 1);
                this.renderActivosModal();
            });
        });
        if (totalLabel) totalLabel.textContent = formatMoney(total);
    },

    async crearCartera() {
        const nombre = document.getElementById('carteraNombre')?.value?.trim();
        if (!nombre || this.activosModal.length === 0) { this.showModalError('Datos incompletos'); return; }

        const totalDinero = this.activosModal.reduce((s, a) => s + a.cifra, 0);

        // Convertimos cifras a porcentajes para el backend (opcional, pero lo pide el schema)
        const activosParaBackend = this.activosModal.map(a => ({
            ticker: a.ticker,
            cifra: a.cifra,
            porcentaje: (a.cifra / totalDinero) * 100,
            fecha_compra: a.fecha_compra
        }));

        const btnCrear = document.getElementById('btnCrearCartera');
        if (btnCrear) { btnCrear.disabled = true; btnCrear.innerHTML = 'Creando...'; }

        // La fecha de "la cartera" será hoy como dice el usuario
        const hoy = new Date().toISOString().split('T')[0];

        try {
            const res = await fetch('/api/carteras', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre,
                    fecha_compra: hoy,
                    dinero_invertido: totalDinero,
                    activos: activosParaBackend
                })
            });
            if (!res.ok) { const err = await res.json(); throw new Error(err.detail || 'Error'); }
            this.closeModal();
            this.detalleCache = {};
            await this.loadCarteras();
        } catch (err) { this.showModalError(err.message); }
        finally {
            if (btnCrear) {
                btnCrear.disabled = false;
                btnCrear.innerHTML = `<img src="/static/images/check.svg" alt="Crear" width="16" height="16"> Crear Cartera`;
            }
        }
    },

    async deleteCartera(carteraId) {
        try {
            const res = await fetch(`/api/carteras/${carteraId}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Error');
            delete this.detalleCache[carteraId];
            if (this.carteraSeleccionada && String(this.carteraSeleccionada.id) === String(carteraId)) {
                this.carteraSeleccionada = null;
                window.currentCarteraId = null;
                window.history.pushState({ section: 'carteras' }, '', '/carteras');
                document.getElementById('section-carteras')?.classList.add('empty-state-active');
            }
            await this.loadCarteras();
        } catch (err) { console.error(err); }
    },

    showModalError(msg) {
        const el = document.getElementById('modalError');
        if (el) { el.textContent = msg; el.style.display = 'block'; }
    },

    //EDICION CARTERAS

    async openEditModal(carteraId) {
        this.editCarteraId = carteraId;
        this.activosEditModal = [];
        this.renderActivosEditModal();
        document.getElementById('editCarteraNombre').value = '';
        document.getElementById('editCarteraFecha').value = '';
        document.getElementById('editTickerSearchInput').value = '';
        document.getElementById('editTickerCifra').value = '';
        document.getElementById('editModalError').style.display = 'none';

        //cargar datos de la cartera desde cache o API
        let cartera = this.detalleCache[carteraId];
        if (!cartera || !cartera.activos || cartera.activos.length === 0) {
            try {
                const res = await fetch(`/api/carteras/${carteraId}`);
                if (res.ok) {
                    cartera = await res.json();
                    this.detalleCache[carteraId] = cartera;
                } else {
                    showToast('Error al cargar la cartera', 'error');
                    return;
                }
            } catch (e) {
                console.error(e);
                showToast('Error al cargar la cartera', 'error');
                return;
            }
        }

        //rellenar nombre
        document.getElementById('editCarteraNombre').value = cartera.nombre || '';

        //rellenar activos existentes
        if (cartera.activos && cartera.activos.length > 0) {
            this.activosEditModal = cartera.activos.map(a => {
                const cifra = a.cifra || ((a.porcentaje / 100) * (cartera.dinero_invertido || 0));
                const fecha = a.fecha_compra ? a.fecha_compra.split('T')[0] : '';
                return {
                    ticker: a.ticker,
                    cifra: parseFloat(cifra.toFixed(2)),
                    fecha_compra: fecha
                };
            });
            this.renderActivosEditModal();
        }

        document.getElementById('modalEditarCartera').style.display = 'flex';
    },

    closeEditModal() {
        document.getElementById('modalEditarCartera').style.display = 'none';
        const suggestions = document.getElementById('editTickerSuggestions');
        if (suggestions) suggestions.style.display = 'none';
        this.editCarteraId = null;
    },

    async buscarTickerEdit() {
        const input = document.getElementById('editTickerSearchInput');
        const suggestions = document.getElementById('editTickerSuggestions');
        if (!input || !suggestions) return;
        const query = input.value.trim();
        if (query.length < 1) { suggestions.style.display = 'none'; return; }
        try {
            const res = await fetch(`/api/carteras/buscar-ticker?q=${encodeURIComponent(query)}`);
            if (!res.ok) return;
            const tickers = await res.json();
            if (tickers.length === 0) { suggestions.style.display = 'none'; return; }
            suggestions.innerHTML = tickers.map(t => `
                <div class="ticker-suggestion-item" data-ticker="${t.ticker}">
                    <span class="suggestion-ticker">${t.ticker}</span>
                    <span class="suggestion-nombre">${t.nombre}</span>
                </div>
            `).join('');
            suggestions.querySelectorAll('.ticker-suggestion-item').forEach(item => {
                item.addEventListener('click', () => {
                    input.value = item.dataset.ticker;
                    suggestions.style.display = 'none';
                    document.getElementById('editCarteraFecha')?.focus();
                });
            });
            suggestions.style.display = 'block';
        } catch (err) { console.error(err); }
    },

    async addActivoEdit() {
        const tickerInput = document.getElementById('editTickerSearchInput');
        const cifraInput = document.getElementById('editTickerCifra');
        const fechaInput = document.getElementById('editCarteraFecha');
        const btnAdd = document.getElementById('btnEditAddActivo');
        if (!tickerInput || !cifraInput || !fechaInput) return;
        const ticker = tickerInput.value.trim().toUpperCase();
        const cifra = parseFloat(cifraInput.value);
        const fecha = fechaInput.value;
        if (!ticker) return;
        if (!fecha) { this.showEditModalError('Selecciona la fecha de compra'); return; }
        if (isNaN(cifra) || cifra <= 0) return;

        btnAdd.disabled = true; btnAdd.style.opacity = '0.5';
        try {
            const res = await fetch(`/api/carteras/verificar-activo?ticker=${ticker}&fecha=${fecha}`);
            const data = await res.json();
            if (!data.valido) { this.showEditModalError(data.mensaje); return; }

            this.activosEditModal.push({ ticker, cifra, fecha_compra: fecha });
            this.renderActivosEditModal();

            tickerInput.value = '';
            cifraInput.value = '';
            tickerInput.focus();
            document.getElementById('editModalError').style.display = 'none';
        } catch (e) { this.showEditModalError('Error al validar'); }
        finally { btnAdd.disabled = false; btnAdd.style.opacity = '1'; }
    },

    renderActivosEditModal() {
        const list = document.getElementById('editActivosAddedList');
        const totalLabel = document.getElementById('editLabelTotalInvertido');
        if (!list) return;
        const total = this.activosEditModal.reduce((sum, a) => sum + a.cifra, 0);
        list.innerHTML = this.activosEditModal.map((a, i) => `
            <div class="activo-added-item">
                <div style="display: flex; flex-direction: column;">
                    <span class="added-ticker">${a.ticker}</span>
                    <span style="font-size: 0.7rem; opacity: 0.7;">${a.fecha_compra}</span>
                </div>
                <span class="added-porcentaje">${formatMoney(a.cifra)}</span>
                <button class="btn btn-icon btn-xs btn-remove-activo" data-index="${i}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            </div>
        `).join('');
        list.querySelectorAll('.btn-remove-activo').forEach(btn => {
            btn.addEventListener('click', () => {
                this.activosEditModal.splice(parseInt(btn.dataset.index), 1);
                this.renderActivosEditModal();
            });
        });
        if (totalLabel) totalLabel.textContent = formatMoney(total);
    },

    async editarCartera() {
        const nombre = document.getElementById('editCarteraNombre')?.value?.trim();
        if (!nombre || this.activosEditModal.length === 0) { this.showEditModalError('Datos incompletos'); return; }

        const totalDinero = this.activosEditModal.reduce((s, a) => s + a.cifra, 0);

        const activosParaBackend = this.activosEditModal.map(a => ({
            ticker: a.ticker,
            cifra: a.cifra,
            porcentaje: (a.cifra / totalDinero) * 100,
            fecha_compra: a.fecha_compra
        }));

        const btnGuardar = document.getElementById('btnGuardarCartera');
        if (btnGuardar) { btnGuardar.disabled = true; btnGuardar.innerHTML = 'Guardando...'; }

        const hoy = new Date().toISOString().split('T')[0];
        //guardar el id antes de cerrar el modal (closeEditModal lo pone a null)
        const carteraId = this.editCarteraId;

        try {
            const res = await fetch(`/api/carteras/${carteraId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre,
                    fecha_compra: hoy,
                    dinero_invertido: totalDinero,
                    activos: activosParaBackend
                })
            });
            if (!res.ok) { const err = await res.json(); throw new Error(err.detail || 'Error'); }
            this.closeEditModal();
            //limpiar caches para forzar recarga
            delete this.detalleCache[carteraId];
            this.evolucionCache = {};
            await this.loadCarteras();
            //si la cartera editada estaba seleccionada, reseleccionarla
            if (this.carteraSeleccionada && String(this.carteraSeleccionada.id) === String(carteraId)) {
                this.carteraSeleccionada = null; //forzar recarga completa
                await this.selectCartera(carteraId);
            }
            showToast('Cartera actualizada correctamente', 'success');
        } catch (err) { this.showEditModalError(err.message); }
        finally {
            if (btnGuardar) {
                btnGuardar.disabled = false;
                btnGuardar.innerHTML = `<img src="/static/images/check.svg" alt="Guardar" width="16" height="16"> Guardar Cambios`;
            }
        }
    },

    showEditModalError(msg) {
        const el = document.getElementById('editModalError');
        if (el) { el.textContent = msg; el.style.display = 'block'; }
    },

    handlePopstate() {
        const path = window.location.pathname;
        const match = path.match(/\/carteras\/(\d+)/);

        if (match) {
            const id = match[1];
            // Solo seleccionar si es distinta a la actual
            if (!this.carteraSeleccionada || String(this.carteraSeleccionada.id) !== String(id)) {
                this.selectCartera(id);
            }
        } else if (path === '/carteras' || path === '/carteras/') {
            if (this.carteraSeleccionada) {
                this.carteraSeleccionada = null;
                window.currentCarteraId = null;
                document.getElementById('section-carteras')?.classList.add('empty-state-active');
                document.querySelectorAll('.sidebar-item').forEach(c => c.classList.remove('active'));
                document.querySelectorAll('.top-cartera-card').forEach(c => c.classList.remove('selected'));
            }
        }
    }
};
