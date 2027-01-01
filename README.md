# VentoSync Card

[![HACS Validation](https://github.com/thomasengeroff-dotcom/ventosync-card/actions/workflows/validate.yml/badge.svg)](https://github.com/thomasengeroff-dotcom/ventosync-card/actions/workflows/validate.yml)
[![Release](https://img.shields.io/github/v/release/thomasengeroff-dotcom/ventosync-card?style=flat-square)](https://github.com/thomasengeroff-dotcom/ventosync-card/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)
[![HACS: Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg?style=flat-square)](https://hacs.xyz)

A custom Home Assistant Lovelace card for [VentoSync](https://github.com/thomasengeroff-dotcom/VentoSync) heat recovery ventilation (HRV) devices — circular fan control with real-time air quality monitoring.

### VentoSync card in mode Smart-Automatik (example values)

![VentoSync Card Screenshot](images/ventosync-card.png)

### VentoSync card in mode Wärmerückgewinnung

![VentoSync Card Screenshot](images/ventosync-card_mode-WRG.png)

## Features

- 🎛️ **Circular slider** with 10 haptic intensity steps
- 🏠 **Animated HRV icon** that adapts to the current operating mode
- 🔎 **Finds its values itself** — pick the fan, the card finds the other entities of the device
- 🧠 **Automatic status** — what the ventilation is doing and why (`Automatik-Status`)
- 🌙 **Night mode** — period and maximum level while `Nachtbetrieb` is on
- ⚠️ **Faults and hints** — fan or sensor fault, high humidity, open window, filter change
- 🖱️ **Visual editor** — set up without YAML
- 🌬️ **Real-time air quality** — CO₂, VOC / NOx index, temperature, humidity
- 📊 **Heat recovery efficiency** monitoring
- 👤 **Presence-aware** status indication
- 🎨 **Mode-specific themes** — Smart-Automatik, Wärmerückgewinnung, Durchlüften, Stoßlüftung
- 📱 **Touch-optimized** with snap-to-step and haptic feedback
- 🔧 **HACS compatible** for easy installation and updates

## Requirements

| Component | Version |
| :--- | :--- |
| Home Assistant | 2024.1+ |
| VentoSync Firmware | 1.11.1 (older versions work, values they do not have are left out) |
| HACS | 2.0+, or the Marketplace built into Home Assistant 2026.11+ |

The visual editor needs a current Home Assistant; older versions show the YAML editor.

## Installation

### Marketplace (Home Assistant 2026.11 and newer)

1. Open **Settings** → **Marketplace** → **Add from link**
2. Enter `thomasengeroff-dotcom/ventosync-card` and install the card
3. Reload the browser page

### HACS (older Home Assistant versions)

1. Open **HACS** → **Frontend**
2. Click the **⋮** menu → **Custom repositories**
3. Add `https://github.com/thomasengeroff-dotcom/ventosync-card` as **Dashboard**
4. Search for **VentoSync Card** and install it
5. **Restart Home Assistant**

### Manual

1. Download `ventosync-card.js` from the [latest release](https://github.com/thomasengeroff-dotcom/ventosync-card/releases)
2. Copy it to `/config/www/ventosync-card.js`
3. Go to **Settings** → **Dashboards** → **Resources**
4. Add `/local/ventosync-card.js` as **JavaScript Module**
5. **Restart Home Assistant**

## Configuration

### Minimal

```yaml
type: custom:ventosync-card
entity: fan.ventosync_hrv
```

Use the entity ID of your own device, e.g. `fan.ventosync_wohnzimmer_ventosync_hrv`. Everything else is found
automatically.

### Full

Only needed to show sensors of other devices, or to choose the values. An entry in `sensors` replaces the entity the
card found.

```yaml
type: custom:ventosync-card
entity: fan.ventosync_wohnzimmer_ventosync_hrv
name: Wohnzimmer
sensors:
  temperature: sensor.my_room_sensor_temperature
  humidity: sensor.my_room_sensor_humidity
show_sensors:
  - co2
  - temperature
  - humidity
  - supply_temp
  - wrg_efficiency
show_night: false
```

### Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `entity` | string | **required** | Fan entity ID |
| `name` | string | Entity name | Display name |
| `show_sensors` | list | `co2`, `temperature`, `humidity`, `wrg_efficiency`, `wrg_energy` | Values below the dial, in this order |
| `show_status` | boolean | `true` | `Automatik-Status` of the device |
| `show_alerts` | boolean | `true` | Faults and hints, only while they are active |
| `show_night` | boolean | `true` | Night mode, only while it is switched on |
| `show_direction` | boolean | `true` | Current air direction |
| `auto_discover` | boolean | `true` | Find the entities of the device automatically |
| `sensors` | object | `{}` | Own entity IDs per value |
| `icon_url` | string | built-in | Custom SVG icon URL |

### Values

| Key | VentoSync entity |
| :--- | :--- |
| `co2` | Effektiver CO2 Wert |
| `temperature` / `humidity` | SCD41 or SHT45 Temperatur / Luftfeuchtigkeit |
| `voc_index` / `nox_index` | SGP41 VOC / NOx Index |
| `pressure` | BMP390 Luftdruck |
| `presence` | Radar Anwesenheit |
| `supply_temp` | Temp. Zuluft (nach WRG) |
| `exhaust_temp` | Temp. Abluft (Innen) |
| `outdoor_temp` | Außentemperatur |
| `wrg_efficiency` / `wrg_energy` | WRG Effizienz / WRG Energie (Zyklus) |
| `rpm` | Lüfter Drehzahl |

Discovery uses the end of the entity IDs Home Assistant creates. Renamed entities have to be entered in `sensors`, where
`status`, `direction`, `night`, `window`, `fan_fault`, `filter_due` and the other keys of
[`src/discovery.js`](src/discovery.js) work as well. Keys of older versions (`iaq`, `heat_recovery`) still work.

## Supported Entities

This card is designed to work with VentoSync's ESPHome `fan` entity:

- **Fan speed:** 10 discrete steps via `speed_count: 10`
- **Preset modes:** Smart-Automatik, Wärmerückgewinnung, Durchlüften, Stoßlüftung

All sensor data is read from separate sensor entities — the card is not limited by the fan entity's attributes.

## Development

```bash
# Clone the repo
git clone https://github.com/thomasengeroff-dotcom/ventosync-card.git
cd ventosync-card

# Install dependencies
npm install

# Development build with hot reload
npm run watch

# Production build
npm run build

# Lint and tests
npm run lint
npm test
```

### Local testing

1. Run `npm run watch`
2. Symlink or copy `dist/ventosync-card.js` to your HA `/config/www/` folder
3. Add as resource in HA and refresh

## Related Projects

- **[VentoSync](https://github.com/thomasengeroff-dotcom/VentoSync)** — ESPHome firmware for the VentoSync HRV device

## License

[MIT](LICENSE) © Thomas Engeroff
