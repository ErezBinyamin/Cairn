const initialPlot = {
  id: `plot-${crypto.randomUUID()}`,
  name: 'Plot 1',
  lines: [
    {
      id: crypto.randomUUID(),
      nick: 'A',
      title: 'GDP Line',
      color: '#1d4ed8',
      thickness: 2,
      style: 'solid',
      fill: false,
      formula: 'a',
      units: 'lin',
      freq: 'orig',
      calculus: 'none'
    }
  ],
  axisTitles: { x: 'Date', y: 'Value' },
  range: 'MAX'
};

export const state = {
  folders: [{ id: 'folder-default', name: 'Macro Series', minimized: false }],
  datasets: [],
  plots: [initialPlot],
  activePlotId: initialPlot.id,
  get activePlot() {
    return this.plots.find(plot => plot.id === this.activePlotId) || this.plots[0];
  },
  get lines() {
    return this.activePlot?.lines || [];
  },
  set lines(lines) {
    if (this.activePlot) this.activePlot.lines = lines;
  },
  get axisTitles() {
    return this.activePlot?.axisTitles || { x: 'Date', y: 'Value' };
  },
  set axisTitles(axisTitles) {
    if (this.activePlot) this.activePlot.axisTitles = axisTitles;
  },
  get range() {
    return this.activePlot?.range || 'MAX';
  },
  set range(range) {
    if (this.activePlot) this.activePlot.range = range;
  },
  drawerOpen: false,
  drawerTab: 'lines',
  lastComputedLines: new Map(),
  dragPayload: null
};
