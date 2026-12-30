import { rallyCareer } from './rally-career.js';
import { rallyCompetition } from './rally-competition.js';
import { rallyDamage } from './rally-damage.js';
import { rallyGarage } from './rally-garage.js';
import { rallyTracks } from './rally-tracks.js';
export const rallyCareerUI = (() => {
  const career = rallyCareer,
    garage = rallyGarage,
    tracks = rallyTracks;
  const competition = rallyCompetition,
    damage = rallyDamage;
  const escape = value =>
    String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const balance = n => n.toLocaleString() + ' TC';
  const button = (id, label, style = '', disabled = false) =>
    `<button type="button" data-go="career-${id}" class="${style}" ${disabled ? 'disabled' : ''}>${escape(label)}</button>`;
  const row = (label, value) => `<div class="row"><span>${escape(label)}</span><strong>${escape(value)}</strong></div>`;
  const condition = health =>
    `<strong class="condition" data-condition="${health < 40 ? 'critical' : health < 75 ? 'warning' : 'good'}">${Math.round(health)}%</strong>`;
  const tabs = {
    events: 'Events',
    profile: 'Driver',
    vehicles: 'Vehicles',
    workshop: 'Parts',
    tuning: 'Tuning',
    sponsors: 'Sponsors',
    achievements: 'Achievements',
    service: 'Service',
    ledger: 'Transactions'
  };
  const names = ['Arctic White', 'Midnight Black', 'Glacier Blue', 'Racing Red', 'Forest Green', 'Electric Lime'];
  const progress = (value, max) => `<progress max="${max}" value="${Math.min(value, max)}"></progress>`;
  const time = ms => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}`;

  function events(s) {
    const health = s.service.cars[s.selected].health;
    const cards = career.events.map((event, index) => {
      const championship = index === 5,
        round = championship ? Math.min(s.rounds.length, 4) : 0;
      const available = career.open(s, index),
        score = s.scores[index];
      const track = tracks.courses[event.tracks[round]],
        weather = tracks.weather[event.weather[round]].name;
      const completeSeries = championship && s.rounds.length === 5;
      const action = completeSeries
        ? button('series-reset', 'Start new championship')
        : button(
            'race-' + index,
            championship ? 'Race round ' + (round + 1) : score.completed ? 'Replay event' : 'Start event',
            'primary',
            !available || health <= 0
          );
      const requirement =
        event.place === 1 ? 'Win the overall championship' : event.opponents === 2 ? 'Finish the race' : 'Finish in the top ' + event.place;
      const points =
        championship && s.rounds.length
          ? '<h4>Championship standings</h4>' +
            career
              .standings(s)
              .map((driver, p) =>
                row(p + 1 + ' · ' + (driver.id === 0 ? s.profile.name : competition.drivers[driver.id - 1].name), driver.points + ' pts')
              )
              .join('')
          : '';
      const tracksInSeries = championship
        ? '<ol class="career-rounds">' +
          event.tracks
            .map(
              (trackIndex, i) =>
                '<li>' +
                escape(tracks.courses[trackIndex].name) +
                ' · ' +
                escape(tracks.weather[event.weather[i]].name) +
                (i < s.rounds.length ? ' · Complete' : '') +
                '</li>'
            )
            .join('') +
          '</ol>'
        : '';
      return `<article class="career-card"><small>${career.tiers[event.tier]} · ${score.completed ? 'Completed' : available ? 'Open' : 'Locked'}</small>
        <h3>${event.name}</h3><p>${track.name} · ${weather} · ${event.laps} lap${event.laps === 1 ? '' : 's'}</p>
        <p>${event.opponents} rivals · ${competition.levels[event.difficulty].name} AI</p>
        <p>${requirement}. Secondary objective: ${career.objectives[event.bonus]}.</p>
        <p>${balance(event.tc)} · ${event.xp} XP for ${championship ? 'the title' : 'the main objective'}${
          score.best ? ' · ' + (score.physics === 13 ? 'Best lap ' : 'Legacy lap ') + time(score.best) : ''
        }</p>
        ${available ? '' : '<p>Requires ' + escape(career.events[index - 1].name) + '.</p>'}
        ${tracksInSeries}${points}${action}</article>`;
    });
    const recent = career.achievements
      .filter((_, i) => s.claims.includes('achievement:' + i))
      .slice(-3)
      .map(([title]) => title);
    const next = career.sponsors
      .filter((_, i) => !s.claims.includes('sponsor:' + i))
      .slice(0, 2)
      .map(sponsor => sponsor.text);
    return `<div class="career-highlights">
      <div><small>Career progress</small><strong>${s.stats.completed} / 6 events</strong>${progress(s.stats.completed, 6)}</div>
      <div><small>Vehicle condition</small>${condition(health)}${health <= 0 ? button('service', 'Repair before racing') : ''}</div>
      <div><small>Upcoming sponsor objectives</small><strong>${escape(next.join(' · ') || 'All contracts fulfilled')}</strong></div>
      ${recent.length ? '<div><small>Recent achievements</small><strong>' + escape(recent.join(' · ')) + '</strong></div>' : ''}</div>
      <div class="career-grid">${cards.join('')}</div>`;
  }
  function profile(s) {
    return (
      `<form id="career-profile">
      <label>Driver name <input name="name" maxlength="28" value="${escape(s.profile.name)}"></label>
      <label>Racing number <input name="number" type="number" min="0" max="99" value="${s.profile.number}"></label>
      <label>Team name <input name="team" maxlength="28" value="${escape(s.profile.team)}"></label>
    </form>` +
      button('profile', 'Save profile', 'primary') +
      row('Rally reputation', s.rep) +
      row('Career earnings', balance(s.earnings)) +
      row('Valid race finishes', s.stats.races) +
      row('Wins', s.stats.wins) +
      row('Podiums', s.stats.podiums) +
      row('Clean finishes', s.stats.clean) +
      row('Verified personal best improvements', s.stats.bests) +
      row('Championship titles', s.stats.champions) +
      row(
        'Owned vehicles',
        s.owned
          .map((yes, i) => (yes ? garage.cars[i].name : null))
          .filter(Boolean)
          .join(', ')
      ) +
      row('Achievements', s.claims.filter(k => k.startsWith('achievement:')).length + ' / ' + career.achievements.length) +
      button('tab:reset', 'Reset Career')
    );
  }
  function vehicles(s) {
    const fleet = career.cars
      .map((entry, i) => {
        const car = garage.cars[i],
          available = career.tier(s) >= entry.tier;
        return `<article class="career-card"><h3>${car.name}${i === 0 ? ' #04' : ''}</h3><p>${car.description}</p>
      <p>${s.owned[i] ? 'Owned' : balance(entry.price) + ' · ' + career.tiers[entry.tier]}</p>
      ${button(
        'car:' + i,
        i === s.selected ? 'Selected' : s.owned[i] ? 'Select car' : 'Buy car',
        i === s.selected ? 'selected' : '',
        i === s.selected || (!s.owned[i] && (!available || s.tc < entry.price))
      )}</article>`;
      })
      .join('');
    const paint = garage.paint
      .map((color, i) => {
        const owned = s.cosmetics[s.selected].includes(color) || garage.cars[s.selected].paint === color;
        return `<div><i class="career-swatch" style="--paint:${color}"></i>${button(
          'paint:' + i,
          names[i] + (s.builds[s.selected].paint === color ? ' · Current' : owned ? ' · Owned' : ' · 200 TC'),
          '',
          s.builds[s.selected].paint === color || (!owned && s.tc < 200)
        )}</div>`;
      })
      .join('');
    return '<div class="career-grid">' + fleet + '</div><h3>Livery paint</h3><div class="career-paints">' + paint + '</div>';
  }
  function workshop(s, key) {
    const part = career.parts[key],
      i = s.selected,
      current = s.installed[i],
      owned = s.parts[i].includes(key);
    const active = current.includes(key);
    const related = key === 'tires' || key === 'deep' ? current.find(p => p === 'tires' || p === 'deep') : active ? key : null;
    const next = current.filter(p => p !== key && p !== related);
    if (!active) next.push(key);
    const before = career.spec(s, i, current),
      after = career.spec(s, i, next);
    const comparisonA = garage.stats(i, before.tire, null, before),
      comparisonB = garage.stats(i, after.tire, null, after);
    const weight = after.weight - before.weight;
    return `<nav class="career-parts" aria-label="Performance parts">${Object.entries(career.parts)
      .map(([id, p]) =>
        button('compare:' + id, id === 'tires' ? 'Ice tires' : id === 'deep' ? 'Snow tires' : p.label, id === key ? 'selected' : '')
      )
      .join('')}</nav>
      <h3>${part.label}</h3><p>${escape(part.note)}</p>
      ${row('Compatible vehicle', garage.cars[i].name)}
      ${row('Current component', related ? career.parts[related].name : part.stock)}
      ${row('Proposed replacement', active ? part.stock : part.name)}
      ${row('Credit cost', owned ? 'Owned · free to fit' : balance(part.cost))}
      ${row('Weight change', (weight > 0 ? '+' : '') + weight + ' kg')}
      <table class="career-comparison"><thead><tr><th>Controlled test</th><th>Current</th><th>Proposed</th></tr></thead>
      <tbody>${comparisonA.map(([label, value], i) => `<tr><th scope="row">${label}</th><td>${value}</td><td>${comparisonB[i][1]}</td></tr>`).join('')}</tbody></table>
      ${button('install', active ? 'Remove part' : owned ? 'Install owned part' : 'Buy and install', 'primary', !owned && s.tc < part.cost)}`;
  }
  function tuning(s) {
    return (
      '<nav aria-label="Tuning presets">' +
      Object.keys(career.presets)
        .map(name => button('preset:' + name, name))
        .join('') +
      button('preset:default', 'Restore defaults') +
      '</nav><form id="career-tuning">' +
      Object.entries(career.tuning)
        .map(
          ([key, [label, min, max, , hint]]) =>
            `<label>${label}<input name="${key}" type="number" min="${min}" max="${max}" value="${s.tunes[s.selected][key]}">
        <small>${hint} Range ${min}–${max}.</small></label>`
        )
        .join('') +
      '</form>' +
      button('tune', 'Save tuning', 'primary')
    );
  }
  function milestones(s, isSponsor) {
    const items = isSponsor
      ? career.sponsors
      : career.achievements.map(([name, text, key, goal]) => ({ name, text, key, goal, tc: 250, xp: 60 }));
    return (
      '<div class="career-grid">' +
      items
        .map(({ name, text, key, goal, tc, xp }, i) => {
          const earned = s.claims.includes((isSponsor ? 'sponsor:' : 'achievement:') + i);
          return `<article class="career-card"><h3>${name}</h3><p>${text}</p>${progress(s.stats[key], goal)}
        <p>${earned ? 'Reward earned' : Math.min(s.stats[key], goal) + ' / ' + goal} · ${balance(tc)} · ${xp} XP</p></article>`;
        })
        .join('') +
      '</div>'
    );
  }
  function service(s) {
    const car = s.service.cars[s.selected];
    const order = { mechanical: 'Mechanical', tires: 'Tires', body: 'Body and glass' };
    const full = career.repairQuote(s, 'all'),
      discount = career.serviceDiscount(s);
    const repairButton = (group, label) => {
      const quote = career.repairQuote(s, group);
      return button(
        'repair:' + group,
        quote.cost ? `${label} · ${balance(quote.cost)} · ${quote.minutes} min` : label + ' · No work needed',
        group === 'all' ? 'primary' : '',
        !quote.cost || s.tc < quote.cost
      );
    };
    return `<div class="career-service"><div class="service-scroll"><div class="row"><span>${garage.cars[s.selected].name} structure</span>${condition(car.health)}</div>
      ${row('Available balance', balance(s.tc))}
      ${row('Complete service', full.cost ? balance(full.base) + ' − ' + balance(full.discount) + ' = ' + balance(full.cost) : 'No repairs needed')}
      <details class="service-pricing"><summary>Pricing and workshop estimates</summary>
        <p>This career tier receives ${discount}% off every repair. Each visit includes one 25 TC inspection. Workshop times are estimates and repairs apply immediately.</p>
      </details>
      ${Object.entries(career.repairGroups)
        .map(
          ([group, keys]) => `<section><h3>${order[group]}</h3>
        ${keys
          .map(
            key => `<div class="career-repair-row"><span>${damage.labels[key]}</span>${condition((1 - car.condition[key]) * 100)}
          ${car.condition[key] > 0 ? repairButton(key, 'Repair') : ''}</div>`
          )
          .join('')}${repairButton(group, 'Service ' + order[group].toLowerCase())}</section>`
        )
        .join('')}
      </div><footer class="career-sticky">${repairButton('all', 'Complete service')}${button('tab:events', 'Back to events')}
        <button type="button" data-go="home">Main Menu</button></footer></div>`;
  }
  function ledger(s) {
    return s.history.length
      ? s.history
          .map(entry =>
            row(
              entry.label,
              [entry.tc ? (entry.tc > 0 ? '+' : '−') + balance(Math.abs(entry.tc)) : '', entry.xp ? '+' + entry.xp + ' XP' : '']
                .filter(Boolean)
                .join(' · ')
            )
          )
          .join('')
      : '<p>No transactions yet. Your starting balance is 1,500 TC.</p>';
  }
  function page(s, tab, part, notice) {
    const pages = {
      events: () => events(s),
      profile: () => profile(s),
      vehicles: () => vehicles(s),
      workshop: () => workshop(s, part),
      tuning: () => tuning(s),
      sponsors: () => milestones(s, true),
      achievements: () => milestones(s, false),
      service: () => service(s),
      ledger: () => ledger(s),
      reset: () =>
        '<p>Erase this career, including vehicles, wins, credits and tuning?</p>' +
        button('tab:profile', 'Keep career', 'primary') +
        button('reset-confirm', 'Erase career')
    };
    return `<div class="career-header"><div><strong>${escape(s.profile.name)} · #${String(s.profile.number).padStart(2, '0')}</strong>
      <small>${escape(s.profile.team)} · ${garage.cars[s.selected].name}</small></div>
      <div><strong>${career.tiers[career.tier(s)]} · Level ${career.level(s)}</strong>
      <small>${s.xp.toLocaleString()} XP · ${s.xp % 240} / 240 to next level</small>${progress(s.xp % 240, 240)}</div>
      <div><strong>${balance(s.tc)}</strong><small>Timber Credits</small></div></div>
      <nav aria-label="Career sections">${Object.entries(tabs)
        .map(([id, label]) => button('tab:' + id, label, tab === id ? 'selected' : ''))
        .join('')}
        ${tab === 'service' ? '' : '<button type="button" data-go="home">Main Menu</button>'}</nav>
      ${notice ? '<p role="status" class="career-notice">' + escape(notice) + '</p>' : ''}
      <section aria-label="${tabs[tab] ?? 'Reset career'}">${(pages[tab] ?? pages.events)()}</section>`;
  }
  return { page };
})();
