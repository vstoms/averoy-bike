import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Decoder, Stream } from '@garmin/fitsdk';
import { virtualRideFit } from '../ride-fit.js';

const start = Date.UTC(2026, 6, 3, 10, 20);
const position = (x, z) => [63 - z / 110574, 7.55 + x / (111320 * Math.cos(63 * Math.PI / 180))];
function decode(ride, workout) {
  const bytes = virtualRideFit(ride, position, workout);
  const decoder = new Decoder(Stream.fromByteArray(bytes));
  assert.ok(decoder.checkIntegrity());
  const { messages, errors } = decoder.read();
  assert.deepEqual(errors, []);
  assert.equal(messages.fileIdMesgs[0].type, 'activity');
  assert.equal(messages.activityMesgs[0].numSessions, 1);
  for (const msg of [...messages.sessionMesgs, ...messages.lapMesgs, ...messages.sportMesgs]) {
    assert.equal(msg.sport, 'cycling');
    assert.equal(msg.subSport, 'virtualActivity');
  }
  return messages;
}

test('Garmin decodes the virtual ride, GPS, measurements, pauses and workout laps', () => {
  const track = [
    [start, 3994, 3, -5658, 0, 6, 250, 130, 85, 0, 0],
    [start + 1000, 3998, 4, -5654, 6, 6, 250, 140, 95, 0, 1],
    [start + 12000, 4002, 5, -5650, 12, 6, 100, null, 0, 1, 2],
    [start + 13000, 4006, 4, -5646, 18, 6, 100, null, null, 1, 3]
  ];
  const ride = { track, time: 3.5, dist: 21, climb: 2, work: 650, place: 'Averøya rundt' };
  const result = decode(ride, { name: 'Intervals', steps: [{ a: 1, b: 1 }, { a: .5, b: .5 }] });
  const { sessionMesgs: [s], recordMesgs: points, lapMesgs: laps } = result;
  assert.equal(result.sportMesgs[0].name, 'Intervals, Averøya rundt');
  assert.equal(s.startTime.getTime(), start);
  assert.equal(s.totalTimerTime, 3.5);
  assert.equal(s.totalElapsedTime, 13.5);
  assert.equal(s.totalAscent, 2);
  assert.equal(s.totalDescent, 1);
  assert.equal(s.avgSpeed, 6);
  assert.equal(s.avgHeartRate, 135);
  assert.equal(s.maxPower, 250);
  assert.equal(s.numLaps, 2);
  assert.deepEqual(laps.map(l => [l.intensity, l.totalTimerTime, l.totalDistance]), [['active', 2, 12], ['rest', 1.5, 9]]);
  assert.deepEqual(result.eventMesgs.map(e => e.eventType), ['start', 'stopAll', 'start', 'stopAll']);
  assert.equal(points.length, track.length);
  for (const [i, p] of points.entries()) {
    const [ms, x, y, z, d, v, w, hr, rpm] = track[i], [lat, lon] = position(x, z);
    assert.ok(Math.abs(p.positionLat * 180 / 2 ** 31 - lat) < 1e-6);
    assert.ok(Math.abs(p.positionLong * 180 / 2 ** 31 - lon) < 1e-6);
    assert.deepEqual([p.timestamp.getTime(), p.altitude, p.distance, p.speed, p.power, p.heartRate, p.cadence],
      [ms, y, d, v, w, hr ?? undefined, rpm ?? undefined]);
  }
});

test('a free ride with no sensors has one virtual lap and no fabricated sensor readings', () => {
  const track = [0, 1].map(i => [start + i * 1000, i, 10, i, i * 5, 5, 180, null, null, -1, i]);
  const result = decode({ track, time: 1, dist: 5, climb: 0, work: 180, place: 'Averøya rundt' });
  assert.equal(result.lapMesgs.length, 1);
  assert.equal(result.sessionMesgs[0].avgHeartRate, undefined);
  assert.equal(result.sessionMesgs[0].avgCadence, undefined);
  assert.equal(result.lapMesgs[0].avgPower, 180);
});
