// src/ventosync-card.js
// ============================================================
// VentoSync Card – Main Entry Point
// Custom Lovelace card for VentoSync HRV fan control.
// ============================================================

import { CircularSlider } from './circular-slider.js';
import { cardStyles } from './styles.js';
import { discoverEntities, getAlerts, getNightText, isVentoSyncFan } from './discovery.js';
import { getConfigForm } from './editor.js';
import {
    CARD_VERSION,
    CARD_TAG,
    CARD_NAME,
    CARD_DESCRIPTION,
    STEP_COUNT,
    STEP_LABELS,
    DEFAULT_CONFIG,
    SENSOR_CONFIG,
    HRV_ICON_SVG,
    CO2_RING_MIN,
    CO2_RING_MAX,
    getPresetColors,
    getThresholdColor,
    escapeHtml,
    INTEGER_SENSORS,
} from './constants.js';

// ── Console Banner ─────────────────────────────────────────
/* eslint-disable no-console */
console.info(
    `%c VENTOSYNC-CARD %c v${CARD_VERSION} `,
    'color:#fff;background:#4FC3F7;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px',
    'color:#4FC3F7;background:#eee;font-weight:700;padding:2px 6px;border-radius:0 4px 4px 0',
);
/* eslint-enable no-console */

// ── Card Class ─────────────────────────────────────────────
class VentoSyncCard extends HTMLElement {

    constructor() {
        super();
        this.attachShadow({ mode: 'open' });

        /** @type {object|null} */
        this._config = null;
        /** @type {object|null} */
        this._hass = null;
        /** @type {CircularSlider|null} */
        this._slider = null;
        /** @type {number|null} */
        this._dragStep = null;
        /** @type {boolean} */
        this._initialized = false;
        /** Entity IDs of the device, see discovery.js */
        this._discovered = {};
        this._registry = null;
    }

    // ── Lifecycle ──────────────────────────────────────────

    connectedCallback() {
        // Re-render if we already have data (e.g. after being moved in DOM)
        if (this._config && this._hass) {
            this._render();
        }
    }

    disconnectedCallback() {
        if (this._slider) {
            this._slider.destroy();
        }
    }

    // ── Config ─────────────────────────────────────────────

    setConfig(config) {
        if (!config.entity) {
            throw new Error('VentoSync Card: "entity" is required.');
        }
        if (!config.entity.startsWith('fan.')) {
            throw new Error('VentoSync Card: entity must be a fan entity (fan.xxx).');
        }

        this._config = { ...DEFAULT_CONFIG, ...config };
        this._registry = null;

        // (Re)create slider
        if (this._slider) {
            this._slider.destroy();
        }
        this._slider = new CircularSlider({
            radius: this._config.slider_radius,
            strokeWidth: this._config.slider_stroke,
            steps: STEP_COUNT,
            onValueChange: (step) => this._onSliderChange(step),
            onValueCommit: (step) => this._onSliderCommit(step),
        });

        this._initialized = false;
        if (this._hass) {
            this._render();
        }
    }

    // ── Hass Property ──────────────────────────────────────

    set hass(hass) {
        const oldState = this._entityState;
        const oldHass = this._hass;
        this._hass = hass;
        this._updateDiscovery();
        const newState = this._entityState;

        // Only re-render if relevant state changed
        let changed =
            !oldState ||
            oldState.state !== newState?.state ||
            oldState.attributes?.percentage !== newState?.attributes?.percentage ||
            oldState.attributes?.preset_mode !== newState?.attributes?.preset_mode;

        // Also check configured sensor entities (for CO₂ ring, etc.)
        if (!changed && this._config) {
            for (const entityId of Object.values(this._entityIds)) {
                if (entityId &&
                    oldHass?.states?.[entityId]?.state !== hass?.states?.[entityId]?.state) {
                    changed = true;
                    break;
                }
            }
        }

        if (changed || !this._initialized) {
            this._render();
        }
    }

    get hass() {
        return this._hass;
    }

    // ── Entity Accessors ───────────────────────────────────

    get _entityState() {
        return this._hass?.states?.[this._config?.entity];
    }

    /** Refresh the discovered entity IDs when Home Assistant's registry changed. */
    _updateDiscovery() {
        if (!this._config || !this._hass || this._registry === this._hass.entities) { return; }
        this._registry = this._hass.entities;
        this._discovered = this._config.auto_discover
            ? discoverEntities(this._hass, this._config.entity)
            : {};
        this._initialized = false;
    }

    /** All entity IDs in use: discovered ones, overridden by the configuration. */
    get _entityIds() {
        const configured = Object.fromEntries(
            Object.entries(this._config?.sensors ?? {}).filter(([, id]) => id),
        );
        return { ...this._discovered, ...configured };
    }

    get _isOn() {
        const state = this._entityState?.state;
        return state === 'on';
    }

    get _isUnavailable() {
        const state = this._entityState?.state;
        return !state || state === 'unavailable' || state === 'unknown';
    }

    get _currentStep() {
        const pct = this._entityState?.attributes?.percentage ?? 0;
        return Math.round(pct / (100 / STEP_COUNT));
    }

    get _displayStep() {
        if (this._dragStep !== null) {
            return this._dragStep;
        }
        return this._isOn ? this._currentStep : 0;
    }

    get _presetMode() {
        return this._entityState?.attributes?.preset_mode ?? 'Wärmerückgewinnung';
    }

    get _entityName() {
        return (
            this._config.name ??
            this._entityState?.attributes?.friendly_name ??
            'VentoSync'
        );
    }

    // ── Sensor Data ────────────────────────────────────────

    _getSensorData() {
        const sensors = this._entityIds;
        const configured = this._config.sensors ?? {};
        const result = {};

        for (const [key, entityId] of Object.entries(sensors)) {
            // Status, night mode and faults are no sensor readouts
            if (!SENSOR_CONFIG[key] && !configured[key]) { continue; }
            const state = this._hass?.states?.[entityId];
            if (!state) { continue; }

            const sensorConf = SENSOR_CONFIG[key];
            const numValue = parseFloat(state.state);
            const isNumeric = !isNaN(numValue);

            result[key] = {
                value: isNumeric ? numValue : state.state,
                displayValue: this._formatValue(key, state.state, numValue),
                unit: sensorConf?.unit ?? state.attributes?.unit_of_measurement ?? '',
                icon: sensorConf?.icon ?? 'mdi:information',
                label: sensorConf?.label ?? key,
                color: isNumeric ? getThresholdColor(numValue, sensorConf?.thresholds) : null,
                available: state.state !== 'unavailable',
            };
        }
        return result;
    }

    _formatValue(key, state, numValue) {
        if (!isNaN(numValue)) {
            const digits = INTEGER_SENSORS.includes(key) ? 0 : 1;
            return numValue.toLocaleString(this._hass?.locale?.language ?? 'de', {
                minimumFractionDigits: digits,
                maximumFractionDigits: digits,
                useGrouping: false,
            });
        }
        const text = { on: 'Ja', off: 'Nein', unknown: '–', unavailable: '–' }[state];
        return text ?? escapeHtml(state);
    }

    /** Text of an entity, null if it has no usable state. */
    _textState(key) {
        const state = this._hass?.states?.[this._entityIds[key]]?.state;
        return !state || ['unknown', 'unavailable'].includes(state) ? null : state;
    }

    _getChips() {
        const ids = this._entityIds;
        const chips = [];
        if (this._config.show_alerts) {
            chips.push(...getAlerts(this._hass, ids));
        }
        const direction = this._config.show_direction && this._isOn ? this._textState('direction') : null;
        if (direction) {
            const icon = direction.startsWith('Zuluft') ? 'mdi:home-import-outline'
                : direction.startsWith('Abluft') ? 'mdi:home-export-outline' : 'mdi:pause';
            chips.push({ level: 'plain', icon, text: direction, entityId: ids.direction });
        }
        const night = this._config.show_night ? getNightText(this._hass, ids) : null;
        if (night) {
            chips.push({ level: 'plain', icon: 'mdi:weather-night', text: night, entityId: ids.night });
        }
        return chips;
    }

    _getVisibleSensors() {
        const showList = this._config.show_sensors;
        const sensorData = this._getSensorData();

        if (!showList || showList.length === 0) {
            return Object.entries(sensorData);
        }
        return showList
            .filter((key) => sensorData[key])
            .map((key) => [key, sensorData[key]]);
    }

    /**
     * Get CO₂ ring data for the inner arc visualization.
     * Returns { fraction, color, value } or null if unavailable.
     */
    _getCo2RingData() {
        const sensorData = this._getSensorData();
        const co2 = sensorData.co2;
        if (!co2 || !co2.available || typeof co2.value !== 'number') {
            return null;
        }
        const fraction = Math.min(1, Math.max(0,
            (co2.value - CO2_RING_MIN) / (CO2_RING_MAX - CO2_RING_MIN)
        ));
        return {
            fraction,
            color: co2.color || '#81C784',
            value: co2.value,
        };
    }

    /**
     * Calculate colored segments for the hollow background track.
     */
    _getCo2SegmentsData() {
        const segments = [];
        const min = CO2_RING_MIN;
        const max = CO2_RING_MAX;
        const range = max - min;
        let lastFraction = 0;
        
        for (const t of SENSOR_CONFIG.co2.thresholds) {
            let tMax = t.max;
            if (tMax > max) {
                tMax = max;
            }
            if (tMax <= min) {
                continue;
            }
            
            const fraction = (tMax - min) / range;
            segments.push({
                start: lastFraction,
                end: fraction,
                color: t.color
            });
            lastFraction = fraction;
            if (fraction >= 1) {
                break;
            }
        }
        return segments;
    }

    // ── Slider Callbacks ───────────────────────────────────

    _onSliderChange(step) {
        this._dragStep = step;
        this._render();
    }

    _onSliderCommit(step) {
        this._dragStep = null;
        this._setFanStep(step);
        this._render();
    }

    // ── HA Service Calls ───────────────────────────────────

    _setFanStep(step) {
        if (!this._hass || !this._config) { return; }

        if (step === 0) {
            this._hass.callService('fan', 'turn_off', {
                entity_id: this._config.entity,
            });
        } else {
            const percentage = Math.round((step / STEP_COUNT) * 100);
            this._hass.callService('fan', 'set_percentage', {
                entity_id: this._config.entity,
                percentage,
            });
        }
    }

    _togglePower() {
        if (!this._hass || !this._config) { return; }
        this._hass.callService('fan', 'toggle', {
            entity_id: this._config.entity,
        });
    }

    _cyclePreset() {
        if (!this._hass || !this._config) { return; }
        const presets = this._entityState?.attributes?.preset_modes ?? [];
        if (presets.length === 0) { return; }

        const currentIdx = presets.indexOf(this._presetMode);
        const nextIdx = (currentIdx + 1) % presets.length;

        this._hass.callService('fan', 'set_preset_mode', {
            entity_id: this._config.entity,
            preset_mode: presets[nextIdx],
        });
    }

    // ── Render ─────────────────────────────────────────────

    _render() {
        if (!this._config || !this._hass) { return; }

        const entity = this._entityState;
        if (!entity) {
            this.shadowRoot.innerHTML = `
        <ha-card>
          <div class="not-found">
            Entity not found: <strong>${escapeHtml(this._config.entity)}</strong>
          </div>
        </ha-card>
      `;
            return;
        }

        const colors = getPresetColors(this._presetMode, this._isOn);
        const step = this._displayStep;
        const slider = this._slider;

        // Update slider value (without triggering callbacks)
        slider.value = step;

        // SVG geometry
        const trackPath = slider.getTrackPath();
        const activePath = slider.getActivePath(step);
        const thumb = slider.getThumbPosition(step);
        const ticks = slider.getTicks();
        const isDragging = slider.isDragging;

        // Sensor data
        const visibleSensors = this._getVisibleSensors();
        const row1Keys = ['co2', 'temperature', 'humidity', 'iaq', 'voc_index', 'nox_index', 'pressure', 'presence'];
        const row1Sensors = visibleSensors.filter(([key]) => row1Keys.includes(key));
        const row2Sensors = visibleSensors.filter(([key]) => !row1Keys.includes(key));
        const co2Ring = this._getCo2RingData();
        const status = this._config.show_status && !this._isUnavailable ? this._textState('status') : null;
        const chips = this._isUnavailable ? [] : this._getChips();

        // CO₂ inner ring geometry
        const co2InnerRadius = slider.radius - 16;
        const co2ActiveStroke = 8;
        const co2TrackPath = slider.getInnerTrackPath(co2InnerRadius);
        const co2ActivePath = co2Ring
            ? slider.getInnerArcPath(co2InnerRadius, co2Ring.fraction)
            : '';
        const co2Color = co2Ring?.color ?? '#81C784';

        const co2Segments = this._getCo2SegmentsData().map(seg => ({
            color: seg.color,
            path: slider.getInnerArcSegmentPath(co2InnerRadius, seg.start, seg.end)
        }));
        
        // Generate a unique ID for the mask to prevent cross-card bleeding
        const maskId = `vs-hollow-mask-${this._config.entity.replace(/[^a-zA-Z0-9]/g, '-')}`;

        // Update host attribute for CSS animations
        this.setAttribute('data-preset', this._isOn ? this._presetMode : 'off');

        // Build HTML
        this.shadowRoot.innerHTML = `
      <style>${cardStyles}</style>
      <ha-card>
        <div class="card-content ${this._isUnavailable ? 'unavailable' : ''}">
<!---->
          <!-- Header -->
          <div class="header">
            <span class="name">${escapeHtml(this._entityName)}</span>
            ${this._isOn ? `
              <span class="preset-badge"
                    style="--vs-preset-color: ${colors.primary}">
                ${escapeHtml(this._presetMode)}
              </span>
            ` : ''}
          
</div>



          <!-- Circular Slider + Icon -->
          <div class="slider-container">
            <svg class="slider-svg"
                 viewBox="0 0 ${slider.size} ${slider.size}">
<!---->
              <!-- Track arc -->
              <path class="slider-track"
                    d="${trackPath}"
                    fill="none"
                    stroke="${colors.track}"
                    stroke-width="${slider.strokeWidth}"
                    stroke-linecap="round"/>
<!---->
              <defs>
                <mask id="${maskId}">
                  <path d="${co2TrackPath}" stroke="white" stroke-width="${co2ActiveStroke}" fill="none" stroke-linecap="round"/>
                  <!-- Cut out the inside to make it hollow, leaving a 1.5px border -->
                  <path d="${co2TrackPath}" stroke="black" stroke-width="${co2ActiveStroke - 3}" fill="none" stroke-linecap="round"/>
                </mask>
              </defs>
              
              <!-- CO₂ inner ring track (hollow colored segments) -->
              <g class="co2-ring-track" mask="url(#${maskId})">
                ${co2Segments.map(seg => `
                  <path d="${seg.path}"
                        stroke="${seg.color}"
                        stroke-width="${co2ActiveStroke}"
                        fill="none"
                        stroke-linecap="butt"
                        opacity="0.5"/>
                `).join('')}
              </g>
              ${co2ActivePath ? `
                <path class="co2-ring-active"
                      d="${co2ActivePath}"
                      fill="none"
                      stroke="${co2Color}"
                      stroke-width="${co2ActiveStroke}"
                      stroke-linecap="round"
                      style="--vs-co2-glow: ${co2Color}"/>
              ` : ''}
              <!-- Tick marks -->
              ${ticks.map((t) => `
                <line class="tick"
                      x1="${t.x1}" y1="${t.y1}"
                      x2="${t.x2}" y2="${t.y2}"
                      stroke="${t.step <= step && this._isOn ? colors.primary : 'var(--divider-color, rgba(0,0,0,0.12))'}"
                      stroke-width="${t.isMajor ? 2.5 : 1.5}"
                      stroke-linecap="round"
                      opacity="${t.step <= step && this._isOn ? 1 : 0.3}"/>
              `).join('')}
<!---->
              <!-- Active arc -->
              ${activePath ? `
                <path class="slider-active ${isDragging ? 'dragging' : ''}"
                      d="${activePath}"
                      fill="none"
                      stroke="${colors.primary}"
                      stroke-width="${slider.strokeWidth}"
                      stroke-linecap="round"/>
              ` : ''}
<!---->
              <!-- Thumb -->
              ${this._isOn ? `
                <circle class="thumb ${isDragging ? 'dragging' : ''}"
                        cx="${thumb.x}" cy="${thumb.y}"
                        r="${isDragging ? 12 : 10}"
                        fill="white"
                        stroke="${colors.primary}"
                        stroke-width="2.5"/>
              ` : ''}
            </svg>
<!---->
            <!-- Center icon + value -->
            <div class="center-icon ${this._isOn ? 'on' : 'off'}"
                 style="--vs-icon-color: ${colors.primary}">
              ${this._config.icon_url
                ? `<img class="icon-img" src="${escapeHtml(this._config.icon_url)}" alt="HRV"/>`
                : `<div class="icon-svg">${HRV_ICON_SVG}</div>`
              }
              ${co2Ring ? `
                <div class="co2-display" style="--vs-co2-color: ${co2Color}">
                  <span class="co2-label">CO₂</span>
                  <span class="co2-value">${co2Ring.value.toFixed(0)}</span>
                  <span class="co2-unit">ppm</span>
                </div>
              ` : ''}
              <div class="value-display">
                <span class="value-step">
                  ${this._isOn ? step : 'AUS'}
                </span>
                ${this._isOn && STEP_LABELS[step] ? `
                  <span class="value-label">${STEP_LABELS[step]}</span>
                ` : ''}
              </div>
            </div>
          </div>

          <!-- Unavailable notice -->
          ${this._isUnavailable ? `
            <div class="unavailable-text">Gerät nicht erreichbar</div>
          ` : ''}

          <!-- Automatic status -->
          ${status ? `
            <div class="status" role="button" tabindex="0"
                 data-entity="${escapeHtml(this._entityIds.status)}">${escapeHtml(status)}</div>
          ` : ''}

          <!-- Faults, direction, night mode -->
          ${chips.length > 0 ? `
            <div class="chips">
              ${chips.map((c) => `
                <div class="chip ${c.level}" role="button" tabindex="0"
                     data-entity="${escapeHtml(c.entityId)}">
                  <ha-icon icon="${c.icon}"></ha-icon>
                  <span>${escapeHtml(c.text)}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <!-- Sensor readouts -->
          ${row1Sensors.length > 0 ? `
            <div class="sensors">
              ${row1Sensors.map(([, s]) => `
                <div class="sensor" title="${escapeHtml(s.label)}">
                  <ha-icon icon="${s.icon}"></ha-icon>
                  <span class="sensor-value ${s.color ? 'threshold-colored' : ''}"
                        style="${s.color ? `color: ${s.color}` : ''}">
                    ${s.displayValue}
                  </span>
                  <span class="sensor-unit">${s.unit}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${row2Sensors.length > 0 ? `
            <div class="sensors sensors-secondary">
              ${row2Sensors.map(([, s]) => `
                <div class="sensor" title="${escapeHtml(s.label)}">
                  <ha-icon icon="${s.icon}"></ha-icon>
                  <span class="sensor-value ${s.color ? 'threshold-colored' : ''}"
                        style="${s.color ? `color: ${s.color}` : ''}">
                    ${s.displayValue}
                  </span>
                  <span class="sensor-unit">${s.unit}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}

        </div>
      </ha-card>
    `;

        // ── Attach Event Listeners (after DOM is built) ──────
        this._attachEventListeners();
        this._initialized = true;
    }

    _attachEventListeners() {
        const svg = this.shadowRoot.querySelector('.slider-svg');
        const icon = this.shadowRoot.querySelector('.center-icon');
        const badge = this.shadowRoot.querySelector('.preset-badge');

        if (svg && this._slider && !this._isUnavailable) {
            this._slider.svgElement = svg;
            svg.addEventListener('mousedown', (e) => this._slider.onPointerDown(e));
            svg.addEventListener('touchstart', (e) => this._slider.onPointerDown(e), { passive: false });
        }

        if (icon) {
            icon.addEventListener('click', () => this._togglePower());
        }

        this.shadowRoot.querySelectorAll('[data-entity]').forEach((el) => {
            const open = () => this._showMoreInfo(el.dataset.entity);
            el.addEventListener('click', open);
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    open();
                }
            });
        });

        if (badge) {
            badge.addEventListener('click', (e) => {
                e.stopPropagation();
                this._cyclePreset();
            });
        }
    }

    _showMoreInfo(entityId) {
        this.dispatchEvent(new CustomEvent('hass-more-info', {
            detail: { entityId },
            bubbles: true,
            composed: true,
        }));
    }

    // ── Card API ───────────────────────────────────────────

    getCardSize() {
        return 4;
    }

    getGridOptions() {
        // No fixed rows: the height depends on the visible sensors
        return { columns: 12, min_columns: 6 };
    }

    static getConfigForm() {
        return getConfigForm();
    }

    static getStubConfig(hass) {
        const fans = Object.keys(hass?.states ?? {}).filter((id) => isVentoSyncFan(hass, id));
        return { entity: fans[0] ?? 'fan.ventosync_hrv' };
    }
}

// ── Register ─────────────────────────────────────────────
customElements.define(CARD_TAG, VentoSyncCard);

window.customCards = window.customCards || [];
window.customCards.push({
    type: CARD_TAG,
    name: CARD_NAME,
    description: CARD_DESCRIPTION,
    preview: true,
    documentationURL: 'https://github.com/thomasengeroff-dotcom/ventosync-card',
    getEntitySuggestion: (hass, entityId) => (
        isVentoSyncFan(hass, entityId)
            ? { config: { type: `custom:${CARD_TAG}`, entity: entityId } }
            : null
    ),
});
