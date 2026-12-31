export const state = {
  folders: [{ id: 'folder-default', name: 'Macro Series', minimized: false }],
  datasets: [],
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
  range: 'MAX',
  drawerOpen: false,
  drawerTab: 'lines',
  lastComputedLines: new Map(),
  dragPayload: null
};
