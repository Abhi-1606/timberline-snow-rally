// @ts-check
import { rallyLog } from './rally-log.js';
export const rallyInput = (() => {
  const mapping = { gas: 7, brake: 6, handbrake: 0, upshift: 5, downshift: 4, camera: 3, recover: 2, pause: 9 };
  const labels = [
    'A / Cross',
    'B / Circle',
    'X / Square',
    'Y / Triangle',
    'LB / L1',
    'RB / R1',
    'LT / L2',
    'RT / R2',
    'View / Share',
    'Menu / Options',
    'L3',
    'R3',
    'D-pad up',
    'D-pad down',
    'D-pad left',
    'D-pad right'
  ];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const unit = (value, min = 0) => (Number.isFinite(value) ? clamp(value, min, 1) : 0);
  function validate(raw) {
    const result = { ...mapping };
    for (const key of Object.keys(mapping)) {
      if (Number.isInteger(raw?.[key]) && raw[key] >= 0 && raw[key] < labels.length) result[key] = raw[key];
    }
    return new Set(Object.values(result)).size === Object.keys(result).length ? result : { ...mapping };
  }
  function remap(bindings, action, index) {
    const other = Object.keys(bindings).find(key => key !== action && bindings[key] === index);
    return validate({ ...bindings, [action]: index, ...(other ? { [other]: bindings[action] } : {}) });
  }
  function axis(value, dead) {
    const raw = unit(value, -1);
    dead = clamp(dead, 0, 0.6);
    return Math.sign(raw) * Math.max(0, (Math.abs(raw) - dead) / (1 - dead));
  }
  function create() {
    /** @type {Gamepad | null} */
    let pad = null,
      /** @type {number[]} */
      last = [],
      armed = false,
      selection = -1;
    const clear = () => {
      armed = false;
      last = [];
    };
    const button = (buttons, i) => unit(buttons[i]?.value ?? Number(Boolean(buttons[i]?.pressed)));
    function poll(pads, config) {
      const available = Array.from(pads ?? []).filter(i => i?.connected && i.mapping === 'standard');
      const active = available.find(
        item => item.buttons.some(b => unit(b.value) > 0.065) || Math.abs(item.axes[0] ?? 0) > 0.3 || Math.abs(item.axes[2] ?? 0) > 0.4
      );
      const next = active ?? available.find(item => item.index === selection) ?? available[0] ?? null;
      const disconnected = selection !== -1 && !available.some(item => item.index === selection);
      if ((next?.index ?? -1) !== selection) {
        clear();
        selection = next?.index ?? -1;
      }
      pad = next;
      if (!pad) return { disconnected, connected: false };
      const buttons = next.buttons.map((_, i) => button(next.buttons, i));
      const steer = axis(pad.axes[0], config.dead);
      const look = { x: axis(pad.axes[2] ?? 0, Math.max(0.12, config.dead)), y: axis(pad.axes[3] ?? 0, Math.max(0.12, config.dead)) };
      const rising = i => (buttons[i] ?? 0) > 0.55 && (last[i] ?? 0) <= 0.55;
      const held = buttons.some(n => n > 0.035) || Math.abs(steer) > 0.03;
      if (!armed) {
        last = buttons;
        if (!held) armed = true;
        return { disconnected, connected: true, active: held };
      }
      const bindings = config.bindings;
      const actions = ['pause', 'recover', 'camera', 'upshift', 'downshift'].filter(key => rising(bindings[key]));
      const menu = {
        next: rising(13) || rising(15),
        prev: rising(12) || rising(14),
        confirm: rising(0),
        back: rising(1),
        pause: rising(bindings.pause)
      };
      last = buttons;
      const analog = key => {
        const amount = buttons[bindings[key]] ?? 0;
        return amount > 0.035 ? amount : 0;
      };
      return {
        disconnected,
        connected: true,
        active: held,
        steer: clamp(steer * config.sensitivity, -1, 1),
        look,
        gas: analog('gas'),
        brake: analog('brake'),
        handbrake: buttons[bindings.handbrake] > 0.4,
        actions,
        menu
      };
    }
    function vibrate(strength) {
      const actuator = pad?.vibrationActuator;
      if (!actuator?.playEffect) return;
      const magnitude = unit(strength);
      try {
        actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: 90 + magnitude * 130,
            weakMagnitude: magnitude * 0.65,
            strongMagnitude: magnitude
          })
          ?.catch(error => rallyLog?.quiet('vibration', error));
      } catch (error) {
        rallyLog?.quiet('vibration', error);
      }
    }
    return { poll, clear, vibrate };
  }
  return { mapping, labels, validate, remap, axis, create };
})();
