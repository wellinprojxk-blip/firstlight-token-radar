
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FIRSTLIGHT_MODEL = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var DAY_MS = 86400000;
  var FLOOR_DAYS = 1;

  function dot(a, b) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  function clip(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function mean(xs) {
    if (!xs.length) return 0;
    var s = 0;
    for (var i = 0; i < xs.length; i++) s += xs[i];
    return s / xs.length;
  }

  function median(xs) {
    return quantile(xs, 0.5);
  }

  function quantile(xs, q) {
    if (!xs.length) return 0;
    var a = xs.slice().sort(function (x, y) { return x - y; });
    if (a.length === 1) return a[0];
    var pos = (a.length - 1) * q;
    var lo = Math.floor(pos);
    var hi = Math.ceil(pos);
    if (lo === hi) return a[lo];
    return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  }

  function sigmoid(z) {
    if (z >= 0) return 1 / (1 + Math.exp(-z));
    var e = Math.exp(z);
    return e / (1 + e);
  }

  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function fnvHex(str) {
    return ('00000000' + fnv1a(str).toString(16)).slice(-8);
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function solve(A, b) {
    var n = b.length;
    var M = [];
    for (var i = 0; i < n; i++) M.push(A[i].slice().concat([b[i]]));
    for (var col = 0; col < n; col++) {
      var piv = col;
      for (var r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-12) M[piv][col] = 1e-12 * (M[piv][col] < 0 ? -1 : 1);
      if (piv !== col) { var tmp = M[piv]; M[piv] = M[col]; M[col] = tmp; }
      var p = M[col][col];
      for (var k = col; k <= n; k++) M[col][k] /= p;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === col) continue;
        var f = M[r2][col];
        if (f === 0) continue;
        for (var k2 = col; k2 <= n; k2++) M[r2][k2] -= f * M[col][k2];
      }
    }
    var x = [];
    for (var j = 0; j < n; j++) x.push(M[j][n]);
    return x;
  }

  function wls(X, y, w, lambda) {
    var p = X[0].length;
    var A = [], b = [];
    for (var i = 0; i < p; i++) { A.push(new Array(p).fill(0)); b.push(0); }
    for (var n = 0; n < X.length; n++) {
      var wn = w[n], xi = X[n], yn = y[n];
      for (var a = 0; a < p; a++) {
        var wa = wn * xi[a];
        b[a] += wa * yn;
        for (var c = 0; c < p; c++) A[a][c] += wa * xi[c];
      }
    }
    for (var d = 1; d < p; d++) A[d][d] += lambda;
    return solve(A, b);
  }

  function fitHuber(X, y, opts) {
    opts = opts || {};
    var lambda = opts.lambda === undefined ? 1 : opts.lambda;
    var k = opts.k === undefined ? 0.5 : opts.k;
    var n = X.length;
    var w = new Array(n).fill(1);
    var coef = wls(X, y, w, lambda);
    for (var it = 0; it < 60; it++) {
      var next = new Array(n);
      var maxDelta = 0;
      for (var i = 0; i < n; i++) {
        var r = y[i] - dot(X[i], coef);
        next[i] = Math.min(1, k / Math.max(Math.abs(r), 1e-9));
        var d2 = Math.abs(next[i] - w[i]);
        if (d2 > maxDelta) maxDelta = d2;
      }
      w = next;
      coef = wls(X, y, w, lambda);
      if (maxDelta < 1e-10) break;
    }
    return coef;
  }

  function fitLogistic(X, y, opts) {
    opts = opts || {};
    var lambda = opts.lambda === undefined ? 1 : opts.lambda;
    var p = X[0].length;
    var w = new Array(p).fill(0);
    for (var it = 0; it < 100; it++) {
      var grad = new Array(p).fill(0);
      var H = [];
      for (var a = 0; a < p; a++) H.push(new Array(p).fill(0));
      for (var n = 0; n < X.length; n++) {
        var xi = X[n];
        var pr = sigmoid(dot(w, xi));
        var g = pr - y[n];
        var s = Math.max(pr * (1 - pr), 1e-10);
        for (var a2 = 0; a2 < p; a2++) {
          grad[a2] += g * xi[a2];
          for (var c = 0; c < p; c++) H[a2][c] += s * xi[a2] * xi[c];
        }
      }
      for (var d = 1; d < p; d++) { H[d][d] += lambda; grad[d] += lambda * w[d]; }
      var step = solve(H, grad);
      var maxStep = 0;
      for (var k = 0; k < p; k++) {
        w[k] -= step[k];
        if (Math.abs(step[k]) > maxStep) maxStep = Math.abs(step[k]);
      }
      if (maxStep < 1e-10) break;
    }
    return w;
  }

  var WRAPPED_CATEGORIES = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];
  var WRAPPED_SET = new Set(WRAPPED_CATEGORIES);
  var VERSION_MARK = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  var WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
  var EXCHANGE_HEAD = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

  function hasToken(p) {
    return p.gecko_id != null || p.symbol != null;
  }

  function setAsideReason(p) {
    if (hasToken(p)) return 'token recorded';
    if (p.category != null && WRAPPED_SET.has(p.category)) return 'wrapped / staked / bridge / CEX';
    if (VERSION_MARK.test(p.name)) return 'version tail';
    if (WRAPPED_WORD.test(p.name)) return 'wrapped / exchange name';
    if (EXCHANGE_HEAD.test(p.name)) return 'wrapped / exchange name';
    return null;
  }

  function slugStem(slug) {
    return slug.replace(/-(v\d+(\.\d+)?|\d+(\.\d+)?)$/, '');
  }

  function familyToken(p, protocols, tokenSlugs) {
    var stem = slugStem(p.slug);
    var i;

    if (!hasToken(p)) {
      for (i = 0; i < protocols.length; i++) {
        var q = protocols[i];
        if (q.slug === p.slug || !hasToken(q)) continue;
        if (slugStem(q.slug) === stem) return 1;
      }
    }
    var a = p.slug;
    for (i = 0; i < tokenSlugs.length; i++) {
      var b = tokenSlugs[i];
      if (b === a || b.length < 4) continue;
      if (a.indexOf(b + '-') === 0 || b.indexOf(a + '-') === 0) return 1;
    }
    return 0;
  }

  function familyCount(p, protocols) {
    var stem = slugStem(p.slug);
    var n = 0;
    for (var i = 0; i < protocols.length; i++) {
      var q = protocols[i];
      if (q.slug === p.slug || !hasToken(q)) continue;
      if (slugStem(q.slug) === stem) n++;
    }
    return Math.min(n, 3) / 3;
  }

  // Parent token: a token-recorded protocol whose whole slug sits inside
  // this slug (fewer parts). A child of a tokenised parent is likelier to
  // record a token itself. 13 train rows have it, all positive.
  function parentToken(p, protocols) {
    var parts = slugStem(p.slug).split('-');
    if (parts.length < 2) return 0;
    for (var i = 0; i < protocols.length; i++) {
      var q = protocols[i];
      if (q.slug === p.slug || !hasToken(q)) continue;
      var qp = slugStem(q.slug).split('-');
      if (qp.length < parts.length && qp.every(function (t) { return parts.indexOf(t) >= 0; })) return 1;
    }
    return 0;
  }

  function asOfMs(asOf) {
    return Date.parse(asOf + 'T00:00:00Z');
  }

  function features(p, asOf) {
    var t = asOfMs(asOf);
    var ageDays = null;
    if (p.listed_at != null) {
      ageDays = Math.max(0, Math.round((t - Date.parse(p.listed_at + 'T00:00:00Z')) / DAY_MS));
    }
    var lt = Math.log(Math.max(1, p.tvl_usd)) / Math.LN10 - 8;
    var age = ageDays === null ? 1.5 : Math.min(ageDays / 365.25, 6);
    var ageKnown = ageDays === null ? 0 : 1;
    var ch = clip(p.change_7d == null ? 0 : p.change_7d, -40, 40) / 20;
    var chains = Math.log1p(Array.isArray(p.chains) ? p.chains.length : 0);
    var cat = p.category == null ? 'Uncategorised' : p.category;
    return {
      lt: lt,
      age: age,
      ageKnown: ageKnown,
      ch: ch,
      chains: chains,
      fam: 0,
      famN: 0,
      parent: 0,
      cat: cat,
      slugLen: p.slug.length / 20,
      age2: age * age,
      lt_age: lt * age,
      lt2: lt * lt,
    };
  }

  var CLEAN_RATIO_LO = 0.05;
  var CLEAN_RATIO_HI = 10;
  function isCleanPeer(p) {
    var tvl = p.tvl_usd != null ? p.tvl_usd : (p.tvl != null ? p.tvl : 0);
    var mcap = p.mcap_usd != null ? p.mcap_usd : (p.mcap != null ? p.mcap : 0);
    if (!tvl || !mcap) return false;
    var r = mcap / tvl;
    return r >= CLEAN_RATIO_LO && r <= CLEAN_RATIO_HI;
  }

  var VALUE_SPEC = ['lt', 'age', 'chains', 'ageKnown'];
  var VALUE_SHRINK = 20;
  var ODDS_SPEC = ['age', 'lt', 'ch', 'fam', 'famN', 'age2', 'parent'];
  var ODDS_SHRINK = 10;

  function sortedUniqueCats(rows) {
    var seen = new Map();
    for (var i = 0; i < rows.length; i++) seen.set(rows[i].f.cat, 1);
    return Array.from(seen.keys()).sort();
  }

  function valueDesign(f, spec, cats) {
    var x = [1];
    for (var j = 0; j < spec.length; j++) x.push(f[spec[j]]);
    for (var c = 0; c < cats.length; c++) x.push(f.cat === cats[c] ? 1 : 0);
    return x;
  }

  function valueFit(rows, spec, lambda, useCats) {
    spec = spec || VALUE_SPEC;
    lambda = lambda === undefined ? 3 : lambda;
    var cats = useCats === false ? [] : sortedUniqueCats(rows);
    var X = rows.map(function (r) { return valueDesign(r.f, spec, cats); });
    var y = rows.map(function (p) { return p.y; });
    var coef = fitHuber(X, y, { lambda: lambda });
    var catCoef = new Map();
    for (var c = 0; c < cats.length; c++) catCoef.set(cats[c], coef[1 + spec.length + c]);
    return { coef: coef, spec: spec, lambda: lambda, cats: cats, catCoef: catCoef, X: X, y: y };
  }

  function predictValue(model, f) {
    if (model.catCoef) return dot(model.coef, valueDesign(f, model.spec, model.cats));
    var x = [1];
    for (var j = 0; j < model.spec.length; j++) x.push(f[model.spec[j]]);
    var off = model.offsets.get(f.cat);
    return dot(model.coef, x) + (off === undefined ? 0 : off);
  }

  function categoryOffsets(rows, resid, shrink) {
    var sums = new Map(), counts = new Map();
    for (var i = 0; i < rows.length; i++) {
      var c = rows[i].f.cat;
      sums.set(c, (sums.get(c) || 0) + resid[i]);
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    var out = new Map();
    sums.forEach(function (s, c) {
      var n = counts.get(c);
      out.set(c, clip((s / n) * n / (n + shrink), -0.6, 0.6));
    });
    return out;
  }

  function valueFitOffsets(rows, spec, shrink) {
    var X = rows.map(function (r) {
      var x = [1];
      for (var j = 0; j < spec.length; j++) x.push(r.f[spec[j]]);
      return x;
    });
    var y = rows.map(function (p) { return p.y; });
    var coef = fitHuber(X, y, { lambda: 1 });
    var resid = rows.map(function (p, i) { return p.y - dot(coef, X[i]); });
    var offsets = categoryOffsets(rows, resid, shrink);
    return { coef: coef, spec: spec, shrink: shrink, offsets: offsets, X: X, y: y };
  }

  function categoryEncoder(rows, shrink) {
    var base = mean(rows.map(function (r) { return r.token; }));
    var pos = new Map(), total = new Map();
    for (var i = 0; i < rows.length; i++) {
      var c = rows[i].f.cat;
      pos.set(c, (pos.get(c) || 0) + rows[i].token);
      total.set(c, (total.get(c) || 0) + 1);
    }
    var enc = new Map();
    total.forEach(function (n, c) {
      var k = pos.get(c) || 0;
      enc.set(c, ((k + shrink * base) / (n + shrink) - base) * 2);
    });
    return { enc: enc, base: base };
  }

  function oddsMatrix(rows, spec, encoder) {
    var X = [];
    for (var i = 0; i < rows.length; i++) {
      var f = rows[i].f;
      var x = [1];
      for (var j = 0; j < spec.length; j++) x.push(f[spec[j]]);
      if (encoder) x.push(encoder.enc.get(f.cat) || 0);
      X.push(x);
    }
    return X;
  }

  function oddsFit(train, spec, shrink) {
    spec = spec || ODDS_SPEC;
    shrink = shrink === undefined ? ODDS_SHRINK : shrink;
    var encoder = shrink ? categoryEncoder(train, shrink) : null;
    var X = oddsMatrix(train, spec, encoder);
    var y = train.map(function (r) { return r.token; });
    var coef = fitLogistic(X, y);
    return { coef: coef, spec: spec, shrink: shrink, enc: encoder ? encoder.enc : null, base: mean(y), X: X, y: y };
  }

  function predictOdds(model, f) {
    var x = [1];
    for (var j = 0; j < model.spec.length; j++) x.push(f[model.spec[j]]);
    if (model.enc) x.push(model.enc.get(f.cat) || 0);
    return sigmoid(dot(model.coef, x));
  }

  return {
    DAY_MS: DAY_MS,
    WRAPPED_CATEGORIES: WRAPPED_CATEGORIES,
    VALUE_SPEC: VALUE_SPEC,
    VALUE_SHRINK: VALUE_SHRINK,
    ODDS_SPEC: ODDS_SPEC,
    ODDS_SHRINK: ODDS_SHRINK,
    CLEAN_RATIO_LO: CLEAN_RATIO_LO,
    CLEAN_RATIO_HI: CLEAN_RATIO_HI,
    mean: mean,
    median: median,
    asOfMs: asOfMs,
    isCleanPeer: isCleanPeer,
    hasToken: hasToken,
    setAsideReason: setAsideReason,
    familyToken: familyToken,
    familyCount: familyCount,
    parentToken: parentToken,
    features: features,
    quantile: quantile,
    fnv1a: fnv1a,
    fnvHex: fnvHex,
    mulberry32: mulberry32,
    fitHuber: fitHuber,
    fitLogistic: fitLogistic,
    valueFit: valueFit,
    valueFitOffsets: valueFitOffsets,
    predictValue: predictValue,
    oddsFit: oddsFit,
    predictOdds: predictOdds,
  };
});
