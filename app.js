/* Tableau de bord de l'électricité au Maroc.
   Deux sources distinctes :
   - data/morocco_electricity.json : extrait OWID (production, mix, demande, intensité carbone)
   - data/onee.json : chiffres publiés par l'ONEE (demande nationale, pointe, puissance installée)
   Aucune fusion des deux séries n'est faite dans ce fichier. */

const NS = 'http://www.w3.org/2000/svg';
const COLORS = {
  coal: '#3f4a56', gas: '#d08a1e', oil: '#a8492f', hydro: '#2f6fb0',
  wind: '#2b9e8f', solar: '#d9a908', bioenergy: '#5f8f3a', other: '#7a6bb5',
  nuclear: '#b0487a'
};
const OWID = '#0f6fb5';
const ONEE = '#7a3ea1';

const state = { year: 2025, data: null, onee: null, years: [], mixYears: [], timer: null };

const nf = {};
function f(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (!nf[digits]) {
    nf[digits] = new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: digits, maximumFractionDigits: digits
    });
  }
  return nf[digits].format(value);
}
function signed(value, digits = 2, unit = '') {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const s = f(Math.abs(value), digits);
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±';
  return `${sign}${s}${unit}`;
}
function el(name, attrs = {}, text) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (text !== undefined) node.textContent = text;
  return node;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function scale(d0, d1, r0, r1) { return v => r0 + (v - d0) / (d1 - d0) * (r1 - r0); }
function mixTotal(rec) {
  if (!rec || !rec.mix_twh) return 0;
  return Object.values(rec.mix_twh).reduce((a, b) => a + b, 0);
}

async function boot() {
  const [data, onee] = await Promise.all([
    fetch('data/morocco_electricity.json').then(r => r.json()),
    fetch('data/onee.json').then(r => r.json())
  ]);
  state.data = data;
  state.onee = onee;
  state.years = data.years;
  state.mixYears = data.years.filter(y => y.mix_available);
  state.year = state.mixYears[state.mixYears.length - 1].year;

  const slider = document.getElementById('year');
  slider.min = state.mixYears[0].year;
  slider.max = state.mixYears[state.mixYears.length - 1].year;
  slider.value = state.year;
  slider.addEventListener('input', () => setYear(Number(slider.value)));

  document.getElementById('play').addEventListener('click', togglePlay);
  document.querySelectorAll('button.chip').forEach(btn => {
    btn.addEventListener('click', () => setYear(Number(btn.dataset.year)));
  });

  renderMeta();
  renderOnee();
  renderChecks();
  renderTable();
  renderAll();
}

function setYear(year) {
  const first = state.mixYears[0].year;
  const last = state.mixYears[state.mixYears.length - 1].year;
  state.year = Math.min(last, Math.max(first, year));
  const slider = document.getElementById('year');
  if (Number(slider.value) !== state.year) slider.value = state.year;
  slider.setAttribute('aria-valuetext', String(state.year));
  renderAll();
}

function togglePlay() {
  const btn = document.getElementById('play');
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
    btn.textContent = 'Lecture';
    btn.setAttribute('aria-pressed', 'false');
    return;
  }
  const first = state.mixYears[0].year;
  const last = state.mixYears[state.mixYears.length - 1].year;
  if (state.year >= last) setYear(first);
  btn.textContent = 'Pause';
  btn.setAttribute('aria-pressed', 'true');
  state.timer = setInterval(() => {
    if (state.year >= last) { togglePlay(); return; }
    setYear(state.year + 1);
  }, 750);
}

function renderAll() {
  document.getElementById('yearOut').textContent = state.year;
  document.getElementById('mixYear').textContent = state.year;
  document.getElementById('diagYear').textContent = state.year;
  document.querySelectorAll('button.chip').forEach(btn => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.year) === state.year));
  });
  renderKpis();
  renderMix();
  renderDiagram();
  renderTrajectory();
  renderRenewables();
  renderCapacity();
  renderCompare();
  renderChecks();
  highlightTable();
}

function rec(year) { return state.years.find(y => y.year === year); }

/* ---------- en-tête et méthodologie ---------- */
function renderMeta() {
  const meta = state.data.meta;
  const date = meta.dataset_last_modified
    ? new Date(meta.dataset_last_modified).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : '—';
  document.getElementById('dsDate').textContent = date;
  document.getElementById('pinDate').textContent = date;
  document.getElementById('pinEtag').textContent = meta.dataset_etag || 'non enregistré';
  const dl = meta.downloaded_at
    ? new Date(meta.downloaded_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : '—';
  document.getElementById('pinDl').textContent = dl;
}

/* ---------- indicateurs ---------- */
function renderKpis() {
  const cur = rec(state.year);
  const prev = rec(state.year - 1);
  const kpis = [
    {
      k: 'Production', v: f(cur.production_twh), u: 'TWh',
      d: prev ? signed(cur.production_twh - prev.production_twh, 2, ' TWh') : 'première année de la série',
      up: prev && cur.production_twh >= prev.production_twh
    },
    {
      k: 'Demande (OWID)', v: f(cur.demand_twh), u: 'TWh',
      d: prev && prev.demand_twh ? signed(cur.demand_twh - prev.demand_twh, 2, ' TWh') : '—',
      up: prev && prev.demand_twh && cur.demand_twh >= prev.demand_twh
    },
    {
      k: 'Part renouvelable', v: f(cur.renewables_share_pct, 1), u: '% de la production',
      d: prev && prev.renewables_share_pct ? signed(cur.renewables_share_pct - prev.renewables_share_pct, 1, ' pt') : '—',
      up: prev && cur.renewables_share_pct >= prev.renewables_share_pct
    },
    {
      k: 'Intensité carbone', v: f(cur.carbon_intensity_gco2eq_per_kwh, 0), u: 'gCO₂eq/kWh',
      d: prev && prev.carbon_intensity_gco2eq_per_kwh
        ? signed(cur.carbon_intensity_gco2eq_per_kwh - prev.carbon_intensity_gco2eq_per_kwh, 0, ' g') : '—',
      up: prev && cur.carbon_intensity_gco2eq_per_kwh <= prev.carbon_intensity_gco2eq_per_kwh
    },
    {
      k: 'Par habitant', v: f(cur.demand_per_capita_kwh, 0), u: 'kWh/hab',
      d: prev && prev.demand_per_capita_kwh
        ? signed(cur.demand_per_capita_kwh - prev.demand_per_capita_kwh, 0, ' kWh') : '—',
      up: prev && cur.demand_per_capita_kwh >= prev.demand_per_capita_kwh
    },
    {
      k: 'Solde des échanges', v: f(cur.net_imports_twh), u: 'TWh',
      d: cur.net_imports_twh >= 0 ? 'importateur net' : 'exportateur net',
      up: null
    }
  ];
  const host = document.getElementById('kpis');
  clear(host);
  for (const item of kpis) {
    const card = document.createElement('div');
    card.className = 'kpi';
    const delta = item.up === null ? '' : ` ${item.up ? 'up' : 'down'}`;
    card.innerHTML = `<div class="k">${item.k}</div>
      <div class="v num">${item.v}</div>
      <div class="u">${item.u}</div>
      <div class="d${delta}">${item.d}</div>`;
    host.appendChild(card);
  }
}

/* ---------- mix de production ---------- */
function renderMix() {
  const cur = rec(state.year);
  const prev = rec(state.year - 1);
  const order = state.data.meta.fuel_order;
  const labels = state.data.meta.fuel_labels;
  const total = mixTotal(cur) || cur.production_twh;

  const svg = document.getElementById('mixbar');
  clear(svg);
  let x = 0;
  const W = 600;
  for (const key of order) {
    const v = cur.mix_twh[key] || 0;
    if (v <= 0) continue;
    const w = v / total * W;
    const rect = el('rect', { x, y: 0, width: w, height: 40, fill: COLORS[key] });
    const share = v / total * 100;
    rect.appendChild(el('title', {}, `${labels[key]} : ${f(v)} TWh, ${f(share, 1)} % de la production`));
    svg.appendChild(rect);
    if (share >= 7) {
      svg.appendChild(el('text', {
        x: x + w / 2, y: 25, 'text-anchor': 'middle', 'font-size': 12, fill: '#fff', 'font-weight': 600
      }, `${f(share, 0)} %`));
    }
    x += w;
  }

  const list = document.getElementById('mixlist');
  clear(list);
  const head = document.createElement('div');
  head.className = 'mixhead';
  head.innerHTML = '<span></span><span>Filière</span><span>TWh</span><span>% prod.</span><span>Δ vs n-1</span>';
  list.appendChild(head);
  for (const key of order) {
    const v = cur.mix_twh[key] || 0;
    const pv = prev && prev.mix_twh ? (prev.mix_twh[key] || 0) : null;
    const row = document.createElement('div');
    row.className = 'mixrow' + (v === 0 ? ' zero' : '');
    row.innerHTML = `<span class="sw" style="background:${COLORS[key]}"></span>
      <span class="nm">${labels[key]}</span>
      <span class="tv">${f(v)}</span>
      <span class="pc">${f(v / total * 100, 1)}</span>
      <span class="dl">${pv === null ? '—' : signed(v - pv, 2)}</span>`;
    list.appendChild(row);
  }
  const totalRow = document.createElement('div');
  totalRow.className = 'mixrow';
  totalRow.style.borderTop = '1px solid var(--line)';
  totalRow.style.marginTop = '4px';
  totalRow.style.paddingTop = '6px';
  totalRow.innerHTML = `<span></span><span class="nm"><b>Production totale</b></span>
    <span class="tv"><b>${f(total)}</b></span><span class="pc"><b>100,0</b></span><span class="dl"></span>`;
  list.appendChild(totalRow);
}

/* ---------- bilan : schéma unifilaire ---------- */
function renderDiagram() {
  const cur = rec(state.year);
  const labels = state.data.meta.fuel_labels;
  const order = state.data.meta.fuel_order;
  const svg = document.getElementById('diagram');
  clear(svg);
  const W = 560, H = 330;
  // sur un écran étroit, le schéma est mis à l'échelle : on agrandit le texte
  // pour qu'il reste lisible une fois réduit à la largeur du téléphone
  const fs = window.innerWidth < 640 ? 1.35 : 1;
  const busX = 210, busTop = 34, busBot = 244;
  const y0 = 44, y1 = 236;
  const fuels = order.filter(k => (cur.mix_twh[k] || 0) > 0);
  const maxV = Math.max(...order.map(k => cur.mix_twh[k] || 0));
  const n = fuels.length;

  fuels.forEach((key, i) => {
    const v = cur.mix_twh[key] || 0;
    const y = n === 1 ? (y0 + y1) / 2 : y0 + i * (y1 - y0) / (n - 1);
    const w = 1.6 + (v / maxV) * 13;
    svg.appendChild(el('line', {
      x1: 168, y1: y, x2: busX, y2: y, stroke: COLORS[key], 'stroke-width': w, 'stroke-linecap': 'round'
    }));
    svg.appendChild(el('text', { x: 160, y: y - 3, 'text-anchor': 'end', 'font-size': 11.5 * fs, fill: '#14202b' }, labels[key]));
    svg.appendChild(el('text', { x: 160, y: y + 10, 'text-anchor': 'end', 'font-size': 11 * fs, fill: '#5b6b7a' }, `${f(v)} TWh`));
  });

  svg.appendChild(el('line', { x1: busX, y1: busTop, x2: busX, y2: busBot, stroke: '#14202b', 'stroke-width': 5, 'stroke-linecap': 'round' }));
  svg.appendChild(el('text', { x: busX - 8, y: 22, 'text-anchor': 'end', 'font-size': 11 * fs, fill: '#5b6b7a' }, 'Jeu de barres'));
  svg.appendChild(el('text', { x: busX + 8, y: 22, 'text-anchor': 'start', 'font-size': 12 * fs, fill: '#14202b', 'font-weight': 700 }, `${f(cur.production_twh)} TWh`));

  // flèche vers la demande
  const dy = 140;
  svg.appendChild(el('line', { x1: busX, y1: dy, x2: 330, y2: dy, stroke: '#14202b', 'stroke-width': 2.5 }));
  svg.appendChild(el('path', { d: `M330,${dy} l-11,-5 l0,10 z`, fill: '#14202b' }));

  const box = el('g', {});
  box.appendChild(el('rect', { x: 330, y: 100, width: 218, height: 92, rx: 9, fill: '#f4f8fc', stroke: '#c3d6e6' }));
  box.appendChild(el('text', { x: 344, y: 122, 'font-size': 11 * fs, fill: '#5b6b7a' }, 'DEMANDE (SÉRIE OWID)'));
  box.appendChild(el('text', { x: 344, y: 150, 'font-size': 26 * fs, 'font-weight': 700, fill: '#14202b' }, `${f(cur.demand_twh)} TWh`));
  box.appendChild(el('text', { x: 344, y: 172, 'font-size': 11.5 * fs, fill: '#5b6b7a' },
    `${f(cur.demand_per_capita_kwh, 0)} kWh par habitant`));
  svg.appendChild(box);

  // solde des échanges
  const imp = cur.net_imports_twh;
  const up = imp >= 0;
  const ix = busX;
  if (up) {
    svg.appendChild(el('line', { x1: ix, y1: 322, x2: ix, y2: busBot + 6, stroke: '#2b9e8f', 'stroke-width': 3 }));
    svg.appendChild(el('path', { d: `M${ix},${busBot + 2} l-6,10 l12,0 z`, fill: '#2b9e8f' }));
  } else {
    svg.appendChild(el('line', { x1: ix, y1: busBot + 4, x2: ix, y2: 322, stroke: '#a8492f', 'stroke-width': 3 }));
    svg.appendChild(el('path', { d: `M${ix},326 l-6,-10 l12,0 z`, fill: '#a8492f' }));
  }
  svg.appendChild(el('text', {
    x: ix + 12, y: 300, 'font-size': 12 * fs, fill: up ? '#1d6f64' : '#8d3a25'
  }, up ? `Solde importateur ${signed(imp, 2, ' TWh')}` : `Solde exportateur ${f(Math.abs(imp), 2)} TWh`));

  svg.appendChild(el('text', { x: 12, y: 320, 'font-size': 11 * fs, fill: '#5b6b7a' },
    'Production + solde des échanges = demande'));
}

/* ---------- trajectoire ---------- */
function renderTrajectory() {
  const svg = document.getElementById('trajectory');
  clear(svg);
  const W = 900, H = 340, m = { l: 48, r: 16, t: 16, b: 34 };
  const order = state.data.meta.fuel_order;
  const labels = state.data.meta.fuel_labels;
  const mix = state.mixYears;
  const prod = state.years;
  const maxY = Math.max(...prod.map(p => p.production_twh)) * 1.1;
  const x = scale(1985, 2025, m.l, W - m.r);
  const y = scale(0, maxY, H - m.b, m.t);

  for (let t = 0; t <= 40; t += 10) {
    svg.appendChild(el('line', { x1: m.l, y1: y(t), x2: W - m.r, y2: y(t), stroke: '#e7edf2' }));
    svg.appendChild(el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#5b6b7a' }, String(t)));
  }
  for (let yr = 1985; yr <= 2025; yr += 5) {
    svg.appendChild(el('text', { x: x(yr), y: H - m.b + 18, 'text-anchor': 'middle', 'font-size': 11, fill: '#5b6b7a' }, String(yr)));
  }
  svg.appendChild(el('text', { x: m.l - 34, y: m.t - 2, 'font-size': 11, fill: '#5b6b7a' }, 'TWh'));

  // aires empilées, à partir de 2000
  const layers = order.map(k => ({ key: k, lower: [], upper: [] }));
  let acc = new Array(mix.length).fill(0);
  for (const L of layers) {
    L.lower = acc.slice();
    L.upper = acc.map((a, i) => a + (mix[i].mix_twh[L.key] || 0));
    acc = L.upper;
  }
  layers.forEach((L, idx) => {
    const top = mix.map((r, i) => `${x(r.year)},${y(L.upper[i])}`).join(' L ');
    const bottom = mix.map((r, i) => `${x(r.year)},${y(L.lower[i])}`).reverse().join(' L ');
    const path = el('path', { d: `M ${top} L ${bottom} Z`, fill: COLORS[L.key], opacity: 0.92 });
    path.appendChild(el('title', {}, labels[L.key]));
    svg.appendChild(path);
  });

  // production totale avant 2000
  const early = prod.filter(p => p.year <= 2000);
  svg.appendChild(el('path', {
    d: 'M ' + early.map(p => `${x(p.year)},${y(p.production_twh)}`).join(' L '),
    fill: 'none', stroke: '#14202b', 'stroke-width': 1.6, 'stroke-dasharray': '4 3'
  }));
  svg.appendChild(el('text', {
    x: x(1986), y: y(early[0].production_twh) + 20, 'font-size': 10.5, fill: '#5b6b7a',
    stroke: '#fff', 'stroke-width': 3, 'paint-order': 'stroke'
  }, 'production totale, avant la répartition par filière'));

  // année sélectionnée
  svg.appendChild(el('line', {
    x1: x(state.year), y1: m.t, x2: x(state.year), y2: H - m.b, stroke: '#14202b', 'stroke-width': 1, 'stroke-dasharray': '3 3'
  }));
  const cur = rec(state.year);
  svg.appendChild(el('circle', { cx: x(state.year), cy: y(cur.production_twh), r: 4.5, fill: '#14202b' }));
  svg.appendChild(el('text', {
    x: x(state.year), y: m.t + 12, 'text-anchor': state.year > 2019 ? 'end' : 'middle',
    'font-size': 11.5, 'font-weight': 600, fill: '#14202b'
  }, String(state.year)));

  // interaction
  const overlay = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent', style: 'cursor:crosshair' });
  const tip = document.getElementById('tooltip');
  overlay.addEventListener('mousemove', ev => {
    const box = svg.getBoundingClientRect();
    const px = (ev.clientX - box.left) / box.width * W;
    let yr = Math.round((px - m.l) / (W - m.l - m.r) * 40 + 1985);
    yr = Math.min(2025, Math.max(1985, yr));
    const r = rec(yr);
    const top = order
      .map(k => [k, (r.mix_twh ? r.mix_twh[k] : 0) || 0])
      .filter(([, v]) => v > 0.01)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k, v]) => `<div class="row"><span>${labels[k]}</span><b>${f(v)} TWh</b></div>`)
      .join('');
    tip.innerHTML = `<b>${yr}</b>
      <div class="row"><span>Production</span><b>${f(r.production_twh)} TWh</b></div>
      ${r.demand_twh ? `<div class="row"><span>Demande</span><b>${f(r.demand_twh)} TWh</b></div>` : ''}
      ${top || '<div class="row"><span>répartition par filière non disponible</span></div>'}`;
    tip.style.left = Math.min(window.innerWidth - 270, ev.clientX + 14) + 'px';
    tip.style.top = (ev.clientY + 16) + 'px';
    tip.style.opacity = 1;
  });
  overlay.addEventListener('mouseleave', () => { tip.style.opacity = 0; });
  overlay.addEventListener('click', ev => {
    const box = svg.getBoundingClientRect();
    const px = (ev.clientX - box.left) / box.width * W;
    let yr = Math.round((px - m.l) / (W - m.l - m.r) * 40 + 1985);
    setYear(Math.min(2025, Math.max(2000, yr)));
  });
  svg.appendChild(overlay);

  const legend = document.getElementById('trajLegend');
  clear(legend);
  order.forEach(k => {
    const span = document.createElement('span');
    span.innerHTML = `<i style="background:${COLORS[k]}"></i>${labels[k]}`;
    legend.appendChild(span);
  });
}

/* ---------- part renouvelable de la production ---------- */
function renderRenewables() {
  const svg = document.getElementById('renewchart');
  clear(svg);
  const W = 520, H = 260, m = { l: 40, r: 18, t: 16, b: 30 };
  const data = state.mixYears;
  const x = scale(2000, 2025, m.l, W - m.r);
  const y = scale(0, 30, H - m.b, m.t);
  for (let t = 0; t <= 30; t += 10) {
    svg.appendChild(el('line', { x1: m.l, y1: y(t), x2: W - m.r, y2: y(t), stroke: '#e7edf2' }));
    svg.appendChild(el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#5b6b7a' }, `${t} %`));
  }
  for (let yr = 2000; yr <= 2025; yr += 5) {
    svg.appendChild(el('text', { x: x(yr), y: H - m.b + 18, 'text-anchor': 'middle', 'font-size': 11, fill: '#5b6b7a' }, String(yr)));
  }
  const ws = data.map(r => ({
    year: r.year,
    v: ((r.mix_twh.wind || 0) + (r.mix_twh.solar || 0)) / r.production_twh * 100
  }));
  svg.appendChild(el('path', {
    d: 'M ' + data.map(r => `${x(r.year)},${y(r.renewables_share_pct)}`).join(' L '),
    fill: 'none', stroke: '#2f6fb0', 'stroke-width': 2.4
  }));
  svg.appendChild(el('path', {
    d: 'M ' + ws.map(p => `${x(p.year)},${y(p.v)}`).join(' L '),
    fill: 'none', stroke: '#2b9e8f', 'stroke-width': 2.2
  }));
  const cur = rec(state.year);
  const curWs = ws.find(p => p.year === state.year);
  svg.appendChild(el('line', { x1: x(state.year), y1: m.t, x2: x(state.year), y2: H - m.b, stroke: '#c8d2db', 'stroke-dasharray': '3 3' }));
  svg.appendChild(el('circle', { cx: x(state.year), cy: y(cur.renewables_share_pct), r: 4, fill: '#2f6fb0' }));
  svg.appendChild(el('circle', { cx: x(state.year), cy: y(curWs.v), r: 4, fill: '#2b9e8f' }));
  const legend = document.getElementById('renewLegend');
  if (legend) {
    legend.innerHTML = `
      <span><i class="ln" style="background:#2f6fb0"></i>renouvelables, part de la production : <b>${f(cur.renewables_share_pct, 1)} %</b> en ${state.year}</span>
      <span><i class="ln" style="background:#2b9e8f"></i>éolien + solaire : <b>${f(curWs.v, 1)} %</b> en ${state.year}</span>`;
  }
}

/* ---------- part renouvelable de la puissance installée (ONEE) ---------- */
function renderCapacity() {
  const svg = document.getElementById('capchart');
  clear(svg);
  const W = 520, H = 260, m = { l: 44, r: 18, t: 22, b: 52 };
  const y = scale(0, 100, H - m.b, m.t);
  for (let t = 0; t <= 100; t += 25) {
    svg.appendChild(el('line', { x1: m.l, y1: y(t), x2: W - m.r, y2: y(t), stroke: '#e7edf2' }));
    svg.appendChild(el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#5b6b7a' }, `${t} %`));
  }
  const recs = state.onee.records;
  const bw = 74;
  recs.forEach((r, i) => {
    const cx = m.l + 96 + i * 150;
    const h = (H - m.b) - y(r.renewables_capacity_share_pct);
    svg.appendChild(el('rect', {
      x: cx - bw / 2, y: y(r.renewables_capacity_share_pct), width: bw, height: h,
      rx: 4, fill: ONEE, opacity: 0.86
    }));
    svg.appendChild(el('text', {
      x: cx, y: y(r.renewables_capacity_share_pct) - 8, 'text-anchor': 'middle',
      'font-size': 14, 'font-weight': 700, fill: '#4a2264'
    }, `${f(r.renewables_capacity_share_pct, 1)} %`));
    svg.appendChild(el('text', { x: cx, y: H - m.b + 18, 'text-anchor': 'middle', 'font-size': 12, fill: '#14202b' }, String(r.year)));
    svg.appendChild(el('text', { x: cx, y: H - m.b + 34, 'text-anchor': 'middle', 'font-size': 11, fill: '#5b6b7a' },
      `${f(r.installed_capacity_mw, 0)} MW installés`));
  });
}

/* ---------- demande ONEE ---------- */
function renderOnee() {
  const host = document.getElementById('oneeCards');
  clear(host);
  for (const r of state.onee.records) {
    const card = document.createElement('div');
    card.className = 'onee-card';
    const date = new Date(r.published).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    card.innerHTML = `<h3>Exercice ${r.year}</h3>
      <div class="date">${r.communique} &middot; publié le ${date}</div>
      <dl>
        <dt>Demande nationale</dt><dd>${r.demand_as_published}</dd>
        <dt>Progression sur un an</dt><dd>${f(r.demand_growth_pct, 1)} %</dd>
        <dt>Pointe annuelle</dt><dd>${f(r.peak_mw, 0)} MW</dd>
        <dt>Période de la pointe</dt><dd>${r.peak_period}</dd>
        <dt>Puissance installée</dt><dd>${f(r.installed_capacity_mw, 0)} MW</dd>
        <dt>Renouvelables en capacité</dt><dd>${f(r.renewables_capacity_share_pct, 1)} %</dd>
      </dl>
      <a class="srclink" href="${r.url}" target="_blank" rel="noopener">communiqué ONEE</a>`;
    host.appendChild(card);
  }
  const pr = state.onee.peak_record;
  document.getElementById('oneeRecord').innerHTML =
    `<span>Record de pointe le plus récent publié : <b>${f(pr.peak_mw, 0)} MW</b> en ${pr.period},
     soit ${signed(pr.increase_mw, 0, ' MW')} (${signed(pr.increase_pct, 0, ' %')}) sur un an.</span>`;
  document.getElementById('oneeNote').textContent =
    state.onee.note;
}

/* ---------- comparaison OWID / ONEE ---------- */
function renderCompare() {
  const svg = document.getElementById('compare');
  clear(svg);
  const W = 620, H = 280, m = { l: 48, r: 18, t: 26, b: 46 };
  const y = scale(0, 52, H - m.b, m.t);
  for (let t = 0; t <= 50; t += 10) {
    svg.appendChild(el('line', { x1: m.l, y1: y(t), x2: W - m.r, y2: y(t), stroke: '#e7edf2' }));
    svg.appendChild(el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#5b6b7a' }, String(t)));
  }
  svg.appendChild(el('text', { x: m.l - 34, y: m.t - 8, 'font-size': 11, fill: '#5b6b7a' }, 'TWh'));
  const rows = state.onee.records.map(r => ({
    year: r.year,
    onee: r.demand_twh,
    owid: rec(r.year) ? rec(r.year).demand_twh : null,
    rounded: r.demand_rounded
  }));
  const bw = 56;
  rows.forEach((r, i) => {
    const cx = m.l + 130 + i * 220;
    const pairs = [
      { v: r.owid, color: OWID, label: 'OWID', dx: -bw / 2 - 6 },
      { v: r.onee, color: ONEE, label: 'ONEE', dx: bw / 2 + 6 }
    ];
    for (const p of pairs) {
      const top = y(p.v);
      svg.appendChild(el('rect', { x: cx + p.dx - bw / 2, y: top, width: bw, height: (H - m.b) - top, rx: 3, fill: p.color, opacity: .88 }));
      svg.appendChild(el('text', {
        x: cx + p.dx, y: top - 8, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 600, fill: '#14202b'
      }, f(p.v, 2)));
    }
    svg.appendChild(el('text', { x: cx, y: H - m.b + 20, 'text-anchor': 'middle', 'font-size': 12, fill: '#14202b', 'font-weight': 600 }, String(r.year)));
  });
  svg.appendChild(el('text', { x: m.l, y: H - 8, 'font-size': 11, fill: '#5b6b7a' },
    'Demande 2025 côté ONEE : 49 TWh, valeur arrondie du communiqué.'));
}

/* ---------- contrôles ---------- */
function renderChecks() {
  const cur = rec(state.year);
  const total = mixTotal(cur);
  const d1 = total - cur.production_twh;
  const d2 = cur.production_twh + cur.net_imports_twh - cur.demand_twh;
  const shares = Object.values(cur.mix_share_pct || {}).reduce((a, b) => a + b, 0);
  const rows = [
    {
      ok: Math.abs(d1) <= 0.15,
      t: `Somme des filières = production totale (${state.year})`,
      v: `${f(total)} / ${f(cur.production_twh)} TWh, écart ${signed(d1, 3)}`
    },
    {
      ok: Math.abs(d2) <= 0.02,
      t: `Production + solde des échanges = demande (${state.year})`,
      v: `${f(cur.production_twh)} ${signed(cur.net_imports_twh, 2)} = ${f(cur.demand_twh)} TWh, écart ${signed(d2, 3)}`
    },
    {
      ok: Math.abs(shares - 100) <= 0.1,
      t: `Somme des parts de filières (${state.year})`,
      v: `${f(shares, 2)} %`
    },
    {
      ok: cur.demand_twh !== null && cur.renewables_share_pct !== null,
      t: `Aucune valeur manquante pour l'année affichée`,
      v: 'demande et part renouvelable présentes'
    }
  ];
  const host = document.getElementById('checks');
  clear(host);
  for (const r of rows) {
    const div = document.createElement('div');
    div.className = 'check';
    div.innerHTML = `<span class="tick">${r.ok ? '✓' : '!'}</span><span>${r.t}</span><span class="val">${r.v}</span>`;
    host.appendChild(div);
  }
}

/* ---------- tableau ---------- */
function renderTable() {
  const tbody = document.querySelector('#datatable tbody');
  clear(tbody);
  const order = state.data.meta.fuel_order;
  for (const r of state.years) {
    const tr = document.createElement('tr');
    tr.dataset.year = r.year;
    const cells = [
      r.year,
      f(r.production_twh),
      f(r.demand_twh),
      f(r.net_imports_twh),
      ...['coal', 'gas', 'oil', 'hydro', 'wind', 'solar', 'bioenergy', 'other'].map(k => r.mix_twh ? f(r.mix_twh[k]) : '—'),
      f(r.renewables_share_pct, 1),
      f(r.carbon_intensity_gco2eq_per_kwh, 0),
      f(r.demand_per_capita_kwh, 0)
    ];
    tr.innerHTML = cells.map(c => `<td>${c}</td>`).join('');
    if (!r.mix_available) {
      tr.style.opacity = .45;
      tr.style.cursor = 'default';
      tr.title = 'Répartition par filière non disponible avant 2000';
    } else {
      tr.addEventListener('click', () => setYear(r.year));
    }
    tbody.appendChild(tr);
  }
  highlightTable();
}

function highlightTable() {
  document.querySelectorAll('#datatable tbody tr').forEach(tr => {
    tr.classList.toggle('sel', Number(tr.dataset.year) === state.year);
  });
}

boot();
