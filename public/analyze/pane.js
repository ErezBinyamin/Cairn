import { getAllSeriesMaps } from '../util/series.js';
import { fitLmModel } from '../util/stats.js';

const models = [
  {
    id: 'm-1',
    name: 'Model 1',
    formula: 'a ~ b',
    hypotheses: '',
    result: null
  }
];
let activeModelId = models[0].id;
let coefChart = null;

function activeModel() {
  return models.find(m => m.id === activeModelId) || models[0];
}

function fmtNum(v, digits = 4) {
  return Number.isFinite(v) ? v.toFixed(digits) : 'NA';
}

function sigStyle(pVal) {
  if (!Number.isFinite(pVal)) {
    return { bg: 'transparent', fg: '#64748b', weight: '400' };
  }
  if (pVal < 0.001) {
    return { bg: 'rgba(29, 78, 216, 0.18)', fg: '#1e3a8a', weight: '700' };
  }
  if (pVal < 0.01) {
    return { bg: 'rgba(37, 99, 235, 0.13)', fg: '#1d4ed8', weight: '600' };
  }
  if (pVal < 0.05) {
    return { bg: 'rgba(59, 130, 246, 0.08)', fg: '#2563eb', weight: '600' };
  }
  if (pVal < 0.1) {
    return { bg: 'rgba(148, 163, 184, 0.14)', fg: '#475569', weight: '500' };
  }
  return { bg: 'rgba(148, 163, 184, 0.06)', fg: '#94a3b8', weight: '400' };
}

function renderModelTabs() {
  const wrap = document.getElementById('modelTabs');
  wrap.innerHTML = '';
  models.forEach(m => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = m.id === activeModelId ? '' : 'secondary';
    btn.textContent = m.name;
    btn.onclick = () => {
      syncInputsToModel();
      activeModelId = m.id;
      loadModelToInputs();
      renderModelTabs();
      renderActiveReport();
    };
    wrap.appendChild(btn);
  });

  const delBtn = document.getElementById('deleteModelBtn');
  if (delBtn) {
    delBtn.disabled = models.length <= 1;
    delBtn.style.opacity = models.length <= 1 ? '0.45' : '1';
  }
}

function syncInputsToModel() {
  const m = activeModel();
  const nameInp = document.getElementById('modelNameInput');
  if (nameInp) {
    m.name = nameInp.value.trim() || m.name || 'Model';
  }
  m.formula = document.getElementById('lmFormula').value.trim();
  m.hypotheses = document.getElementById('hypothesesInput').value.trim();
}

function loadModelToInputs() {
  const m = activeModel();
  const nameInp = document.getElementById('modelNameInput');
  if (nameInp) nameInp.value = m.name;
  document.getElementById('lmFormula').value = m.formula;
  document.getElementById('hypothesesInput').value = m.hypotheses;
}

// Kept exported so public/app.js imports remain valid without "Available series" UI.
export function populateAnalysisSelectors() {}

function renderCoefChart(res, useRobust) {
  const canvas = document.getElementById('coefCanvas');
  if (!canvas || !window.Chart) return;
  if (coefChart) coefChart.destroy();

  if (!res || res.error) {
    coefChart = null;
    return;
  }

  const terms = res.coefficients.filter(c => c.term !== '(Intercept)');
  const labels = terms.map(c => c.term);
  const points = terms.map(c => {
    const est = c.estimate;
    const low = useRobust ? c.robustCiLow : c.ciLow;
    const high = useRobust ? c.robustCiHigh : c.ciHigh;
    const p = useRobust ? c.robustPVal : c.pVal;
    const color = p < 0.001 ? '#1e3a8a' : p < 0.01 ? '#1d4ed8' : p < 0.05 ? '#2563eb' : p < 0.1 ? '#475569' : '#94a3b8';
    return { x: est, y: c.term, low, high, color };
  });

  const ciPlugin = {
    id: 'ciWhiskers',
    afterDatasetsDraw(chart) {
      const { ctx, scales } = chart;
      const meta = chart.getDatasetMeta(0);
      ctx.save();
      ctx.lineWidth = 2;
      points.forEach((pt, idx) => {
        const bar = meta.data[idx];
        if (!bar) return;
        const xLow = scales.x.getPixelForValue(pt.low);
        const xHigh = scales.x.getPixelForValue(pt.high);
        const y = bar.y;
        ctx.strokeStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(xLow, y);
        ctx.lineTo(xHigh, y);
        ctx.moveTo(xLow, y - 5);
        ctx.lineTo(xLow, y + 5);
        ctx.moveTo(xHigh, y - 5);
        ctx.lineTo(xHigh, y + 5);
        ctx.stroke();
      });
      ctx.restore();
    }
  };

  coefChart = new window.Chart(canvas, {
    type: 'scatter',
    data: {
      labels,
      datasets: [
        {
          label: useRobust ? 'Estimate (HC1 95% CI)' : 'Estimate (OLS 95% CI)',
          data: points.map(p => ({ x: p.x, y: p.y })),
          pointBackgroundColor: points.map(p => p.color),
          pointRadius: 5
        }
      ]
    },
    options: {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { type: 'category', labels },
        x: {
          title: { display: true, text: 'Coefficient Estimate (95% CI whiskers)' },
          grid: {
            color: ctx => (ctx.tick && ctx.tick.value === 0 ? '#0f172a' : '#e2e8f0'),
            lineWidth: ctx => (ctx.tick && ctx.tick.value === 0 ? 2 : 1)
          }
        }
      }
    },
    plugins: [ciPlugin]
  });
}

function renderActiveReport() {
  const m = activeModel();
  const useRobust = document.getElementById('useRobustSe').checked;
  const diagBadges = document.getElementById('diagBadges');
  const tableWrap = document.getElementById('coefTableWrap');
  const out = document.getElementById('reportOut');
  const res = m.result;

  if (!res) {
    diagBadges.innerHTML = '';
    tableWrap.innerHTML = '';
    out.textContent = 'No fit yet for this model.';
    renderCoefChart(null, useRobust);
    return;
  }
  if (res.error) {
    diagBadges.innerHTML = '';
    tableWrap.innerHTML = `<div class="err">${res.error}</div>`;
    out.textContent = '';
    renderCoefChart(res, useRobust);
    return;
  }

  const bpStyle = sigStyle(res.bp.pValue);
  const hypStyle = res.hypothesis && !res.hypothesis.error ? sigStyle(res.hypothesis.pValue) : null;
  diagBadges.innerHTML = `
    <span style="padding:3px 9px;border-radius:6px;border:1px solid var(--border);background:${bpStyle.bg};color:${bpStyle.fg};font-weight:${bpStyle.weight};font-size:12px;">
      bptest p = ${fmtNum(res.bp.pValue)}
    </span>
    ${
      hypStyle
        ? `<span style="padding:3px 9px;border-radius:6px;border:1px solid var(--border);background:${hypStyle.bg};color:${hypStyle.fg};font-weight:${hypStyle.weight};font-size:12px;">
            linearHypothesis p = ${fmtNum(res.hypothesis.pValue)}
          </span>`
        : ''
    }
  `;

  tableWrap.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Term</th>
          <th>Estimate</th>
          <th>${useRobust ? 'HC1 SE' : 'Std. Error'}</th>
          <th>t value</th>
          <th>Pr(&gt;|t|)</th>
          <th>Sig</th>
        </tr>
      </thead>
      <tbody>
        ${res.coefficients
          .map(c => {
            const se = useRobust ? c.robustSe : c.se;
            const tVal = useRobust ? c.robustTVal : c.tVal;
            const pVal = useRobust ? c.robustPVal : c.pVal;
            const stars = useRobust ? c.robustStars : c.stars;
            const st = sigStyle(pVal);
            const cellStyle = `background:${st.bg};color:${st.fg};font-weight:${st.weight};`;
            return `
              <tr>
                <td>${c.term}</td>
                <td>${fmtNum(c.estimate)}</td>
                <td>${fmtNum(se)}</td>
                <td style="${cellStyle}">${fmtNum(tVal)}</td>
                <td style="${cellStyle}">${fmtNum(pVal)}</td>
                <td style="${cellStyle}">${stars || '—'}</td>
              </tr>
            `;
          })
          .join('')}
      </tbody>
    </table>
  `;

  const comparisonLines = models
    .filter(mod => mod.result && !mod.result.error)
    .map(
      mod =>
        `${mod.name.padEnd(16)} | n=${String(mod.result.n).padEnd(4)} | R2=${fmtNum(mod.result.r2)} | AdjR2=${fmtNum(mod.result.adjR2)} | RSE=${fmtNum(mod.result.rse)}`
    );

  const bpLine = `bptest: BP = ${fmtNum(res.bp.stat)} (df=${res.bp.df}), p = ${fmtNum(res.bp.pValue)}`;
  const hypLine = res.hypothesis
    ? res.hypothesis.error
      ? `linearHypothesis: ${res.hypothesis.error}`
      : `linearHypothesis (${res.hypothesis.restrictions.join(', ')}): F = ${fmtNum(res.hypothesis.fStat)} on ${res.hypothesis.df1} and ${res.hypothesis.df2} DF, p = ${fmtNum(res.hypothesis.pValue)}`
    : 'linearHypothesis: (none specified)';

  out.textContent = [
    `Model: ${m.name}`,
    `Call: lm(formula = ${res.formula})`,
    `Residual standard error: ${fmtNum(res.rse)} on ${res.dfResid} degrees of freedom`,
    `Multiple R-squared: ${fmtNum(res.r2)}, Adjusted R-squared: ${fmtNum(res.adjR2)}`,
    `F-statistic: ${fmtNum(res.fStat)} on ${res.k - 1} and ${res.dfResid} DF, p = ${fmtNum(res.fPValue)}`,
    bpLine,
    hypLine,
    '',
    'Model Comparison:',
    ...comparisonLines,
    '',
    'Signif. codes:  0 "***" 0.001 "**" 0.01 "*" 0.05 "." 0.1 " " 1'
  ].join('\n');

  renderCoefChart(res, useRobust);
}

export function runAnalysis() {
  syncInputsToModel();
  const seriesMaps = getAllSeriesMaps();
  const m = activeModel();
  m.result = fitLmModel({
    name: m.name,
    formula: m.formula,
    seriesMaps,
    hypothesesText: m.hypotheses
  });
  renderModelTabs();
  renderActiveReport();
}

export function runAllModels() {
  syncInputsToModel();
  const seriesMaps = getAllSeriesMaps();
  models.forEach(m => {
    m.result = fitLmModel({
      name: m.name,
      formula: m.formula,
      seriesMaps,
      hypothesesText: m.hypotheses
    });
  });
  renderModelTabs();
  renderActiveReport();
}

export function initAnalyzePane() {
  loadModelToInputs();
  renderModelTabs();

  const nameInp = document.getElementById('modelNameInput');
  if (nameInp) {
    nameInp.oninput = () => {
      const m = activeModel();
      m.name = nameInp.value.trim() || 'Model';
      renderModelTabs();
    };
    nameInp.onchange = () => {
      syncInputsToModel();
      loadModelToInputs();
      renderModelTabs();
      renderActiveReport();
    };
  }

  const delBtn = document.getElementById('deleteModelBtn');
  if (delBtn) {
    delBtn.onclick = () => {
      if (models.length <= 1) return;
      const idx = models.findIndex(m => m.id === activeModelId);
      if (idx === -1) return;
      models.splice(idx, 1);
      activeModelId = models[Math.max(0, idx - 1)].id;
      loadModelToInputs();
      renderModelTabs();
      renderActiveReport();
    };
  }

  document.getElementById('addModelBtn').onclick = () => {
    syncInputsToModel();
    const nextIdx = models.length + 1;
    const m = {
      id: `m-${crypto.randomUUID().slice(0, 8)}`,
      name: `Model ${nextIdx}`,
      formula: activeModel().formula || 'a ~ b',
      hypotheses: '',
      result: null
    };
    models.push(m);
    activeModelId = m.id;
    loadModelToInputs();
    renderModelTabs();
    renderActiveReport();
  };

  document.getElementById('runAnalysisBtn').onclick = runAnalysis;
  document.getElementById('runAllModelsBtn').onclick = runAllModels;
  document.getElementById('useRobustSe').onchange = renderActiveReport;
}
