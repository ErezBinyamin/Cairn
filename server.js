const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const FRED_API_KEY = process.env.FRED_API_KEY || '';

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function parseFredCsv(csvText, seriesId) {
  const lines = csvText.split(/\r?\n/);
  const observations = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || i === 0) continue;

    const commaIdx = line.indexOf(',');
    if (commaIdx === -1) continue;

    const date = line.slice(0, commaIdx).trim();
    const rawVal = line.slice(commaIdx + 1).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (rawVal === '.' || rawVal === '') continue;

    const value = Number(rawVal);
    if (Number.isFinite(value)) {
      observations.push({ date, value });
    }
  }
  return { id: seriesId, title: seriesId, observations };
}

app.get('/api/series/:id', async (req, res) => {
  const seriesId = req.params.id.toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!seriesId) return res.status(400).json({ error: 'Invalid series ID' });

  try {
    if (FRED_API_KEY) {
      const apiUrl =
        `https://api.stlouisfed.org/fred/series/observations` +
        `?series_id=${encodeURIComponent(seriesId)}&api_key=${encodeURIComponent(FRED_API_KEY)}&file_type=json`;
      const response = await fetch(apiUrl);
      if (!response.ok) {
        return res.status(response.status).json({ error: `FRED API returned ${response.status} for ${seriesId}` });
      }
      const json = await response.json();
      const observations = (json.observations || [])
        .filter((o) => o.value !== '.' && Number.isFinite(Number(o.value)))
        .map((o) => ({ date: o.date, value: Number(o.value) }));
      return res.json({ id: seriesId, title: seriesId, observations });
    }

    const csvUrl = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`;
    const response = await fetch(csvUrl, { headers: { 'User-Agent': 'fred-clone-local/1.0' } });
    const text = await response.text();

    if (!response.ok) {
      return res.status(response.status).json({ error: `FRED returned ${response.status} for ${seriesId}` });
    }

    const parsed = parseFredCsv(text, seriesId);
    if (!parsed.observations.length) {
      return res.status(404).json({ error: `No parseable observations found for ${seriesId}` });
    }
    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: `Failed to fetch ${seriesId}: ${err.message}` });
  }
});

app.post('/api/fetch-url', async (req, res) => {
  const targetUrl = String(req.body?.url || '').trim();
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    return res.status(400).json({ error: 'Only http/https URLs are supported' });
  }

  try {
    const response = await fetch(parsedUrl.toString(), {
      headers: { 'User-Agent': 'fred-clone-local/1.0' }
    });
    const text = await response.text();
    if (!response.ok) {
      return res.status(response.status).json({ error: `Upstream returned ${response.status}`, rawText: text.slice(0, 4000) });
    }
    res.json({ ok: true, rawText: text });
  } catch (err) {
    res.status(502).json({ error: `Fetch failed: ${err.message}`, rawText: '' });
  }
});

app.listen(PORT, () => {
  console.log(`FRED Clone running at http://localhost:${PORT}`);
});
