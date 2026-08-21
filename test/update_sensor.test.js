'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

/**
 * Host-side model of SensorStreamHandler.updateSensor in
 * ohos/src/main/ets/components/plugin/StreamHandlerPlus.ets.
 *
 * Dart can call setAccelerationSamplingPeriod (etc.) before EventChannel
 * onListen, so updateSensor must not sensor.off/on until _hasListeners is true.
 */
class FakeSensor {
  constructor() {
    this.ops = [];
  }

  off(sensorId, callback) {
    this.ops.push({ op: 'off', sensorId, callback });
  }

  on(sensorId, callback, options) {
    this.ops.push({ op: 'on', sensorId, callback, options });
  }
}

class SensorStreamHandlerModel {
  constructor(sensor) {
    this.sensor = sensor;
    this.sensorId = 1;
    this.callback = () => {};
    this.events = undefined;
    this._samplingPeriod = 200000;
    this._hasListeners = false;
  }

  get samplingPeriod() {
    return this._samplingPeriod;
  }

  set samplingPeriod(value) {
    this._samplingPeriod = value;
    this.didUpdateSamplingPeriod();
  }

  get samplingPeriodInNanos() {
    return this._samplingPeriod * 1000;
  }

  setupSensor(sensorId, callback) {
    this.sensor.on(sensorId, callback, { interval: this.samplingPeriodInNanos });
    this._hasListeners = true;
  }

  removeSensor(sensorId, callback) {
    if (!this._hasListeners) {
      return;
    }
    this.sensor.off(sensorId, callback);
    this.events = undefined;
    this._hasListeners = false;
  }

  updateSensor(sensorId, callback) {
    if (!this._hasListeners) {
      return;
    }
    this.sensor.off(sensorId, callback);
    this.sensor.on(sensorId, callback, { interval: this.samplingPeriodInNanos });
  }

  didUpdateSamplingPeriod() {
    this.updateSensor(this.sensorId, this.callback);
  }

  onListen(events) {
    this.events = events;
    this.setupSensor(this.sensorId, this.callback);
  }

  onCancel() {
    this.removeSensor(this.sensorId, this.callback);
  }
}

describe('updateSensor', () => {
  let sensor;
  let handler;

  beforeEach(() => {
    sensor = new FakeSensor();
    handler = new SensorStreamHandlerModel(sensor);
  });

  it('does not off/on when _hasListeners is false (samplingPeriod set before listen)', () => {
    assert.equal(handler._hasListeners, false);

    handler.samplingPeriod = 50000;

    assert.equal(handler.samplingPeriod, 50000);
    assert.equal(handler.samplingPeriodInNanos, 50000000);
    assert.equal(handler._hasListeners, false);
    assert.deepEqual(sensor.ops, []);
  });

  it('offs then ons with the new interval when _hasListeners is true', () => {
    handler.onListen({});
    assert.equal(handler._hasListeners, true);
    assert.deepEqual(sensor.ops, [
      { op: 'on', sensorId: 1, callback: handler.callback, options: { interval: 200000000 } },
    ]);

    sensor.ops = [];
    handler.samplingPeriod = 50000;

    assert.equal(handler._hasListeners, true);
    assert.deepEqual(sensor.ops, [
      { op: 'off', sensorId: 1, callback: handler.callback },
      { op: 'on', sensorId: 1, callback: handler.callback, options: { interval: 50000000 } },
    ]);
  });

  it('applies the stored interval on later listen after a pre-listen samplingPeriod update', () => {
    handler.samplingPeriod = 50000;
    assert.deepEqual(sensor.ops, []);

    handler.onListen({});

    assert.equal(handler._hasListeners, true);
    assert.deepEqual(sensor.ops, [
      { op: 'on', sensorId: 1, callback: handler.callback, options: { interval: 50000000 } },
    ]);
  });

  it('does not leak a subscription: cancel after pre-listen samplingPeriod update is a no-op', () => {
    handler.samplingPeriod = 50000;
    handler.onCancel();

    assert.equal(handler._hasListeners, false);
    assert.deepEqual(sensor.ops, []);
  });
});
