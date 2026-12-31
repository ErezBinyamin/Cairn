function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let maxR = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[maxR][i])) maxR = r;
    }
    [M[i], M[maxR]] = [M[maxR], M[i]];
    const piv = M[i][i];
    if (!Number.isFinite(piv) || Math.abs(piv) < 1e-12) return null;
    for (let c = i; c <= n; c++) M[i][c] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = M[r][i];
      for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
    }
  }
  return M.map(r => r[n]);
}

function invertMatrix(A) {
  const n = A.length;
  const inv = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
  );
  const M = A.map(r => [...r]);

  for (let i = 0; i < n; i++) {
    let pivRow = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivRow][i])) pivRow = r;
    }
    [M[i], M[pivRow]] = [M[pivRow], M[i]];
    [inv[i], inv[pivRow]] = [inv[pivRow], inv[i]];
    const piv = M[i][i];
    if (!Number.isFinite(piv) || Math.abs(piv) < 1e-12) return null;
    for (let c = 0; c < n; c++) {
      M[i][c] /= piv;
      inv[i][c] /= piv;
    }
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = M[r][i];
      for (let c = 0; c < n; c++) {
        M[r][c] -= f * M[i][c];
        inv[r][c] -= f * inv[i][c];
      }
    }
  }
  return inv;
}

function multiplyMatrices(A, B) {
  const rows = A.length;
  const cols = B[0].length;
  const inner = B.length;
  return Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => {
      let sum = 0;
      for (let k = 0; k < inner; k++) sum += A[i][k] * B[k][j];
      return sum;
    })
  );
}

// Normal CDF & upper-tail approximations (good for large-sample econometric reporting)
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-0.5 * z * z);
  const p =
    d *
    t *
    (0.3193815 +
      t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z >= 0 ? 1 - p : p;
}

export function tTwoSidedPValue(tStat, df) {
  if (!Number.isFinite(tStat)) return NaN;
  if (df > 60) return 2 * (1 - normalCdf(Math.abs(tStat)));
  // Cornish-Fisher / regularized incomplete beta approximation via student-t CDF fallback
  const x = df / (df + tStat * tStat);
  const a = 0.5 * df;
  const b = 0.5;
  const bt =
    Math.exp(
      lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)
    ) / a;
  if (x < (a + 1) / (a + b + 2)) {
    return Math.min(1, Math.max(0, betacf(x, a, b) * bt));
  }
  return Math.min(1, Math.max(0, (1 - betacf(1 - x, b, a) * (Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + b * Math.log(1 - x) + a * Math.log(x)) / b))));
}

function lgamma(z) {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < c.length; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(x, a, b) {
  const MAXIT = 100;
  const EPS = 3e-7;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

export function sigStars(p) {
  if (!Number.isFinite(p)) return '';
  if (p < 0.001) return '***';
  if (p < 0.01) return '**';
  if (p < 0.05) return '*';
  if (p < 0.1) return '.';
  return '';
}

export function parseFormulaSpec(formulaStr) {
  const raw = String(formulaStr || '').trim();
  const tildeIdx = raw.indexOf('~');
  if (tildeIdx === -1) return null;
  const lhs = raw.slice(0, tildeIdx).trim();
  const rhs = raw.slice(tildeIdx + 1).trim();
  if (!lhs || !rhs) return null;
  const terms = rhs
    .split('+')
    .map(t => t.trim())
    .filter(Boolean);
  if (!terms.length) return null;
  return { lhs, terms };
}

function compileTerm(expr) {
  const compiled = window.math.compile(expr);
  return scope => {
    const v = compiled.evaluate(scope);
    return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
  };
}

export function fitLmModel({ name, formula, seriesMaps, hypothesesText = '' }) {
  const spec = parseFormulaSpec(formula);
  if (!spec) {
    return { name, formula, error: 'Use R-style formula syntax: y ~ x1 + log(x2) + x3' };
  }

  const evalY = compileTerm(spec.lhs);
  const termEvaluators = spec.terms.map(t => ({ term: t, fn: compileTerm(t) }));

  const allDates = Array.from(
    new Set(Array.from(seriesMaps.values()).flatMap(entry => Array.from(entry.map.keys())))
  ).sort();

  const X = [];
  const Y = [];
  for (const date of allDates) {
    const scope = {};
    for (const [k, entry] of seriesMaps.entries()) {
      const v = entry.map.get(date);
      if (Number.isFinite(v)) scope[k] = v;
    }
    let yVal = NaN;
    try {
      yVal = evalY(scope);
    } catch {
      continue;
    }
    if (!Number.isFinite(yVal)) continue;

    const row = [1];
    let valid = true;
    for (const te of termEvaluators) {
      let val = NaN;
      try {
        val = te.fn(scope);
      } catch {
        valid = false;
        break;
      }
      if (!Number.isFinite(val)) {
        valid = false;
        break;
      }
      row.push(val);
    }
    if (valid) {
      Y.push(yVal);
      X.push(row);
    }
  }

  const n = Y.length;
  const termNames = ['(Intercept)', ...spec.terms];
  const k = termNames.length;
  if (n <= k + 1) {
    return { name, formula, error: `Insufficient overlapping observations (n=${n}, k=${k}).` };
  }

  const Xt = X[0].map((_, j) => X.map(r => r[j]));
  const XtX = multiplyMatrices(Xt, X);
  const XtXInv = invertMatrix(XtX);
  if (!XtXInv) {
    return { name, formula, error: 'Singular design matrix (collinear terms).' };
  }

  const Xty = termNames.map((_, j) => X.reduce((s, r, i) => s + r[j] * Y[i], 0));
  const beta = solveLinearSystem(XtX, Xty);
  if (!beta) return { name, formula, error: 'Failed to solve OLS normal equations.' };

  const fitted = X.map(r => r.reduce((s, v, j) => s + v * beta[j], 0));
  const resid = Y.map((y, i) => y - fitted[i]);
  const yMean = Y.reduce((a, b) => a + b, 0) / n;

  const rss = resid.reduce((s, e) => s + e * e, 0);
  const tss = Y.reduce((s, y) => s + (y - yMean) ** 2, 0);
  const r2 = tss > 0 ? 1 - rss / tss : 0;
  const dfResid = n - k;
  const adjR2 = tss > 0 ? 1 - (rss / dfResid) / (tss / (n - 1)) : 0;
  const sigma2 = rss / dfResid;
  const rse = Math.sqrt(sigma2);

  const dfModel = Math.max(1, k - 1);
  const ess = Math.max(0, tss - rss);
  const fStat = (ess / dfModel) / (sigma2 || 1e-12);
  const fPValue = tTwoSidedPValue(Math.sqrt(Math.max(0, fStat)), dfResid);

  // Classical OLS SEs
  const olsSe = termNames.map((_, j) => Math.sqrt(Math.max(0, sigma2 * XtXInv[j][j])));

  // Heteroskedasticity-consistent covariance (HC1 / MacKinnon-White)
  const meat = Array.from({ length: k }, () => Array(k).fill(0));
  const hc1Scale = n / dfResid;
  for (let i = 0; i < n; i++) {
    const w = resid[i] * resid[i] * hc1Scale;
    for (let r = 0; r < k; r++) {
      for (let c = 0; c < k; c++) {
        meat[r][c] += X[i][r] * X[i][c] * w;
      }
    }
  }
  const vcovHc1 = multiplyMatrices(multiplyMatrices(XtXInv, meat), XtXInv);
  const robustSe = termNames.map((_, j) => Math.sqrt(Math.max(0, vcovHc1[j][j])));

  const coefficients = termNames.map((term, j) => {
    const estimate = beta[j];
    const se = olsSe[j];
    const tVal = se > 0 ? estimate / se : NaN;
    const pVal = tTwoSidedPValue(tVal, dfResid);

    const rSe = robustSe[j];
    const rTVal = rSe > 0 ? estimate / rSe : NaN;
    const rPVal = tTwoSidedPValue(rTVal, dfResid);

    return {
      term,
      estimate,
      se,
      tVal,
      pVal,
      stars: sigStars(pVal),
      ciLow: estimate - 1.96 * se,
      ciHigh: estimate + 1.96 * se,
      robustSe: rSe,
      robustTVal: rTVal,
      robustPVal: rPVal,
      robustStars: sigStars(rPVal),
      robustCiLow: estimate - 1.96 * rSe,
      robustCiHigh: estimate + 1.96 * rSe
    };
  });

  // Breusch-Pagan test: regress e^2 on X (including intercept)
  const e2 = resid.map(e => e * e);
  const e2Mean = e2.reduce((a, b) => a + b, 0) / n;
  const Xte2 = termNames.map((_, j) => X.reduce((s, r, i) => s + r[j] * e2[i], 0));
  const gamma = solveLinearSystem(XtX, Xte2);
  let bpStat = NaN;
  let bpPValue = NaN;
  if (gamma) {
    const essBp = X.reduce((s, r, i) => {
      const pred = r.reduce((acc, v, j) => acc + v * gamma[j], 0);
      return s + (pred - e2Mean) ** 2;
    }, 0);
    const tssBp = e2.reduce((s, v) => s + (v - e2Mean) ** 2, 0);
    const r2Bp = tssBp > 0 ? essBp / tssBp : 0;
    bpStat = n * r2Bp;
    bpPValue = tTwoSidedPValue(Math.sqrt(Math.max(0, bpStat)), dfModel);
  }

  // Joint Wald F-test (linearHypothesis) on comma/newline-separated restrictions like "log(a)=0, b=0"
  const hypothesis = parseLinearHypothesis(hypothesesText, termNames, beta, vcovHc1, dfResid);

  return {
    name,
    formula,
    n,
    k,
    dfResid,
    r2,
    adjR2,
    rse,
    fStat,
    fPValue,
    coefficients,
    bp: { stat: bpStat, pValue: bpPValue, df: dfModel },
    hypothesis
  };
}

function parseLinearHypothesis(text, termNames, beta, vcov, dfResid) {
  const specs = String(text || '')
    .split(/[\n,;]+/)
    .map(s => s.trim())
    .filter(Boolean);
  if (!specs.length) return null;

  const R = [];
  const q = [];
  for (const s of specs) {
    const m = s.match(/^(.+?)\s*=\s*([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/);
    if (!m) continue;
    const lhsTerm = m[1].trim();
    const rhsVal = Number(m[2]);
    const idx = termNames.findIndex(t => t === lhsTerm);
    if (idx === -1 || !Number.isFinite(rhsVal)) continue;
    const row = Array(termNames.length).fill(0);
    row[idx] = 1;
    R.push(row);
    q.push(rhsVal);
  }
  if (!R.length) return { error: 'No matching term=value restrictions found.' };

  const mCount = R.length;
  const rBetaMinusQ = R.map((row, i) => row.reduce((s, v, j) => s + v * beta[j], 0) - q[i]);
  const Rt = R[0].map((_, j) => R.map(r => r[j]));
  const RV = multiplyMatrices(R, vcov);
  const RVRt = multiplyMatrices(RV, Rt);
  const RVRtInv = invertMatrix(RVRt);
  if (!RVRtInv) return { error: 'Restriction covariance matrix is singular.' };

  const tmp = rBetaMinusQ.map((_, i) =>
    rBetaMinusQ.reduce((s, v, j) => s + v * RVRtInv[j][i], 0)
  );
  const wald = tmp.reduce((s, v, i) => s + v * rBetaMinusQ[i], 0);
  const fStat = wald / mCount;
  const pValue = tTwoSidedPValue(Math.sqrt(Math.max(0, fStat)), dfResid);

  return { restrictions: specs, df1: mCount, df2: dfResid, fStat, pValue };
}
