// src/discovery.js
// ============================================================
// VentoSync Card – Entity Discovery
// Finds the other entities of the VentoSync device that owns the
// configured fan. Pure functions, no DOM.
// ============================================================

/**
 * Entity ID endings of the VentoSync firmware (1.11.1). Home Assistant builds
 * the ID from area / device name + entity name, so only the ending is stable.
 * Several candidates: the first one that exists wins (board-dependent).
 */
export const ENTITY_SUFFIXES = Object.freeze({
    // Sensor row
    co2: ['sensor.effektiver_co2_wert'],
    temperature: ['sensor.scd41_temperatur', 'sensor.sht45_temperatur'],
    humidity: ['sensor.scd41_luftfeuchtigkeit', 'sensor.sht45_luftfeuchtigkeit'],
    pressure: ['sensor.bmp390_luftdruck'],
    presence: ['binary_sensor.radar_anwesenheit'],
    voc_index: ['sensor.sgp41_voc_index'],
    nox_index: ['sensor.sgp41_nox_index'],
    supply_temp: ['sensor.temp_zuluft_nach_wrg'],
    exhaust_temp: ['sensor.temp_abluft_innen'],
    outdoor_temp: ['sensor.aussentemperatur'],
    wrg_efficiency: ['sensor.wrg_effizienz'],
    wrg_energy: ['sensor.wrg_energie_zyklus'],
    rpm: ['sensor.lufter_drehzahl'],
    // Status line and chips
    status: ['sensor.automatik_status'],
    direction: ['sensor.lufter_richtung'],
    night: ['switch.nachtbetrieb'],
    night_level: ['number.nacht_stufe'],
    night_start: ['time.nacht_beginn'],
    night_end: ['time.nacht_ende'],
    window: ['sensor.fenstersperre_aktiv'],
    fan_fault: ['binary_sensor.lufter_storung'],
    fan_status: ['sensor.lufter_status'],
    co2_fault: ['binary_sensor.co2_sensor_storung'],
    voc_fault: ['binary_sensor.voc_sensor_storung'],
    climate_fault: ['binary_sensor.temperatur_feuchtesensor_storung'],
    humidity_alarm: ['binary_sensor.hohe_luftfeuchtigkeit'],
    filter_due: ['binary_sensor.filterwechsel_alarm'],
    filter_soon: ['binary_sensor.filter_bald_fallig'],
});

/**
 * Map the known keys to the entity IDs of the device that owns `fanEntityId`.
 * @returns {Record<string, string>} empty if the fan has no device
 */
export function discoverEntities(hass, fanEntityId) {
    const registry = hass?.entities ?? {};
    const deviceId = registry[fanEntityId]?.device_id;
    if (!deviceId) { return {}; }

    const ids = Object.keys(registry).filter((id) => registry[id].device_id === deviceId);
    const result = {};
    for (const [key, candidates] of Object.entries(ENTITY_SUFFIXES)) {
        for (const candidate of candidates) {
            const [domain, name] = candidate.split('.');
            const match = ids.find((id) => id === candidate ||
                (id.startsWith(`${domain}.`) && id.endsWith(`_${name}`)));
            if (match) {
                result[key] = match;
                break;
            }
        }
    }
    return result;
}

/** True for the fan entity of a VentoSync device. */
export function isVentoSyncFan(hass, entityId) {
    return entityId.startsWith('fan.') && (
        entityId.endsWith('ventosync_hrv') ||
        (hass?.states?.[entityId]?.attributes?.preset_modes ?? []).includes('Smart-Automatik')
    );
}

/** "22:00:00" → "22:00" */
function shortTime(state) {
    return /^\d\d:\d\d/.test(state ?? '') ? state.slice(0, 5) : null;
}

/** Faults and maintenance hints that are active right now, most urgent first. */
export function getAlerts(hass, ids) {
    const state = (key) => hass?.states?.[ids[key]]?.state;
    const alerts = [];
    const add = (key, level, icon, text) => alerts.push({ key, level, icon, text, entityId: ids[key] });

    if (state('fan_fault') === 'on') {
        const detail = state('fan_status');
        const known = detail && !['unknown', 'unavailable'].includes(detail);
        add('fan_fault', 'error', 'mdi:fan-alert', known ? `Lüfter: ${detail}` : 'Lüfter Störung');
    }
    if (state('co2_fault') === 'on') { add('co2_fault', 'error', 'mdi:alert-circle', 'CO2-Sensor ausgefallen'); }
    if (state('voc_fault') === 'on') { add('voc_fault', 'error', 'mdi:alert-circle', 'VOC-Sensor ausgefallen'); }
    if (state('climate_fault') === 'on') {
        add('climate_fault', 'error', 'mdi:alert-circle', 'Temperatur-/Feuchtesensor ausgefallen');
    }
    if (state('humidity_alarm') === 'on') {
        add('humidity_alarm', 'warning', 'mdi:water-alert', 'Hohe Luftfeuchtigkeit');
    }
    if (state('window') === 'Ja') { add('window', 'warning', 'mdi:window-open-variant', 'Fenster offen'); }
    if (state('filter_due') === 'on') {
        add('filter_due', 'warning', 'mdi:air-filter', 'Filter wechseln');
    } else if (state('filter_soon') === 'on') {
        add('filter_soon', 'info', 'mdi:air-filter', 'Filter bald fällig');
    }
    return alerts;
}

/** Night mode text, null while it is switched off or unknown. */
export function getNightText(hass, ids) {
    const state = (key) => hass?.states?.[ids[key]]?.state;
    if (state('night') !== 'on') { return null; }
    const start = shortTime(state('night_start'));
    const end = shortTime(state('night_end'));
    const level = parseInt(state('night_level'), 10);
    return 'Nacht' +
        (start && end ? ` ${start}–${end}` : '') +
        (isNaN(level) ? '' : ` · max. Stufe ${level}`);
}
