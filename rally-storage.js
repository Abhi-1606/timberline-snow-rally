// @ts-check
import { rallyLog } from './rally-log.js';
export const rallyStorage = (() => {
  const prefix = 'timberline.';
  const formats = {
    career: [1, 2],
    competition: [1],
    modePreferences: [1],
    garage: [1],
    service: [1],
    championship: [1],
    ghosts: [1],
    driverProfile: [1],
    academy: [1],
    daily: [1]
  };
  const keys = [...Object.keys(formats), 'options', 'keys', 'records', 'championshipHistory', 'camera', 'pad'];
  const shape = (value, key) => {
    if (key === 'camera') return ['chase', 'close', 'hood', 'cockpit', 'passenger'].includes(value);
    if (key === 'records' || key === 'championshipHistory') return Array.isArray(value);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    if (key === 'career')
      return (
        formats.career.includes(value.version) &&
        [value.tc, value.xp].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1e8) &&
        Array.isArray(value.owned) &&
        Array.isArray(value.claims) &&
        Array.isArray(value.rounds)
      );
    return !formats[key] || formats[key].includes(value.version);
  };
  function create(storage) {
    let careerStatus = '',
      storageStatus = storage ? '' : 'Browser storage is unavailable. Progress cannot be saved in this session.';
    const raw = name => {
      try {
        return storage.getItem(prefix + name);
      } catch (error) {
        rallyLog?.quiet('storage read', error);
        return null;
      }
    };
    function decode(name, value) {
      if (value === null) return null;
      if (name === 'camera') return value;
      try {
        return JSON.parse(value);
      } catch (error) {
        rallyLog?.quiet('saved ' + name, error);
        return null;
      }
    }
    function read(name, fallback) {
      const value = raw(name),
        data = decode(name, value);
      if (shape(data, name)) return data;
      if (name === 'career' && value !== null) {
        if (Number.isInteger(data?.version) && data.version > 2) {
          careerStatus = 'This career was created by a newer release.';
          return fallback;
        }
        const previous = decode(name, raw('career.previous'));
        careerStatus = shape(previous, 'career')
          ? 'A valid local career backup was recovered.'
          : 'The local career could not be read. Import a valid backup to restore it.';
        if (shape(previous, 'career')) return previous;
      }
      return fallback;
    }
    function writable() {
      return Boolean(storage) && (!careerStatus || careerStatus.startsWith('A valid'));
    }
    function save(name, data) {
      if (name === 'career' && !writable()) return false;
      try {
        const previous = raw(name);
        const next = name === 'camera' ? data : JSON.stringify(data);
        if (previous === next) return true;
        if (name === 'career' && previous !== null) {
          if (shape(decode(name, previous), name)) storage.setItem(prefix + 'career.previous', previous);
          else storage.setItem(prefix + 'career.unreadable', previous);
        }
        storage.setItem(prefix + name, next);
        storageStatus = '';
        return true;
      } catch (error) {
        rallyLog?.quiet('storage write', error);
        storageStatus = 'Browser storage could not save the latest changes. Existing saved progress was preserved.';
        return false;
      }
    }
    function backup() {
      const data = {};
      for (const key of keys) {
        const value = read(key, null);
        if (value !== null) data[key] = value;
      }
      const unreadable = raw('career.unreadable') || (!writable() ? raw('career') : null);
      return { format: 'timberline-snow-rally', version: 1, data, ...(unreadable ? { unreadableCareer: unreadable } : {}) };
    }
    function restore(file, filters = {}) {
      if (
        file?.format !== 'timberline-snow-rally' ||
        file.version !== 1 ||
        !file.data ||
        typeof file.data !== 'object' ||
        Array.isArray(file.data)
      )
        throw new Error('Choose a Timberline save backup.');
      const values = Object.entries(file.data);
      if (!values.length || values.some(([key, data]) => !keys.includes(key) || !shape(data, key)))
        throw new Error('The backup contains unsupported or damaged save data.');
      const changes = values.map(([key, data]) => {
        const filtered = filters[key] ? filters[key](data) : data;
        if (!shape(filtered, key)) throw new Error('Invalid ' + key + ' data.');
        return { key, previous: raw(key), next: key === 'camera' ? filtered : JSON.stringify(filtered) };
      });
      const oldCareer = raw('career');
      if (oldCareer !== null && changes.some(change => change.key === 'career')) {
        changes.push({ key: 'career.beforeImport', previous: raw('career.beforeImport'), next: oldCareer });
      }
      const written = [];
      try {
        for (const change of changes) {
          storage.setItem(prefix + change.key, change.next);
          written.push(change);
        }
      } catch (error) {
        rallyLog?.quiet('backup import', error);
        for (const { key, previous } of written.reverse()) {
          try {
            if (previous === null) storage.removeItem(prefix + key);
            else storage.setItem(prefix + key, previous);
          } catch (undo) {
            rallyLog?.quiet('backup undo', undo);
          }
        }
        throw new Error('There is insufficient storage for this backup.', { cause: error });
      }
    }
    return { read, save, backup, restore, writable, status: () => careerStatus || storageStatus };
  }
  return { create };
})();
