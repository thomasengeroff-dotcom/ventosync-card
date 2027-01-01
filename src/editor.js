// src/editor.js
// ============================================================
// VentoSync Card – Visual Editor
// Form description for Home Assistant's built-in card editor.
// ============================================================

import { EDITOR_SENSORS, SENSOR_CONFIG } from './constants.js';

const LABELS = Object.freeze({
    entity: 'VentoSync-Gerät (Lüfter)',
    name: 'Name',
    show_sensors: 'Angezeigte Werte',
    show_status: 'Automatik-Status',
    show_alerts: 'Störungen und Hinweise',
    show_night: 'Nachtbetrieb',
    show_direction: 'Luftrichtung',
    auto_discover: 'Werte des Geräts automatisch finden',
    sensors: 'Andere Sensoren verwenden',
});

const HELPERS = Object.freeze({
    entity: 'Die übrigen Werte des Geräts findet die Karte selbst.',
    show_alerts: 'Lüfter- und Sensorstörung, hohe Feuchte, offenes Fenster, Filterwechsel',
    show_night: 'Nur sichtbar, solange der Nachtbetrieb eingeschaltet ist',
});

const toggle = (name) => ({ name, default: true, selector: { boolean: {} } });

export function getConfigForm() {
    return {
        schema: [
            { name: 'entity', required: true, selector: { entity: { filter: { domain: 'fan' } } } },
            { name: 'name', selector: { text: {} } },
            {
                name: 'show_sensors',
                selector: {
                    select: {
                        multiple: true,
                        mode: 'dropdown',
                        options: EDITOR_SENSORS.map((key) => ({ value: key, label: SENSOR_CONFIG[key].label })),
                    },
                },
            },
            {
                type: 'grid',
                name: '',
                schema: ['show_status', 'show_alerts', 'show_night', 'show_direction'].map(toggle),
            },
            toggle('auto_discover'),
            {
                type: 'expandable',
                name: 'sensors',
                title: LABELS.sensors,
                schema: EDITOR_SENSORS.map((key) => ({
                    name: key,
                    selector: { entity: { filter: { domain: key === 'presence' ? 'binary_sensor' : 'sensor' } } },
                })),
            },
        ],
        computeLabel: (schema) => LABELS[schema.name] ?? SENSOR_CONFIG[schema.name]?.label,
        computeHelper: (schema) => HELPERS[schema.name],
    };
}
