import { initDataPane, addDataset, renderDataTree } from './data/pane.js';
import { initPlotPane, renderPlot, renderPlotTabs, resizePlot, renderDrawer } from './plot/pane.js';
import { initAnalyzePane, populateAnalysisSelectors } from './analyze/pane.js';
import { downloadSessionJson, importSessionConfig } from './util/session.js';

async function loadPaneFragments() {
  const sections = Array.from(document.querySelectorAll('.pane[data-src]'));
  await Promise.all(
    sections.map(async sec => {
      const res = await fetch(sec.dataset.src);
      sec.innerHTML = await res.text();
    })
  );
}

function syncPlotViewportLock(activePane) {
  document.body.classList.toggle('plot-locked', activePane === 'plot');
}

function initThemeToggle() {
  const toggle = document.getElementById('themeToggle');
  if (!toggle) return;

  const setDarkMode = enabled => {
    document.body.classList.toggle('dark-mode', enabled);
    toggle.setAttribute('aria-checked', String(enabled));
  };

  setDarkMode(localStorage.getItem('cairn-theme') === 'dark');
  toggle.onclick = () => {
    const enabled = !document.body.classList.contains('dark-mode');
    setDarkMode(enabled);
    localStorage.setItem('cairn-theme', enabled ? 'dark' : 'light');
    renderPlot(populateAnalysisSelectors);
  };
}

function applyAnalyzeSelection({ regY, regX }) {
  populateAnalysisSelectors();
  const ySel = document.getElementById('regY');
  if (regY && ySel && Array.from(ySel.options).some(o => o.value === regY)) {
    ySel.value = regY;
  }
  const wantedX = new Set(regX || []);
  document.querySelectorAll('#regXChecks input[type="checkbox"]').forEach(cb => {
    cb.checked = wantedX.has(cb.value);
  });
}

function initSessionControls() {
  const saveBtn = document.getElementById('saveSessionBtn');
  const loadBtn = document.getElementById('loadSessionBtn');
  const fileInput = document.getElementById('sessionFileInput');

  if (saveBtn) {
    saveBtn.onclick = () => downloadSessionJson();
  }
  if (loadBtn && fileInput) {
    loadBtn.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const analyzeSel = await importSessionConfig(text);
        renderPlotTabs(populateAnalysisSelectors);
        renderDataTree(populateAnalysisSelectors);
        renderDrawer(populateAnalysisSelectors);
        renderPlot(() => applyAnalyzeSelection(analyzeSel));
        applyAnalyzeSelection(analyzeSel);
      } catch (err) {
        alert(`Failed to load session JSON: ${err.message}`);
      } finally {
        fileInput.value = '';
      }
    };
  }
}

function initTabs() {
  const activeBtn = document.querySelector('.nav-tab.active');
  syncPlotViewportLock(activeBtn?.dataset.pane || 'data');

  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.pane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const activePane = btn.dataset.pane;
      const target = document.getElementById(`pane-${activePane}`);
      target.classList.add('active');
      syncPlotViewportLock(activePane);

      if (activePane === 'plot') {
        renderPlot(populateAnalysisSelectors);
        resizePlot();
      } else if (activePane === 'analyze') {
        populateAnalysisSelectors();
      }
    };
  });
}

await loadPaneFragments();
initThemeToggle();
initTabs();
initSessionControls();
initDataPane(populateAnalysisSelectors);
initPlotPane(populateAnalysisSelectors);
initAnalyzePane();

// Seed GDP on initial load
document.getElementById('srcInput').value = 'GDP';
await addDataset(populateAnalysisSelectors);
renderPlot(populateAnalysisSelectors);
