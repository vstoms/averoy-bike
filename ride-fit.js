// A single-session FIT activity. Keep the encoder local so saving a ride works offline.
// FIT field numbers and scales: Garmin Profile, file_id, sport, event, record, lap, session, activity.
const ENUM = 0, BYTE = 2, U16 = 0x84, I32 = 0x85, U32 = 0x86, STRING = 7;
const CYCLING = 2, VIRTUAL_ACTIVITY = 58;
const epoch = Date.UTC(1989, 11, 31);
const timestamp = ms => Math.floor((ms - epoch) / 1000);
const semicircles = degrees => Math.round(degrees * 0x80000000 / 180);
const u16 = n => Math.min(65534, Math.max(0, Math.round(n)));
const sensor = n => n == null ? 255 : Math.min(254, Math.max(0, Math.round(n)));

function crc(bytes, length) {
  let value = 0;
  for (let i = 0; i < length; i++) {
    value ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xa001 : 0);
  }
  return value;
}

function writer() {
  const data = Array(14).fill(0); // reserve the file header
  let next = 0;
  // A definition assigns a local id to a fixed layout, reused for every sample.
  function define(message, fields) {
    const id = next++;
    data.push(0x40 | id, 0, 0, message & 255, message >> 8, fields.length);
    const sizes = fields.map(([number, type, length]) => {
      const size = length ?? (type === U16 ? 2 : type === U32 || type === I32 ? 4 : 1);
      data.push(number, size, type);
      return size;
    });
    return (...values) => {
      data.push(id);
      for (let i = 0; i < fields.length; i++) {
        const value = values[i];
        if (fields[i][1] === STRING) {
          const text = new Uint8Array(sizes[i]);
          new TextEncoder().encodeInto(value, text.subarray(0, -1));
          data.push(...text);
        } else {
          for (let b = 0; b < sizes[i]; b++) data.push((value >>> (8 * b)) & 255);
        }
      }
    };
  }
  function finish() {
    const bytes = new Uint8Array(data.length + 2), view = new DataView(bytes.buffer);
    bytes.set(data);
    bytes.set([14, 0x10, 0, 0]); // FIT protocol 1.0, 14-byte header
    view.setUint16(2, 2100, true);
    view.setUint32(4, data.length - 14, true);
    bytes.set([46, 70, 73, 84], 8); // .FIT
    view.setUint16(12, crc(bytes, 12), true);
    view.setUint16(data.length, crc(bytes, data.length), true);
    return bytes;
  }
  return { define, finish };
}

// FIT uses adjacent fields for average and maximum speed, HR, cadence and power.
function stats() {
  let readings = 0, beats = 0, cranks = 0, turns = 0, peakHR = 0, peakRPM = 0, peakSpeed = 0, peakPower = 0;
  return {
    add(speed, watts, hr, rpm) {
      peakSpeed = Math.max(peakSpeed, speed); peakPower = Math.max(peakPower, watts);
      if (hr) { beats += hr; readings++; peakHR = Math.max(peakHR, hr); }
      if (rpm != null) { turns += rpm; cranks++; peakRPM = Math.max(peakRPM, rpm); }
    },
    values(cm, ms, joules) {
      return [u16(cm * 10000 / ms), u16(peakSpeed * 1000),
        readings ? sensor(beats / readings) : 255, readings ? sensor(peakHR) : 255,
        cranks ? sensor(turns / cranks) : 255, cranks ? sensor(peakRPM) : 255,
        u16(joules * 1000 / ms), u16(peakPower)];
    }
  };
}

export function virtualRideFit({ track, time, dist, climb, work, place }, toLatLon, workout) {
  const { define, finish } = writer();
  const start = timestamp(track[0][0]);
  const fileId = define(0, [[0, ENUM], [1, U16], [2, U16], [4, U32], [8, STRING, 24]]);
  fileId(4, 255, 0, start, 'Golden Hour Ride'); // activity, development manufacturer
  const sport = define(12, [[0, ENUM], [1, ENUM], [3, STRING, 64]]);
  sport(CYCLING, VIRTUAL_ACTIVITY, workout ? `${workout.name}, ${place}` : place);
  const event = define(21, [[253, U32], [0, ENUM], [1, ENUM]]);
  const record = define(20, [[253, U32], [0, I32], [1, I32], [2, U16], [5, U32], [6, U16], [7, U16], [3, BYTE], [4, BYTE]]);
  // Laps and the session share the same time, distance and calorie fields.
  const summary = [[254, U16], [253, U32], [0, ENUM], [1, ENUM], [2, U32], [7, U32], [8, U32], [9, U32], [11, U16]];
  const metrics = first => [U16, U16, BYTE, BYTE, BYTE, BYTE, U16, U16].map((type, i) => [first + i, type]);
  const lap = define(19, [...summary, [25, ENUM], [39, ENUM], [23, ENUM], [24, ENUM], ...metrics(13)]);
  const session = define(18, [...summary, [5, ENUM], [6, ENUM], [25, U16], [26, U16], [22, U16], [23, U16], [48, U32], ...metrics(14)]);
  const activity = define(34, [[253, U32], [0, U32], [1, U16], [2, ENUM], [3, ENUM], [4, ENUM], [5, U32]]);

  const timer = Math.round(time * 1000), distance = Math.round(dist * 100);
  const last = track.at(-1);
  const elapsed = Math.max(timer, last[0] - track[0][0] + Math.round((time - last[10]) * 1000));
  const end = timestamp(track[0][0] + elapsed), totals = stats();
  let lapIndex = 0, lapStart = start, lapTimer = 0, lapElapsed = 0, lapDistance = 0, lapWork = 0, descent = 0, intervalStats = stats();
  event(start, 0, 0); // timer start
  for (let i = 0; i < track.length; i++) {
    const [ms, x, altitude, z, metres, speed, watts, hr, rpm, step, seconds] = track[i];
    const stamp = timestamp(ms), next = track[i + 1];
    const [lat, lon] = toLatLon(x, z);
    record(stamp, semicircles(lat), semicircles(lon), u16((altitude + 500) * 5), Math.round(metres * 100),
      u16(speed * 1000), u16(watts), sensor(hr || null), sensor(rpm));
    totals.add(speed, watts, hr, rpm); intervalStats.add(speed, watts, hr, rpm);
    const dt = (next?.[10] ?? time) - seconds;
    lapWork += watts * dt;
    if (next) {
      descent += Math.max(0, altitude - next[2]);
      // Wall time advances while the ride is stopped; the ride timer doesn't.
      if (next[0] - ms - dt * 1000 >= 2000) {
        event(timestamp(ms + dt * 1000), 0, 4);
        event(timestamp(next[0]), 0, 0);
      }
      if (next[9] === step) continue;
    }

    // Close each workout interval at the following interval's first sample.
    const until = next ? timestamp(next[0]) : end;
    const active = next ? Math.round(next[10] * 1000) : timer;
    const wall = next ? next[0] - track[0][0] : elapsed;
    const travelled = next ? Math.round(next[4] * 100) : distance;
    const interval = workout?.steps[step];
    const rest = interval && !interval.free && Math.max(interval.a, interval.b) < .62;
    if (!next) event(end, 0, 4); // timer stop_all
    const duration = active - lapTimer, length = travelled - lapDistance;
    lap(lapIndex++, until, 9, 1, lapStart, Math.max(wall - lapElapsed, duration),
      duration, length, u16(lapWork / 1000), CYCLING, VIRTUAL_ACTIVITY, rest ? 1 : 0, next ? 0 : 7,
      ...intervalStats.values(length, duration, lapWork));
    lapStart = until; lapTimer = active; lapElapsed = wall; lapDistance = travelled; lapWork = 0; intervalStats = stats();
  }
  session(0, end, 8, 1, start, elapsed, timer, distance, u16(work / 1000),
    CYCLING, VIRTUAL_ACTIVITY, 0, lapIndex, u16(climb), u16(descent), Math.round(work), ...totals.values(distance, timer, work));
  activity(end, timer, 1, 0, 26, 1, end - new Date(last[0]).getTimezoneOffset() * 60);
  return finish();
}
