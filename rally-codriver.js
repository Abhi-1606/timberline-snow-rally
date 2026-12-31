// @ts-check
import { rallyLog } from './rally-log.js';
export const rallyCodriver = (() => {
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const names = ['one', 'two', 'three', 'four', 'five', 'six'];
  const cache = new WeakMap();
  function survey(course) {
    if (cache.has(course)) return cache.get(course);
    const ratio = course.ratio;
    const notes = course.turns.map(turn => {
      const side = turn.side.toLowerCase(),
        magnitude = turn.mag;
      const number = magnitude > 1.3 ? 1 : magnitude > 0.96 ? 2 : magnitude > 0.67 ? 3 : magnitude > 0.47 ? 4 : magnitude > 0.32 ? 5 : 6;
      const hairpin = turn.severity === 'HAIRPIN';
      const after = Math.abs(course.bend(turn.d + ratio * 18));
      const before = Math.abs(course.bend(turn.d - ratio * 12));
      const detail =
        !hairpin && after > before * 1.45 && after > 0.29 ? 'tightens' : !hairpin && after > 0.28 && before > 0.28 ? 'long, don’t cut' : '';
      const title = hairpin ? 'Hairpin ' + side : side + ' ' + names[number - 1];
      return {
        d: turn.d,
        type: 'turn',
        title,
        detail,
        side,
        number,
        hairpin,
        mark: hairpin ? (side === 'left' ? '↶' : '↷') : side === 'left' ? '←' : '→'
      };
    });
    const hazards = { ice: ['Caution, ice', 'ICE'], wood: ['Narrow bridge ahead', 'BRIDGE'] };
    for (let m = 1; m < course.meters; m += 2) {
      const d = m * ratio,
        mat = course.surface(d, 0);
      if (hazards[mat] && course.surface(d - 2 * ratio, 0) !== mat) {
        const [title, mark] = hazards[mat];
        notes.push({ d, type: mat, title, mark });
      }
      if (course.width(d) < 3.41 && course.width(d - 2 * ratio) >= 3.41 && !course.bridgeAt(d + 8 * ratio))
        notes.push({ d, type: 'narrow', title: 'Caution, narrow road', mark: 'NARROW' });
      if (m % 8 !== 1) continue;
      const y = course.height(d),
        before = y - course.height(d - 22 * ratio),
        after = course.height(d + 22 * ratio) - y;
      if (Math.abs(before - after) < 1.05 || Math.sign(before) === Math.sign(after)) continue;
      const crest = before > after;
      if (!notes.some(n => n.type === 'grade' && d - n.d < 26 * ratio))
        notes.push({ d, type: 'grade', title: crest ? 'Crest' : 'Dip', mark: crest ? '∧' : '∨' });
    }
    notes.sort((a, b) => a.d - b.d);
    cache.set(course, notes);
    return notes;
  }
  function upcoming(course, distance, finish = Infinity) {
    const entries = survey(course),
      lap = Math.floor(distance / course.length);
    const result = [];
    for (let i = Math.max(0, lap); i <= lap + 1 && result.length < 2; i++)
      for (const note of entries) {
        const absolute = i * course.length + note.d;
        if (absolute >= distance - 2 * course.ratio && absolute < finish)
          result.push({ ...note, absolute, gap: Math.round((absolute - distance) / course.ratio) });
        if (result.length >= 2) break;
      }
    if (finish >= distance && finish - distance < 240 * course.ratio)
      result.push({
        absolute: finish,
        gap: Math.round((finish - distance) / course.ratio),
        type: 'finish',
        title: 'Finish ahead',
        mark: 'FIN'
      });
    return result.sort((a, b) => a.absolute - b.absolute).slice(0, 2);
  }
  function lead(note, speed, grip, grade, fog, timing) {
    const v = Math.max(0, speed) / 3.6;
    const exit = note.type === 'turn' ? (note.hairpin ? 10 : 12 + note.number * 3) : note.type === 'finish' ? v : 14;
    const brake = Math.max(2.6, 4.5 + 3 * grip + grade * 8);
    return clamp((13 + v * 2.3 + Math.max(0, v * v - exit * exit) / (2 * brake) + fog * 350) * [1.26, 1, 0.76][timing], 20, 245);
  }
  const call = (note, next, detailed) => {
    if (!detailed) return note.title;
    const extra = note.detail ? ', ' + note.detail : '';
    if (!next) return note.title + extra;
    const gap = next.gap - note.gap;
    return (
      note.title +
      extra +
      (gap <= 37
        ? ', into ' + next.title.toLowerCase()
        : note.type === 'turn' && gap >= 55 && gap <= 170
          ? ', ' + Math.round(gap / 10) * 10
          : '')
    );
  };
  function speech() {
    const synth = window.speechSynthesis;
    const voices = () => {
      try {
        return Array.from(synth?.getVoices() ?? []).filter(voice => /^en\b/i.test(voice.lang));
      } catch (error) {
        rallyLog?.quiet('voices', error);
        return [];
      }
    };
    /** @type {SpeechSynthesisUtterance | null} */
    let current = null;
    let busy = false,
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      watchdog;
    return {
      voices,
      busy: () => busy,
      stop() {
        if (!current) return;
        current = null;
        busy = false;
        clearTimeout(watchdog);
        try {
          synth.cancel();
        } catch (error) {
          rallyLog?.quiet('speech', error);
        }
      },
      say(text, volume, id) {
        if (!synth || !window.SpeechSynthesisUtterance || busy) return false;
        const word = new SpeechSynthesisUtterance(text);
        word.lang = 'en';
        word.voice = voices()[id - 1] ?? null;
        word.volume = volume;
        word.rate = 1.04;
        current = word;
        busy = true;
        const done = () => {
          if (current === word) {
            current = null;
            busy = false;
            clearTimeout(watchdog);
          }
        };
        word.onend = word.onerror = done;
        watchdog = setTimeout(
          () => {
            if (current !== word) return;
            done();
            try {
              synth.cancel();
            } catch (error) {
              rallyLog?.quiet('speech', error);
            }
          },
          Math.max(6000, text.length * 115)
        );
        try {
          synth.speak(word);
          return true;
        } catch (error) {
          rallyLog?.quiet('speech', error);
          done();
          return false;
        }
      }
    };
  }
  return { survey, upcoming, lead, call, speech };
})();
