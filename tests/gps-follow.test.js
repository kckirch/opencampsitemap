// Run with: node tests/gps-follow.test.js (no installed packages required).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the real control with a small map/DOM stand-in; no GPS permission needed.
const L = {
  version: '1',
  Evented: {prototype: {fire() {}}},
  Control: {extend(definition) {
    function Control(options) { this.initialize(options); }
    Control.prototype = Object.assign({}, definition.includes, definition);
    return Control;
  }},
  Util: {
    extend: Object.assign,
    setOptions(control, options) { control.options = {...control.options, ...options}; }
  },
  Map: {addInitHook() {}},
  control: {},
  DomUtil: {
    create() { return {style: {}, classes: new Set()}; },
    addClass(element, name) { element.classes.add(name); },
    removeClass(element, name) { element.classes.delete(name); }
  },
  DomEvent: {on() { return this; }, stop() {}},
  CircleMarker: function () { this.setLatLng = value => { this.latlng = value; }; }
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../leaflet-plugins/leaflet-gps.js'), 'utf8'), {window: {L}});

class MapStub {
  constructor() {
    this.listeners = [];
    this.layers = new Set();
    this.zoom = 10;
    this.watchCount = 0;
  }
  on(type, callback, context) { this.listeners.push({type, callback, context}); return this; }
  off(type, callback, context) {
    this.listeners = this.listeners.filter(listener => listener.type !== type || listener.callback !== callback || listener.context !== context);
    return this;
  }
  fire(type, data = {}) {
    for (const listener of this.listeners.filter(listener => listener.type === type)) {
      listener.callback.call(listener.context, {type, ...data});
    }
    return this;
  }
  addLayer(layer) { this.layers.add(layer); }
  removeLayer(layer) { this.layers.delete(layer); }
  locate(options) { this.watching = options.watch; this.watchCount++; }
  stopLocate() { this.watching = false; }
  getZoom() { return this.zoom; }
  setView(latlng, zoom) { this.center = latlng; this.zoom = zoom; this.fire('movestart'); }
  panTo(latlng) { this.setView(latlng, this.zoom); }
}

function setup(options = {}) {
  const map = new MapStub();
  const control = new L.Control.Gps({autoCenter: true, ...options});
  control.onAdd(map);
  return {map, control};
}

const location = [10, 20];
const nextLocation = [11, 21];
const elsewhere = [30, 40];
const {map, control} = setup({maxZoom: 12});
control._switchGps();
map.fire('locationfound', {latlng: location});
assert.equal(map.center, location);
assert.equal(map.zoom, 12);
assert.ok(control._button.classes.has('active'));

// Mouse and one-finger touch panning both emit Leaflet's dragstart event.
map.fire('dragstart');
map.panTo(elsewhere);
map.fire('locationfound', {latlng: nextLocation});
assert.equal(map.center, elsewhere, 'location updates must not undo a manual pan');
assert.equal(control.getLocation(), nextLocation, 'the position must still update while paused');
assert.equal(control._gpsMarker.latlng, nextLocation);
assert.ok(map.watching);
assert.ok(map.layers.has(control._gpsMarker));
assert.ok(!control._button.classes.has('active'));

control._switchGps();
assert.equal(map.center, nextLocation, 'one click resumes following immediately');
assert.equal(map.watchCount, 1, 'resuming must reuse the existing location watch');
map.fire('locationfound', {latlng: location});
assert.equal(map.center, location, 'programmatic GPS panning must not pause following');
for (const originalEvent of [{keyCode: 13}, {keyCode: 39, ctrlKey: true}]) {
  map.fire('keydown', {originalEvent});
  assert.ok(control._button.classes.has('active'), 'non-panning keys must not pause following');
}
map.fire('keydown', {originalEvent: {keyCode: 39}});
map.panTo(elsewhere);
map.fire('locationfound', {latlng: nextLocation});
assert.equal(map.center, elsewhere, 'keyboard panning must also pause following');
control._switchGps();
control._switchGps();
assert.ok(!map.watching, 'clicking while following still switches GPS off');
assert.ok(!map.layers.has(control._gpsMarker));

// A slow first position must respect a pan that happened while acquiring it.
const pending = setup();
pending.control._switchGps();
pending.map.fire('dragstart');
pending.map.panTo(elsewhere);
pending.map.fire('locationfound', {latlng: location});
assert.equal(pending.map.center, elsewhere);
assert.ok(!pending.control._button.classes.has('loading'));
assert.ok(!pending.control._button.classes.has('active'));
pending.control._switchGps();
assert.equal(pending.map.center, location);
assert.equal(pending.map.watchCount, 1);

// Cancel/retry must not leave first-position callbacks that recenter later.
const cancelled = setup();
cancelled.control._switchGps();
cancelled.control._switchGps();
cancelled.map.panTo(elsewhere);
cancelled.map.fire('locationfound', {latlng: location});
assert.equal(cancelled.map.center, elsewhere);
cancelled.control._switchGps();
cancelled.map.fire('locationfound', {latlng: nextLocation});
assert.equal(cancelled.map.center, nextLocation);
cancelled.control.onRemove(cancelled.map);
assert.equal(cancelled.map.listeners.length, 0, 'removing the control must remove all its map listeners');

// Preserve the plugin's existing marker-only configuration.
const markerOnly = setup({autoCenter: false});
markerOnly.control._switchGps();
markerOnly.map.panTo(elsewhere);
markerOnly.map.fire('locationfound', {latlng: location});
markerOnly.map.fire('dragstart');
assert.equal(markerOnly.map.center, elsewhere);
markerOnly.control._switchGps();
assert.ok(!markerOnly.map.watching);

let errorMessage;
const failed = setup({callErr(message) { errorMessage = message; }});
failed.control._switchGps();
failed.map.fire('locationerror', {message: 'Location unavailable'});
assert.equal(errorMessage, 'Location unavailable');
assert.ok(!failed.map.watching);
assert.ok(failed.control._button.classes.has('disabled'));
failed.control._switchGps();
failed.map.fire('locationfound', {latlng: location});
assert.equal(failed.map.center, location, 'following must recover after a location error');
assert.ok(!failed.control._button.classes.has('disabled'));

console.log('GPS following regression checks passed.');
