// Fixed-step recording, read-only playback and an IndexedDB library.
import { rallyDamage } from './rally-damage.js';
import { rallyGarage } from './rally-garage.js';

export const rallyReplay = (() => {
  const rate = 80,
    maxFrames = 27000,
    frameBlock = 256;
  const weatherKeys = ['snow', 'wind', 'fog', 'grip', 'cover'];
  const continuous = [
    'distance',
    'x',
    'yaw',
    'speed',
    'steer',
    'engineRev',
    'throttle',
    'brake',
    'handbrake',
    'slip',
    'heave',
    'pitch',
    'roll',
    'loadLift',
    'loadPitch',
    'rollTilt',
    'health',
    'frost',
    'wiperAngle',
    'longitudinal',
    'lateral',
    'impactVisual'
  ];
  const discrete = [
    'gear',
    'lap',
    'nextGate',
    'rank',
    'recoveryStamp',
    'impactUntil',
    'airborne',
    'crashed',
    'retired',
    'finished',
    'eliminatedAt'
  ];
  const damageKeys = Object.keys(rallyDamage.clean());
  const carStride = continuous.length + discrete.length + damageKeys.length + 16;
  const header = 7 + weatherKeys.length;
  const fields = ['truck', 'worker', 'worker2', 'driverActor', 'deckCar', 'wreck', 'initial'];
  const recoveryNumbers = [
    'distance',
    'clock',
    'ramp',
    'carLift',
    'righting',
    'tension',
    'walked',
    'walked2',
    'driverWalked',
    'hookClock',
    'w1Step',
    'w2Step',
    'initialDistance'
  ];
  const recoveryFlags = [
    'reversing',
    'carryingCable',
    'cable',
    'showCarriedCable',
    'driverWaving',
    'hasHook',
    'loadedOnTruck',
    'condensed'
  ];
  const phases = [
    'survey',
    'dispatch',
    'approach',
    'park',
    'exit',
    'walk',
    'attach',
    'return',
    'board',
    'righting',
    'winch',
    'secure',
    'depart',
    'blocked',
    'complete'
  ];
  const stampOffset = continuous.length + discrete.indexOf('recoveryStamp');
  const retiredOffset = continuous.length + discrete.indexOf('retired');
  const boolKeys = new Set(['airborne', 'crashed', 'retired', 'finished']);
  const maxBytes = 48 * 1024 * 1024;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const mix = (a, b, t) => a + (b - a) * t;
  function angle(a, b, t, period) {
    return a + (((((b - a + period / 2) % period) + period) % period) - period / 2) * t;
  }
  const escape = text =>
    String(text ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const id = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

  function recorder(meta) {
    const stride = header + carStride * meta.cars.length;
    const blocks = [],
      events = [],
      roads = [],
      jobs = [],
      names = [];
    const metrics = { meters: 0, drift: 0, offroad: 0, collisions: 0, recoveries: 0, speedSum: 0, seconds: 0, top: 0 };
    const deposits = [];
    const spin = meta.cars.map(() => new Float64Array(4));
    let count = 0,
      previous = -Infinity,
      roadAt = -Infinity,
      nextSample = rate,
      overflow = false;
    const jobStride = 3 + fields.length * 3 + recoveryNumbers.length + recoveryFlags.length;
    function mark(t, type, label, driver = 0) {
      if (events.length < 3200) events.push({ t, type, label, driver });
    }
    function integrate(cars, dt, distance, surface) {
      if (dt <= 0) return;
      const car = cars[0],
        speed = Math.abs(car.speed);
      if (!car.finished && !car.retired) {
        metrics.speedSum += speed * dt;
        metrics.seconds += dt;
        metrics.top = Math.max(metrics.top, speed);
        metrics.meters += distance;
        if (surface === 'offroad') metrics.offroad += distance;
        if (speed > 24 && Math.abs(car.slip) > 0.14) metrics.drift += distance;
      }
      for (let i = 0; i < cars.length; i++)
        for (let j = 0; j < 4; j++) {
          const vehicle = cars[i],
            radius = 0.35 * (vehicle.spec?.size?.[1] ?? 1);
          spin[i][j] = (spin[i][j] + (((vehicle.speed / 3.6) * dt) / radius) * (1 + (vehicle.wheels?.[j]?.slip ?? 0))) % (Math.PI * 2);
        }
    }
    function sample(frame, forced = false) {
      if (overflow || frame.t <= previous || (!forced && frame.t + 1e-7 < nextSample)) return;
      if (count >= maxFrames - 1 && !forced) {
        overflow = true;
        return;
      }
      if (count >= maxFrames) return;
      if (!forced) nextSample = frame.t + rate - 0.001;
      previous = frame.t;
      if (count % frameBlock === 0) blocks.push(new Float32Array(frameBlock * stride));
      const array = blocks.at(-1);
      const offset = (count % frameBlock) * stride;
      let k = offset;
      const name = frame.weather.name;
      if (!names.includes(name)) names.push(name);
      array[k++] = frame.t;
      array[k++] = frame.day;
      array[k++] = frame.penalty;
      array[k++] = frame.checkpoint;
      array[k++] = frame.road.cover;
      array[k++] = names.indexOf(name);
      array[k++] = Number(Boolean(frame.highBeam));
      for (const key of weatherKeys) array[k++] = frame.weather[key];
      for (const [index, car] of frame.cars.entries()) {
        deposits.push(Math.round((car.snowCoat ?? 0) * 255), Math.round((car.dirtCoat ?? 0) * 255));
        for (const key of continuous) array[k++] = key === 'x' ? (car.x ?? car.lane ?? 0) : (car[key] ?? 0);
        for (const key of discrete) array[k++] = car[key] ?? (key === 'eliminatedAt' ? -1 : 0);
        for (const key of damageKeys) array[k++] = car.damage?.[key] ?? 0;
        for (let wheel = 0; wheel < 4; wheel++) {
          array[k++] = spin[index][wheel];
          array[k++] = car.wheels?.[wheel]?.compression ?? 0;
          array[k++] = car.wheels?.[wheel]?.slip ?? 0;
          array[k++] = car.wheels?.[wheel]?.contact ?? 1;
        }
      }
      if (frame.t - roadAt >= 4000) {
        roadAt = frame.t;
        roads.push({ t: frame.t, pixels: frame.road.pixels.slice() });
      }
      const job = frame.recovery;
      if (job) {
        const buffer = new Float32Array(jobStride);
        buffer[0] = count;
        buffer[1] = job.target.id;
        buffer[2] = phases.indexOf(job.phase);
        let j = 3;
        for (const key of fields) {
          const p = job[key];
          buffer[j++] = p?.x ?? NaN;
          buffer[j++] = p?.z ?? NaN;
          buffer[j++] = p?.yaw ?? 0;
        }
        for (const key of recoveryNumbers) buffer[j++] = job[key] ?? 0;
        for (const key of recoveryFlags) buffer[j++] = Number(Boolean(job[key]));
        jobs.push({ buffer, end: job.plan?.end ?? 1, long: job.size?.long ?? 2, overturned: Boolean(job.world?.overturned) });
      }
      count++;
    }
    function end(summary) {
      if (count < 2) return null;
      const data = new Float32Array(count * stride);
      for (const [i, block] of blocks.entries()) {
        const offset = i * frameBlock * stride;
        data.set(block.subarray(0, Math.min(block.length, data.length - offset)), offset);
      }
      const coating = Uint8Array.from(deposits);
      const size =
        data.byteLength +
        coating.byteLength +
        roads.reduce((sum, row) => sum + row.pixels.byteLength, 0) +
        jobs.length * jobStride * 4 +
        events.length * 140;
      return {
        version: 1,
        id: id(),
        meta: {
          ...meta,
          ...summary,
          metrics: { ...metrics, average: metrics.speedSum / Math.max(0.001, metrics.seconds) },
          duration: previous,
          size,
          truncated: overflow
        },
        stride,
        count,
        data,
        coating,
        events: events.filter(event => event.t <= previous + 0.01),
        roads,
        jobs,
        names
      };
    }
    return { sample, integrate, mark, end, metrics, due: (t, force) => t > previous && (force || t + 1e-7 >= nextSample) };
  }

  function player(record) {
    const { data, stride, count } = record;
    const cars = record.meta.cars.map((meta, i) => {
      const spec = meta.spec ?? rallyGarage.cars[meta.vehicle.index];
      return {
        id: i,
        vehicle: meta.vehicle,
        livery: i,
        spec,
        tire: rallyGarage.tires[meta.tire],
        damage: {},
        wheels: Array.from({ length: 4 }, () => ({})),
        wheelSpin: new Float32Array(4)
      };
    });
    const jobs = new Map(record.jobs.map(entry => [entry.buffer[0], entry]));
    const shape = { weather: {}, road: { width: 256, lanes: 16, revision: -1, pixels: new Uint8Array(4096) }, cars };
    function cursor(time) {
      let left = 0,
        right = count - 1;
      while (right - left > 1) {
        const mid = (left + right) >> 1;
        if (data[mid * stride] <= time) left = mid;
        else right = mid;
      }
      return data[right * stride] <= time ? right : left;
    }
    function jobAt(i, j, t) {
      const a = jobs.get(i);
      if (!a) return null;
      const b = jobs.get(j);
      const blend = b && a.buffer[1] === b.buffer[1];
      const y = blend ? b.buffer : a.buffer,
        x = a.buffer;
      const result = {
        target: cars[x[1]],
        phase: phases[x[2]],
        size: { long: a.long },
        plan: { end: a.end },
        world: { overturned: a.overturned }
      };
      let k = 3;
      for (const key of fields) {
        if (Number.isFinite(x[k])) {
          result[key] = Number.isFinite(y[k])
            ? { x: mix(x[k], y[k], t), z: mix(x[k + 1], y[k + 1], t), yaw: angle(x[k + 2], y[k + 2], t, Math.PI * 2) }
            : { x: x[k], z: x[k + 1], yaw: x[k + 2] };
        }
        k += 3;
      }
      for (const key of recoveryNumbers) {
        result[key] = mix(x[k], y[k], t);
        k++;
      }
      for (const key of recoveryFlags) result[key] = Boolean(x[k++]);
      return result;
    }
    function seek(ms) {
      const time = clamp(ms, 0, record.meta.duration),
        i = cursor(time),
        j = Math.min(count - 1, i + 1);
      let a = i * stride,
        b = j * stride;
      const t = clamp((time - data[a]) / Math.max(0.001, data[b] - data[a]), 0, 1);
      shape.time = time;
      shape.day = data[a + 1];
      shape.penalty = data[a + 2];
      shape.checkpoint = data[a + 3];
      shape.road.cover = mix(data[a + 4], data[b + 4], t);
      shape.weather.name = record.names[data[a + 5]];
      shape.highBeam = Boolean(data[a + 6]);
      for (const [k, key] of weatherKeys.entries()) shape.weather[key] = mix(data[a + 7 + k], data[b + 7 + k], t);
      let road = record.roads.length - 1;
      while (road > 0 && record.roads[road].t > time) road--;
      if (road >= 0 && road !== shape.road.revision) {
        shape.road.revision = road;
        shape.road.pixels = record.roads[road].pixels;
      }
      a += header;
      b += header;
      for (const [index, car] of cars.entries()) {
        const offset = (i * cars.length + index) * 2,
          next = (j * cars.length + index) * 2;
        car.snowCoat = mix(record.coating?.[offset] ?? 0, record.coating?.[next] ?? 0, t) / 255;
        car.dirtCoat = mix(record.coating?.[offset + 1] ?? 0, record.coating?.[next + 1] ?? 0, t) / 255;
        const alpha = data[a + stampOffset] === data[b + stampOffset] && data[a + retiredOffset] === data[b + retiredOffset] ? t : 0;
        for (const key of continuous) {
          car[key] = key === 'yaw' ? angle(data[a], data[b], alpha, 360) : mix(data[a], data[b], alpha);
          a++;
          b++;
        }
        car.lane = car.x;
        for (const key of discrete) {
          car[key] = boolKeys.has(key) ? Boolean(data[a]) : key === 'eliminatedAt' && data[a] < 0 ? null : data[a];
          a++;
          b++;
        }
        for (const key of damageKeys) {
          car.damage[key] = data[a];
          a++;
          b++;
        }
        for (let k = 0; k < 4; k++) {
          car.wheelSpin[k] = angle(data[a], data[b], alpha, Math.PI * 2);
          a++;
          b++;
          const w = car.wheels[k];
          w.compression = mix(data[a], data[b], alpha);
          a++;
          b++;
          w.slip = mix(data[a], data[b], alpha);
          a++;
          b++;
          w.contact = mix(data[a], data[b], alpha);
          a++;
          b++;
        }
      }
      shape.recovery = jobAt(i, j, t);
      return shape;
    }
    return {
      seek,
      step(ms, dir) {
        const k = cursor(ms),
          same = Math.abs(data[k * stride] - ms) < 0.04;
        return data[clamp(k + (dir > 0 ? 1 : same ? -1 : 0), 0, count - 1) * stride];
      }
    };
  }

  let opening;
  function db() {
    opening ??= new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(Error('Replay storage is unavailable.'));
        return;
      }
      const op = indexedDB.open('timberline-replays', 1);
      op.onupgradeneeded = () => {
        op.result.createObjectStore('payloads');
        op.result.createObjectStore('summaries');
      };
      let blocked = false;
      op.onblocked = () => {
        blocked = true;
        reject(Error('Close other Timberline tabs and retry replay storage.'));
      };
      op.onsuccess = () => {
        const connection = op.result;
        if (blocked) {
          connection.close();
          return;
        }
        connection.onversionchange = () => {
          connection.close();
          opening = null;
        };
        resolve(connection);
      };
      op.onerror = () => reject(op.error);
    }).catch(error => {
      opening = null;
      throw error;
    });
    return opening;
  }
  async function transaction(stores, mode, work) {
    const conn = await db();
    return new Promise((resolve, reject) => {
      const tx = conn.transaction(stores, mode);
      const op = work(tx);
      tx.oncomplete = () => resolve(op?.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? Error('Replay storage request failed.'));
    });
  }
  const list = () => transaction(['summaries'], 'readonly', tx => tx.objectStore('summaries').getAll());
  const get = key => transaction(['payloads'], 'readonly', tx => tx.objectStore('payloads').get(key));
  async function put(record, pinned, title) {
    const key = pinned ? record.id : 'latest';
    const conn = await db();
    return new Promise((resolve, reject) => {
      const tx = conn.transaction(['payloads', 'summaries'], 'readwrite');
      const summaries = tx.objectStore('summaries');
      const request = summaries.getAll();
      let reason;
      request.onsuccess = () => {
        const all = request.result,
          existing = all.find(row => row.key === key);
        const retained = all.filter(row => row.key !== key);
        if (pinned && retained.filter(row => row.key !== 'latest').length >= 12)
          reason = Error('The library holds 12 saved replays. Delete one before saving.');
        else if (retained.reduce((n, row) => n + row.size, 0) + record.meta.size > maxBytes)
          reason = Error('The replay library is full. Delete a saved replay to free space.');
        if (reason) {
          tx.abort();
          return;
        }
        tx.objectStore('payloads').put(record, key);
        summaries.put(
          {
            ...record.meta,
            key,
            id: record.id,
            version: record.version,
            title: String((pinned && existing?.title) || title || '').slice(0, 72)
          },
          key
        );
      };
      tx.oncomplete = () => resolve(key);
      tx.onabort = () => reject(reason ?? tx.error ?? Error('Replay storage request failed.'));
    });
  }
  async function rename(key, title) {
    const conn = await db();
    return new Promise((resolve, reject) => {
      const tx = conn.transaction(['summaries'], 'readwrite'),
        table = tx.objectStore('summaries');
      const request = table.get(key);
      request.onsuccess = () => {
        const row = request.result;
        if (row) table.put({ ...row, title: String(title).trim().slice(0, 72) }, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error('Replay rename failed.'));
    });
  }
  const remove = key =>
    transaction(['payloads', 'summaries'], 'readwrite', tx => {
      tx.objectStore('payloads').delete(key);
      return tx.objectStore('summaries').delete(key);
    });
  const valid = r =>
    r?.version === 1 &&
    Number.isInteger(r.count) &&
    r.count >= 2 &&
    r.count <= maxFrames &&
    Array.isArray(r.meta?.cars) &&
    r.meta.cars.length > 0 &&
    r.meta.cars.length <= 6 &&
    Number.isFinite(r.meta.duration) &&
    r.meta.duration > 0 &&
    r.stride === header + r.meta.cars.length * carStride &&
    r.data?.length === r.count * r.stride &&
    [r.events, r.roads, r.jobs, r.names].every(Array.isArray);
  return {
    recorder,
    player,
    db,
    list,
    get,
    put,
    rename,
    remove,
    valid,
    escape,
    rate,
    series(record) {
      const samples = [];
      const stride = record.stride,
        first = header;
      const indices = ['speed', 'throttle', 'brake'].map(key => continuous.indexOf(key));
      const step = Math.max(1, Math.ceil(record.count / 960));
      for (let i = 0; i < record.count; i += step) {
        const base = i * stride;
        samples.push([
          record.data[base],
          ...indices.map(n => record.data[base + first + n]),
          record.data[base + first + continuous.length]
        ]);
      }
      return samples;
    }
  };
})();
