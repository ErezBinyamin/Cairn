import { UPPER, HEX_SWATCHES, SPECTRAL7_COLORS } from '../util/constants.js';
import { state } from '../util/state.js';
import { normalizeHex, dashForStyle } from '../util/format.js';
import { computeAllLines, nextUpperNick } from '../util/series.js';

let chart = null;

function nextLineColor() {
  const used = new Set(state.lines.map(l => normalizeHex(l.color, '')));
  return (
    SPECTRAL7_COLORS.find(c => !used.has(normalizeHex(c, ''))) ||
    SPECTRAL7_COLORS[state.lines.length % SPECTRAL7_COLORS.length]
  );
}

function filterLabelsByRange(labels, range) {
  if (!labels.length || range === 'MAX') return labels;
  const years = range === '1Y' ? 1 : range === '5Y' ? 5 : 10;
  const maxDate = new Date(labels[labels.length - 1]);
  if (Number.isNaN(maxDate.getTime())) return labels;
  const cutoff = new Date(maxDate);
  cutoff.setFullYear(cutoff.getFullYear() - years);
  return labels.filter(l => {
    const d = new Date(l);
    return Number.isNaN(d.getTime()) || d >= cutoff;
  });
}

function buildNickSelect(line, currentNick) {
  const opts = UPPER.map(u => `<option value="${u}" ${currentNick === u ? 'selected' : ''}>${u}</option>`).join('');
  return `<select data-nick aria-label="Line nickname">${opts}</select>`;
}

export function setDrawerOpen(open) {
  state.drawerOpen = open;
  document.getElementById('plotDrawer').classList.toggle('open', open);
  document.getElementById('toggleDrawerBtn').textContent = open ? 'Hide Editor' : 'Edit Graph';
  setTimeout(() => { if (chart) chart.resize(); }, 240);
}

export function renderDrawer(onChange) {
  document.querySelectorAll('.drawer-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.dtab === state.drawerTab);
  });
  const body = document.getElementById('drawerBody');
  body.innerHTML = '';

  if (state.drawerTab === 'format') {
    const axisCard = document.createElement('div');
    axisCard.className = 'line-card';
    axisCard.innerHTML = `
      <div class="row"><strong>Axes</strong></div>
      <div class="row">
        <label class="muted" style="flex:1;">X Axis <input id="axisXInput" value="${state.axisTitles.x}" style="width:100%;margin-top:4px;" /></label>
        <label class="muted" style="flex:1;">Y Axis <input id="axisYInput" value="${state.axisTitles.y}" style="width:100%;margin-top:4px;" /></label>
      </div>
      <div class="row"><button id="applyAxesBtn">Apply Axes</button></div>
    `;
    axisCard.querySelector('#applyAxesBtn').onclick = () => {
      state.axisTitles.x = axisCard.querySelector('#axisXInput').value;
      state.axisTitles.y = axisCard.querySelector('#axisYInput').value;
      renderPlot(onChange);
    };
    body.appendChild(axisCard);
  }

  state.lines.forEach(line => {
    const card = document.createElement('div');
    card.className = 'line-card';
    card.style.borderLeft = `4px solid ${line.color}`;

    if (state.drawerTab === 'lines') {
      card.innerHTML = `
        <div class="row">
          ${buildNickSelect(line, line.nick)}
          <strong>${line.title}</strong>
          <button type="button" class="btn-x" data-del style="margin-left:auto;" title="Remove line" aria-label="Remove line">×</button>
        </div>
        <div class="row">
          <input data-f value="${line.formula}" placeholder="Formula (e.g. log(a), sin(A))" style="flex:1;font-family:monospace;" />
          <button data-apply>Apply</button>
        </div>
        <div class="row">
          <select data-u>
            <option value="lin" ${line.units === 'lin' ? 'selected' : ''}>Levels</option>
            <option value="chg" ${line.units === 'chg' ? 'selected' : ''}>Change</option>
            <option value="pch" ${line.units === 'pch' ? 'selected' : ''}>% Change</option>
            <option value="log" ${line.units === 'log' ? 'selected' : ''}>Log</option>
          </select>
          <select data-q>
            <option value="orig" ${line.freq === 'orig' ? 'selected' : ''}>Freq: Orig</option>
            <option value="m" ${line.freq === 'm' ? 'selected' : ''}>Monthly</option>
            <option value="q" ${line.freq === 'q' ? 'selected' : ''}>Quarterly</option>
            <option value="a" ${line.freq === 'a' ? 'selected' : ''}>Annual</option>
          </select>
          <select data-c>
            <option value="none" ${line.calculus === 'none' ? 'selected' : ''}>Calc: None</option>
            <option value="deriv" ${line.calculus === 'deriv' ? 'selected' : ''}>Derivative (Δy)</option>
            <option value="integral" ${line.calculus === 'integral' ? 'selected' : ''}>Integral (∫ y)</option>
          </select>
        </div>
      `;
      card.querySelector('[data-nick]').onchange = e => {
        line.nick = e.target.value;
        renderDrawer(onChange);
        renderPlot(onChange);
      };
      card.querySelector('[data-apply]').onclick = () => {
        line.nick = card.querySelector('[data-nick]').value;
        line.formula = card.querySelector('[data-f]').value.trim() || 'a';
        line.units = card.querySelector('[data-u]').value;
        line.freq = card.querySelector('[data-q]').value;
        line.calculus = card.querySelector('[data-c]').value;
        renderPlot(onChange);
      };
      card.querySelector('[data-del]').onclick = () => {
        state.lines = state.lines.filter(l => l.id !== line.id);
        renderDrawer(onChange);
        renderPlot(onChange);
      };
    } else {
      const swatchesHtml = HEX_SWATCHES.map(hex => `<button type="button" class="hex-cell" data-hex="${hex}" style="background:${hex};" title="${hex}"></button>`).join('');
      card.innerHTML = `
        <div class="row">
          ${buildNickSelect(line, line.nick)}
          <input data-title value="${line.title}" placeholder="Legend title" style="flex:1;" />
        </div>
        <div class="row">
          <div class="hex-wrap">
            <input type="color" data-picker value="${line.color}" style="width:34px;height:30px;padding:2px;" />
            <input data-hex value="${line.color}" style="width:88px;font-family:monospace;" />
            <button type="button" class="secondary" data-hex-toggle>Hex Grid</button>
            <div class="hex-popover" data-popover>
              <div class="hex-grid">${swatchesHtml}</div>
            </div>
          </div>
          <label class="muted">Width: <input type="number" min="0.5" max="10" step="0.5" value="${line.thickness}" data-w style="width:62px;" /></label>
        </div>
        <div class="row">
          <select data-style>
            <option value="solid" ${line.style === 'solid' ? 'selected' : ''}>Solid</option>
            <option value="dashed" ${line.style === 'dashed' ? 'selected' : ''}>Dashed</option>
            <option value="dotted" ${line.style === 'dotted' ? 'selected' : ''}>Dotted</option>
          </select>
          <label class="muted"><input type="checkbox" data-fill ${line.fill ? 'checked' : ''} /> Shade under line</label>
          <button data-apply-fmt style="margin-left:auto;">Apply</button>
        </div>
      `;
      const nickSelect = card.querySelector('[data-nick]');
      const picker = card.querySelector('[data-picker]');
      const hexInput = card.querySelector('[data-hex]');
      const popover = card.querySelector('[data-popover]');

      const applyFmt = () => {
        line.nick = nickSelect.value;
        line.title = card.querySelector('[data-title]').value.trim() || `Line ${line.nick}`;
        line.color = normalizeHex(hexInput.value, line.color);
        line.thickness = Math.max(0.5, parseFloat(card.querySelector('[data-w]').value) || 2);
        line.style = card.querySelector('[data-style]').value;
        line.fill = card.querySelector('[data-fill]').checked;
        picker.value = line.color;
        hexInput.value = line.color;
        card.style.borderLeftColor = line.color;
        renderDrawer(onChange);
        renderPlot(onChange);
      };

      nickSelect.onchange = applyFmt;
      picker.oninput = () => { hexInput.value = picker.value; applyFmt(); };
      hexInput.onchange = applyFmt;
      card.querySelector('[data-hex-toggle]').onclick = e => { e.stopPropagation(); popover.classList.toggle('open'); };
      card.querySelectorAll('[data-hex]').forEach(sw => {
        sw.onclick = () => { hexInput.value = sw.dataset.hex; popover.classList.remove('open'); applyFmt(); };
      });
      card.querySelector('[data-apply-fmt]').onclick = applyFmt;
    }

    body.appendChild(card);
  });
}

export function renderPlot(onChange) {
  const errEl = document.getElementById('plotErr');
  errEl.textContent = '';
  const textColor = getComputedStyle(document.body).getPropertyValue('--text').trim();
  const gridColor = getComputedStyle(document.body).getPropertyValue('--border').trim();
  const computed = computeAllLines();
  const allLabels = Array.from(new Set(computed.flatMap(c => c.pts.map(p => p.x)))).sort();
  const labels = filterLabelsByRange(allLabels, state.range);

  const datasets = computed.map(({ line, pts }) => {
    const m = new Map(pts.map(p => [p.x, p.y]));
    return {
      label: `${line.nick}: ${line.title}`,
      data: labels.map(x => (m.has(x) ? m.get(x) : null)),
      borderColor: line.color,
      backgroundColor: `${line.color}33`,
      borderWidth: line.thickness,
      borderDash: dashForStyle(line.style),
      fill: line.fill ? 'origin' : false,
      pointRadius: 0,
      spanGaps: true
    };
  });

  if (chart) chart.destroy();
  chart = new window.Chart(document.getElementById('plotCanvas'), {
    type: 'line',
    data: { labels, datasets },
    options: {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      color: textColor,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: textColor },
          title: { display: Boolean(state.axisTitles.x), text: state.axisTitles.x, color: textColor }
        },
        y: {
          grid: { color: gridColor },
          ticks: { color: textColor },
          title: { display: Boolean(state.axisTitles.y), text: state.axisTitles.y, color: textColor }
        }
      }
    }
  });
  if (onChange) onChange();
}

export function resizePlot() {
  if (chart) chart.resize();
}

export function initPlotPane(onChange) {
  document.querySelectorAll('[data-range]').forEach(btn => {
    btn.onclick = () => {
      state.range = btn.dataset.range;
      document.querySelectorAll('[data-range]').forEach(b => b.classList.toggle('active-range', b === btn));
      renderPlot(onChange);
    };
  });
  document.getElementById('toggleDrawerBtn').onclick = () => setDrawerOpen(!state.drawerOpen);
  document.getElementById('closeDrawerBtn').onclick = () => setDrawerOpen(false);
  document.querySelectorAll('.drawer-tab').forEach(btn => {
    btn.onclick = () => {
      state.drawerTab = btn.dataset.dtab;
      renderDrawer(onChange);
    };
  });
  document.getElementById('addLineBtn').onclick = () => {
    const nick = nextUpperNick();
    state.lines.push({
      id: crypto.randomUUID(),
      nick,
      title: `Line ${nick}`,
      color: nextLineColor(),
      thickness: 2,
      style: 'solid',
      fill: false,
      formula: 'a',
      units: 'lin',
      freq: 'orig',
      calculus: 'none'
    });
    renderDrawer(onChange);
    renderPlot(onChange);
  };
  document.getElementById('refreshPlotBtn').onclick = () => renderPlot(onChange);
  document.addEventListener('click', () => {
    document.querySelectorAll('.hex-popover.open').forEach(p => p.classList.remove('open'));
  });
  renderDrawer(onChange);
}
