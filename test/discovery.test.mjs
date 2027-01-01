import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverEntities, getAlerts, getNightText, isVentoSyncFan } from '../src/discovery.js';

const FAN = 'fan.ventosync_wohnraum_ventosync_hrv';
const registry = (...ids) => Object.fromEntries([FAN, ...ids].map((id) => [id, { device_id: 'a' }]));

test('finds the entities behind both prefixes Home Assistant uses', () => {
    const entities = registry(
        'sensor.ventosync_wohnraum_wrg_effizienz_zyklus',
        'sensor.ventosync_wohnraum_wrg_effizienz',
        'sensor.dachgeschoss_ventosync_wohnraum_klima_koordination_status',
        'sensor.dachgeschoss_ventosync_wohnraum_automatik_status',
        'sensor.dachgeschoss_ventosync_wohnraum_aussentemperatur_quelle',
        'sensor.dachgeschoss_ventosync_wohnraum_aussentemperatur',
        'sensor.ventosync_wohnraum_sht45_temperatur',
    );
    entities['sensor.flur_bmp390_luftdruck'] = { device_id: 'b' };
    assert.deepEqual(discoverEntities({ entities }, FAN), {
        temperature: 'sensor.ventosync_wohnraum_sht45_temperatur',
        outdoor_temp: 'sensor.dachgeschoss_ventosync_wohnraum_aussentemperatur',
        wrg_efficiency: 'sensor.ventosync_wohnraum_wrg_effizienz',
        status: 'sensor.dachgeschoss_ventosync_wohnraum_automatik_status',
    });
});

test('returns nothing without a registry or device', () => {
    assert.deepEqual(discoverEntities({}, FAN), {});
    assert.deepEqual(discoverEntities({ entities: { [FAN]: {} } }, FAN), {});
});

test('lists only active faults and prefers the due filter over the early hint', () => {
    const ids = { fan_fault: 'f', fan_status: 's', window: 'w', filter_due: 'd', filter_soon: 'e', co2_fault: 'c' };
    const state = (v) => ({ state: v });
    const states = { f: state('on'), s: state('Steht still'), w: state('Ja'), d: state('on'), e: state('on'), c: state('unavailable') };
    assert.deepEqual(getAlerts({ states }, ids).map((a) => a.text), ['Lüfter: Steht still', 'Fenster offen', 'Filter wechseln']);
    assert.deepEqual(getAlerts({ states: { f: state('unknown'), w: state('Nein') } }, ids), []);
});

test('describes the night mode only while it is on', () => {
    const ids = { night: 'n', night_start: 'a', night_end: 'b', night_level: 'l' };
    const states = { n: { state: 'on' }, a: { state: '22:00:00' }, b: { state: '06:00:00' }, l: { state: '3.0' } };
    assert.equal(getNightText({ states }, ids), 'Nacht 22:00–06:00 · max. Stufe 3');
    assert.equal(getNightText({ states: { ...states, n: { state: 'off' } } }, ids), null);
});

test('recognises a renamed VentoSync fan by its modes', () => {
    const states = { 'fan.bad': { attributes: { preset_modes: ['Smart-Automatik'] } }, 'fan.decke': { attributes: {} } };
    assert.equal(isVentoSyncFan({ states }, 'fan.bad'), true);
    assert.equal(isVentoSyncFan({ states }, 'fan.decke'), false);
});
