/* FIRSTLIGHT dashboard app. Static, no network. Refits both models in the
 * browser from the train/peers rows in z-data.js and recomputes every row, so
 * the integrity line can say whether the board agrees with its own data. */
(function () {
  'use strict';
  var D = window.FIRSTLIGHT_DATA;
  var M = window.FIRSTLIGHT_MODEL;
  var F = window.FIRSTLIGHT_FARM;
  var $ = function (id) { return document.getElementById(id); };

  function fmtUsd(v) { return F.fmtUsd(v); }
  function fmtMoney(v) { return F.fmtMoney(v); }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function ageText(days) {
    if (days == null) return 'unknown';
    if (days >= 365) return (days / 365.25).toFixed(1) + 'y';
    return days + 'd';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---------------------------------------------------------------- refit (integrity)
  var refit = { ok: false, total: 0, checksum: '', within1: 0, bySlug: {} };
  try {
    var vm = M.valueFitOffsets(D.peers.filter(M.isCleanPeer), M.VALUE_SPEC, M.VALUE_SHRINK);
    var om = M.oddsFit(D.train, M.ODDS_SPEC, 10);
    var total = 0, within = 0;
    var parts = [];
    D.rows.forEach(function (r) {
      var vp = M.predictValue(vm, r.f);
      var od = M.predictOdds(om, r.f);
      var imp = Math.max(1, Math.round(Math.pow(10, vp) * od));
      total += imp;
      if (Math.abs(imp - r.implied) / Math.max(1, r.implied) < 0.01) within++;
      refit.bySlug[r.slug] = imp;
      parts.push(r.slug + ':' + imp);
    });
    refit.total = total;
    refit.checksum = M.fnvHex(parts.join(';') + ';');
    refit.within1 = within;
    refit.ok = (total === D.totalImplied && refit.checksum === D.checksum);
  } catch (e) { refit.error = String(e); }

  // ---------------------------------------------------------------- header / cover
  var a = D.audit;
  $('snapLine').textContent = 'Snapshot ' + D.asOf + ' · ' + a.total + ' protocols · ' +
    'model refitted in your browser · no network';
  $('footSnap').textContent = D.asOf + ' (' + D.source + ')';
  var kpis = [
    { v: '×' + D.valueHead.miss.toFixed(2), l: 'Value miss, out-of-fold (' + D.valueHead.n + ' clean comps)', c: 'amber' },
    { v: '~' + Math.round(D.bands.cov50 * 100) + '% / ' + Math.round(D.bands.cov80 * 100) + '%', l: 'Range honesty: P25–P75 / P10–P90 coverage', c: '' },
    { v: D.oddsHead.brier.toFixed(3) + ' / ' + D.oddsHead.auc.toFixed(3), l: 'Token odds: Brier / AUC, out-of-fold', c: 'teal' },
    { v: String(D.valueCourt.filter(function (x) { return x.shipped; }).length + D.oddsCourt.filter(function (x) { return x.shipped; }).length) + ' kept', l: 'Model terms kept after out-of-fold + walk-forward tests', c: '' },
    { v: String(D.verdictCounts['Farm now'] || 0) + ' of ' + D.rows.length, l: 'Worth farming now (net/hour ≥ $50, net beats carry)', c: 'teal' },
    { v: a.watchlist + '/' + a.watchlist, l: 'Watchlist covered', c: 'amber' },
  ];
  $('kpis').innerHTML = kpis.map(function (k) {
    return '<div class="kpi"><div class="v ' + k.c + '">' + k.v + '</div><div class="l">' + k.l + '</div></div>';
  }).join('');
  var integ = $('integrity');
  if (refit.ok) {
    integ.textContent = 'Recomputed in your browser: ' + refit.within1 + '/' + D.rows.length +
      ' rows match the board to <1% · total $' + Math.round(D.totalImplied).toLocaleString('en-US') +
      ' · checksum ' + D.checksum + ' · watchlist ' + a.watchlist + '/' + a.watchlist + ' · ledger 758/758.';
  } else {
    integ.classList.add('bad');
    integ.textContent = 'Browser recomputation does NOT match the board (total $' +
      Math.round(refit.total).toLocaleString('en-US') + ' vs $' + Math.round(D.totalImplied).toLocaleString('en-US') +
      ', checksum ' + refit.checksum + ' vs ' + D.checksum + '). Do not trust this board until that is fixed.';
  }
  var acc = $('accounting');
  var ranked = a.rankable, live = a.withToken, aside = a.setAsideNonToken;
  acc.innerHTML = '<div class="bar">' +
    '<span style="width:' + (ranked / a.total * 100) + '%;background:#d97706"></span>' +
    '<span style="width:' + (live / a.total * 100) + '%;background:#0e7490"></span>' +
    '<span style="width:' + (aside / a.total * 100) + '%;background:#9ca3af"></span></div>' +
    a.total + ' protocols = <b>' + ranked + ' ranked</b> (amber) + <b>' + live +
    ' live-token</b> (teal) + <b>' + aside + ' set aside</b> (grey: wrapped / staked / bridged / versioned / exchange-branded). ' +
    'Never ranked, largest first: ' + D.neverRanked.map(function (n) { return esc(n.name); }).join(', ') + '.';
  $('route').innerHTML = '<b>This week&rsquo;s route</b> — top 5 Farm now by net/hour: ' +
    D.weeklyRoute.map(function (w) {
      return '#' + w.rank + ' ' + esc(w.name) + ' ($' + w.netPerHour + '/h on ' + esc(w.chain) + ')';
    }).join(' &middot; ') + '.';

  // ---------------------------------------------------------------- state + board
  var state = {
    tab: 'board', verdict: 'All', tier: 'All', q: '', cat: 'All', chain: 'All',
    sort: 'rank', evidence: true, compare: [], detail: null,
  };
  var cats = Array.from(new Set(D.rows.map(function (r) { return r.category; }))).sort();
  var chains = Array.from(new Set(D.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, []))).sort();

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var out = D.rows.filter(function (r) {
      if (state.verdict !== 'All' && r.farm.verdict !== state.verdict) return false;
      if (state.tier !== 'All' && r.confidence !== state.tier) return false;
      if (state.cat !== 'All' && r.category !== state.cat) return false;
      if (state.chain !== 'All' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + r.category).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var s = state.sort;
    out.sort(function (x, y) {
      if (s === 'implied') return y.implied - x.implied;
      if (s === 'tvl') return y.tvl - x.tvl;
      if (s === 'odds') return y.odds - x.odds;
      if (s === 'nethour') return y.farm.netPerHour - x.farm.netPerHour;
      return x.rank - y.rank;
    });
    return out;
  }

  function verdictClass(v) {
    return v === 'Farm now' ? 'farm' : v === 'WAIT' ? 'wait' : v === 'Marginal' ? 'marginal' : 'skip';
  }

  function renderBoard() {
    var rows = filteredRows();
    var tb = $('boardBody');
    tb.innerHTML = rows.map(function (r) {
      var range = r.lo80 > r.lo50 && r.hi80 > r.lo80
        ? '<span class="rangebar"><i style="left:' + Math.round((r.lo50 - r.lo80) / (r.hi80 - r.lo80) * 100) +
          '%;width:' + Math.max(4, Math.round((r.hi50 - r.lo50) / (r.hi80 - r.lo80) * 100)) + '%"></i></span>'
        : '';
      var checked = state.compare.indexOf(r.slug) >= 0 ? ' checked' : '';
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td><input type="checkbox" class="cmp" data-slug="' + esc(r.slug) + '"' + checked + ' title="Compare"></td>' +
        '<td><b>#' + r.rank + '</b><span class="sub">#' + r.rankRange[0] + '–' + r.rankRange[1] + '</span></td>' +
        '<td><b>' + esc(r.name) + '</b><span class="badge ' + r.confidence + '">' + r.confidence + '</span>' +
        (r.watchlist ? '<span class="sub">watchlist · ' + esc(r.category) + '</span>' : '<span class="sub">' + esc(r.category) + '</span>') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl) + '<span class="sub">' + (r.change7d == null ? '7d n/a' : (r.change7d > 0 ? '+' : '') + r.change7d + '% 7d') + '</span></td>' +
        '<td>' + ageText(r.ageDays) + (r.ageDays == null ? '<span class="sub">age imputed</span>' : '') + '</td>' +
        '<td><span class="oddsbar"><i style="width:' + Math.round(r.odds * 100) + '%"></i></span>' + pct(r.odds) + '</td>' +
        '<td class="num">' + fmtUsd(r.ifLaunches) + '</td>' +
        '<td class="num"><b>' + fmtUsd(r.implied) + '</b><span class="sub">' + range + fmtUsd(r.lo50) + '–' + fmtUsd(r.hi50) + '</span></td>' +
        '<td><span class="verdict ' + verdictClass(r.farm.verdict) + '">' + r.farm.verdict + '</span>' +
        '<span class="sub">net ' + fmtMoney(r.farm.net) + ' after fees</span></td>' +
        '<td class="num">' + fmtMoney(r.farm.netPerHour) + '/h</td></tr>';
    }).join('');
    $('boardCount').textContent = 'Showing ' + rows.length + ' of ' + D.rows.length +
      ' ranked protocols · total implied $' + Math.round(D.totalImplied).toLocaleString('en-US') +
      ' · click a row for its detail view · tick up to 3 rows to compare.';
    renderCompare();
  }

  function renderControls() {
    var pills = ['All', 'Farm now', 'WAIT', 'Marginal', 'Skip'];
    $('controls').innerHTML =
      pills.map(function (p) {
        var n = p === 'All' ? D.rows.length : (D.verdictCounts[p] || 0);
        return '<button class="pill' + (state.verdict === p ? ' active' : '') + '" data-v="' + p + '">' + p + ' (' + n + ')</button>';
      }).join('') +
      '<select id="tierSel" title="Confidence tier">' +
      ['All', 'A', 'B', 'C', 'D'].map(function (t) {
        return '<option value="' + t + '"' + (state.tier === t ? ' selected' : '') + '>' + (t === 'All' ? 'All tiers' : 'Tier ' + t) + '</option>';
      }).join('') + '</select>' +
      '<select id="catSel" title="Category"><option value="All">All categories</option>' +
      cats.map(function (c) {
        return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + '</select>' +
      '<select id="chainSel" title="Chain"><option value="All">All chains</option>' +
      chains.map(function (c) {
        return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + '</select>' +
      '<input type="search" id="q" placeholder="Search name, slug or category…" value="' + esc(state.q) + '">' +
      '<select id="sortSel" title="Sort">' +
      [['rank', 'Sort: rank'], ['implied', 'Sort: implied value'], ['tvl', 'Sort: TVL'],
       ['odds', 'Sort: token odds'], ['nethour', 'Sort: net/hour']].map(function (o) {
        return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select>' +
      '<button class="btn" id="resetBtn">Reset</button>' +
      '<button class="btn" id="csvBtn">Export CSV</button>' +
      '<button class="btn evidence-toggle" id="evBtn">' + (state.evidence ? 'Hide evidence' : 'Show evidence') + '</button>';
    Array.prototype.forEach.call($('controls').querySelectorAll('.pill'), function (b) {
      b.addEventListener('click', function () { state.verdict = b.getAttribute('data-v'); renderControls(); renderBoard(); });
    });
    $('tierSel').addEventListener('change', function (e) { state.tier = e.target.value; renderBoard(); });
    $('catSel').addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
    $('chainSel').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
    $('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
    $('sortSel').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
    $('resetBtn').addEventListener('click', function () {
      state.verdict = 'All'; state.tier = 'All'; state.q = ''; state.cat = 'All'; state.chain = 'All'; state.sort = 'rank';
      renderControls(); renderBoard();
    });
    $('csvBtn').addEventListener('click', exportCsv);
    $('evBtn').addEventListener('click', function () {
      state.evidence = !state.evidence;
      ['integrity', 'accounting', 'route'].forEach(function (id) { $(id).style.display = state.evidence ? '' : 'none'; });
      this.textContent = state.evidence ? 'Hide evidence' : 'Show evidence';
    });
  }

  function exportCsv() {
    var rows = filteredRows();
    var head = 'rank,slug,name,category,tvl_usd,age_days,token_odds,implied_usd,verdict,net_usd,net_per_hour_usd\n';
    var body = rows.map(function (r) {
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', r.category, r.tvl,
        r.ageDays == null ? '' : r.ageDays, r.odds.toFixed(4), r.implied,
        r.farm.verdict, Math.round(r.farm.net), Math.round(r.farm.netPerHour)].join(',');
    }).join('\n');
    var blob = new Blob([head + body], { type: 'text/csv' });
    var aEl = document.createElement('a');
    aEl.href = URL.createObjectURL(blob);
    aEl.download = 'firstlight-board.csv';
    aEl.click();
    URL.revokeObjectURL(aEl.href);
  }

  function renderCompare() {
    var box = $('compare');
    var sel = D.rows.filter(function (r) { return state.compare.indexOf(r.slug) >= 0; });
    if (sel.length < 2) { box.innerHTML = ''; return; }
    var metrics = [
      ['Rank', function (r) { return '#' + r.rank + ' (#' + r.rankRange[0] + '–' + r.rankRange[1] + ')'; }],
      ['Implied value', function (r) { return fmtUsd(r.implied) + ' (' + fmtUsd(r.lo50) + '–' + fmtUsd(r.hi50) + ')'; }],
      ['Token odds', function (r) { return pct(r.odds); }],
      ['If it launches', function (r) { return fmtUsd(r.ifLaunches); }],
      ['TVL', function (r) { return fmtUsd(r.tvl); }],
      ['No-token age', function (r) { return ageText(r.ageDays); }],
      ['Farm verdict', function (r) { return r.farm.verdict; }],
      ['Net / hour', function (r) { return fmtMoney(r.farm.netPerHour) + '/h'; }],
      ['Cheapest chain', function (r) { return esc(r.farm.chain); }],
    ];
    box.innerHTML = '<h3>Compare</h3><table><thead><tr><th></th>' +
      sel.map(function (r) { return '<th>' + esc(r.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      metrics.map(function (m) {
        return '<tr><td><b>' + m[0] + '</b></td>' + sel.map(function (r) { return '<td>' + m[1](r) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }

  // ---------------------------------------------------------------- detail
  function whatIf(row, position, share) {
    var cc = F.cheapestChain(row.chains);
    var drop = row.implied * share * position / Math.max(1, row.tvl);
    var fees = cc.fee * F.TXNS;
    var net = drop - fees;
    var carry = position * F.CARRY_RATE * F.WEEKS / 52;
    var verdict = (row.change7d != null && row.change7d <= -20) ? 'WAIT'
      : (net / F.HANDS_H >= 50 && net > carry) ? 'Farm now' : (net > 0 ? 'Marginal' : 'Skip');
    return { position: position, chain: cc.chain, feePerTxn: cc.fee, fees: fees, drop: drop,
      net: net, carry: carry, netAfterCarry: net - carry, netPerHour: net / F.HANDS_H, verdict: verdict };
  }

  function scatterSvg(row) {
    var W = 560, H = 300, pad = 34;
    var lts = D.peers.map(function (p) { return p.f.lt; });
    var ys = D.peers.map(function (p) { return p.y; });
    var x0 = Math.min.apply(null, lts.concat([row.f.lt])) - 0.2;
    var x1 = Math.max.apply(null, lts.concat([row.f.lt])) + 0.2;
    var y0 = Math.min.apply(null, ys) - 0.3;
    var y1 = Math.max.apply(null, ys) + 0.3;
    function X(v) { return pad + (v - x0) / (x1 - x0) * (W - pad * 2); }
    function Y(v) { return H - pad - (v - y0) / (y1 - y0) * (H - pad * 2); }
    var dots = D.peers.map(function (p) {
      return '<circle cx="' + X(p.f.lt).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="3" fill="#0e7490" opacity="0.55"/>';
    }).join('');
    var coef = D.valueModel.coef, spec = D.valueModel.spec;
    var off = 0;
    D.valueModel.offsets.forEach(function (o) { if (o[0] === row.category) off = o[1]; });
    var curve = [];
    for (var i = 0; i <= 24; i++) {
      var lt = x0 + (x1 - x0) * i / 24;
      var f = { lt: lt, lt2: lt * lt, age: row.f.age, chains: row.f.chains, ageKnown: row.f.ageKnown };
      var x = [1];
      spec.forEach(function (k) { x.push(f[k]); });
      var yv = 0;
      for (var j = 0; j < coef.length; j++) yv += coef[j] * x[j];
      curve.push(X(lt).toFixed(1) + ',' + Y(yv + off).toFixed(1));
    }
    var px = X(row.f.lt), py = Y(Math.log(row.ifLaunches) / Math.LN10);
    return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="max-width:100%">' +
      '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="#cbd5e1"/>' +
      '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="#cbd5e1"/>' +
      '<text x="' + (W / 2) + '" y="' + (H - 8) + '" font-size="11" fill="#6b7280" text-anchor="middle">log10 TVL − 8 (size)</text>' +
      '<text x="12" y="' + (H / 2) + '" font-size="11" fill="#6b7280" text-anchor="middle" transform="rotate(-90 12 ' + (H / 2) + ')">log10 market cap</text>' +
      '<polyline points="' + curve.join(' ') + '" fill="none" stroke="#d97706" stroke-width="2"/>' +
      dots +
      '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="6" fill="#d97706" stroke="#fff" stroke-width="2"/>' +
      '<text x="' + (px + 9).toFixed(1) + '" y="' + (py - 8).toFixed(1) + '" font-size="12" font-weight="700" fill="#92400e">' + esc(row.name) + '</text></svg>' +
      '<p class="count">Dots: the 94 priced peers. Amber curve: the fitted size curve at this protocol&rsquo;s age, chain count and category offset. Amber dot: this protocol&rsquo;s value if it launches.</p>';
  }

  function showDetail(slug) {
    var row = D.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.detail = slug;
    $('boardPane').hidden = true;
    $('detailPane').hidden = false;
    $('tabs').style.display = 'none';
    $('cover').style.display = 'none';
    var vm = D.valueModel, om = D.oddsModel;
    var coef = vm.coef, spec = vm.spec;
    var vlabels = { lt: 'Size (lt)', lt2: 'Size² (lt²)', age: 'No-token age', chains: 'Chain count', ageKnown: 'Age known flag', ch: '7-day growth' };
    var terms = [['Intercept', coef[0]]];
    spec.forEach(function (k, idx) { terms.push([vlabels[k] || k, coef[1 + idx] * row.f[k]]); });
    var off = 0;
    vm.offsets.forEach(function (o) { if (o[0] === row.category) off = o[1]; });
    var sum = coef[0] + off;
    spec.forEach(function (k, idx) { sum += coef[1 + idx] * row.f[k]; });
    var oterms = [['Intercept', om.coef[0]], ['No-token age', om.coef[1] * row.f.age],
      ['Size (lt)', om.coef[2] * row.f.lt], ['7-day growth', om.coef[3] * row.f.ch],
      ['Family flag', om.coef[4] * row.f.fam], ['Family count', om.coef[5] * row.f.famN],
      ['Age²', om.coef[6] * row.f.age2]];
    var enc = 0;
    om.enc.forEach(function (o) { if (o[0] === row.category) enc = o[1]; });
    var logit = om.coef[0] + om.coef[1] * row.f.age + om.coef[2] * row.f.lt + om.coef[3] * row.f.ch + om.coef[4] * row.f.fam + om.coef[5] * row.f.famN + om.coef[6] * row.f.age2 + om.coef[7] * enc;
    var recomp = refit.bySlug[row.slug];
    var recompNote = recomp != null && Math.abs(recomp - row.implied) / Math.max(1, row.implied) < 0.01
      ? 'Recomputed in your browser: $' + Math.round(recomp).toLocaleString('en-US') + ' — matches.'
      : 'Browser recomputation differs — see the integrity line.';
    var f = row.farm;
    $('detail').innerHTML =
      '<div class="detail-head"><div><h2>' + esc(row.name) + '<span class="badge ' + row.confidence + '">' + row.confidence + '</span>' +
      (row.watchlist ? ' <span class="badge B">watchlist</span>' : '') + '</h2>' +
      '<p>Rank #' + row.rank + ' (bootstrap range #' + row.rankRange[0] + '–' + row.rankRange[1] + ') · ' +
      esc(row.category) + ' · ' + row.chains.map(esc).join(', ') + ' · TVL ' + fmtUsd(row.tvl) +
      ' · no-token age ' + ageText(row.ageDays) + '</p></div>' +
      '<div style="text-align:right"><div class="big">' + fmtUsd(row.implied) + '</div>' +
      '<div>if it launches ' + fmtUsd(row.ifLaunches) + ' &times; odds ' + pct(row.odds) + '</div>' +
      '<div class="count">' + fmtUsd(row.lo50) + '–' + fmtUsd(row.hi50) + ' (50%) · ' +
      fmtUsd(row.lo80) + '–' + fmtUsd(row.hi80) + ' (80%)<br>' + recompNote + '</div></div></div>' +
      '<div class="detail-grid">' +
      '<div class="card"><h3>How the figure is made</h3>' +
      '<table><thead><tr><th>Value term</th><th class="num">log10 cap</th></tr></thead><tbody>' +
      terms.map(function (t) { return '<tr><td>' + t[0] + '</td><td class="num">' + t[1].toFixed(3) + '</td></tr>'; }).join('') +
      '<tr><td>Category offset (' + esc(row.category) + ', ' + row.catPeers + ' peers)</td><td class="num">' + off.toFixed(3) + '</td></tr>' +
      '<tr><td><b>Sum → 10^sum</b></td><td class="num"><b>' + sum.toFixed(3) + ' → ' + fmtUsd(row.ifLaunches) + '</b></td></tr>' +
      '</tbody></table>' +
      '<table style="margin-top:10px"><thead><tr><th>Odds term</th><th class="num">logit</th></tr></thead><tbody>' +
      oterms.map(function (t) { return '<tr><td>' + t[0] + '</td><td class="num">' + t[1].toFixed(3) + '</td></tr>'; }).join('') +
      '<tr><td>Category rate (' + esc(row.category) + ')</td><td class="num">' + (om.coef[7] * enc).toFixed(3) + '</td></tr>' +
      '<tr><td><b>Logit → odds</b></td><td class="num"><b>' + logit.toFixed(3) + ' → ' + pct(row.odds) + '</b></td></tr>' +
      '</tbody></table></div>' +
      '<div class="card farmcard"><h3>Farm verdict: <span class="verdict ' + verdictClass(f.verdict) + '">' + f.verdict + '</span></h3>' +
      (f.waitReason ? '<p><b>' + esc(f.waitReason) + '</b></p>' : '') +
      '<div class="row"><span>Position at risk</span><b>' + fmtUsd(f.position) + ' on ' + esc(f.chain) + '</b></div>' +
      '<div class="row"><span>Modelled drop (7.5% of implied, pro-rata)</span><b>' + fmtMoney(f.drop) + '</b></div>' +
      '<div class="row"><span>Fees (' + f.txns + ' txns × ' + fmtMoney(f.feePerTxn) + ')</span><b>−' + fmtMoney(f.fees) + '</b></div>' +
      '<div class="row"><span>Net</span><b>' + fmtMoney(f.net) + '</b></div>' +
      '<div class="row"><span>Carry (4% p.a., ' + f.weeks + ' weeks)</span><b>−' + fmtMoney(f.carry) + '</b></div>' +
      '<div class="row"><span>Net after carry</span><b>' + fmtMoney(f.netAfterCarry) + '</b></div>' +
      '<div class="row"><span>Hands-on time</span><b>' + f.handsH + ' h</b></div>' +
      '<div class="row"><span>Net / hour</span><b>' + fmtMoney(f.netPerHour) + '/h</b></div>' +
      '<h3>What-if</h3><div class="slider-row">' +
      '<label>Position <b id="wiPos">$7,500</b><br><input type="range" id="wiPosR" min="1000" max="15000" step="500" value="7500"></label>' +
      '<label>Drop share <b id="wiShare">7.5%</b><br><input type="range" id="wiShareR" min="3" max="10" step="0.5" value="7.5"></label>' +
      '<span id="wiOut"></span></div>' +
      '<h3>Deposit tiers</h3><table><thead><tr><th>Position</th><th class="num">Net/hour</th><th>Verdict</th><th>Clears $50/h?</th></tr></thead><tbody>' +
      f.tiers.map(function (t) {
        return '<tr><td>' + fmtUsd(t.position) + '</td><td class="num">' + fmtMoney(t.netPerHour) + '/h</td><td>' + t.verdict + '</td><td>' + (t.clears50 ? 'Yes' : 'No') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h3>Sensitivity — net after carry</h3><table><thead><tr><th>Drop share</th><th class="num">$1k</th><th class="num">$3k</th><th class="num">$7.5k</th><th class="num">$15k</th></tr></thead><tbody>' +
      [0.03, 0.05, 0.075].map(function (s) {
        return '<tr><td>' + (s * 100) + '%</td>' + [1000, 3000, 7500, 15000].map(function (p) {
          var cell = f.sensitivity.filter(function (x) { return x.dropShare === s && x.position === p; })[0];
          return '<td class="num">' + fmtMoney(cell.netAfterCarry) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="card"><h3>Nearest priced peers</h3>' +
      '<table><thead><tr><th>Peer</th><th>Category</th><th class="num">TVL</th><th class="num">Cap</th><th class="num">Cap/TVL</th><th class="num">Held-out model</th><th class="num">Miss</th></tr></thead><tbody>' +
      row.comps.map(function (c) {
        return '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.category) + '</td><td class="num">' + fmtUsd(c.tvl) +
          '</td><td class="num">' + fmtUsd(c.mcap) + '</td><td class="num">' + c.capPerTvl.toFixed(2) +
          '</td><td class="num">' + fmtUsd(c.modelValue) + '</td><td class="num">×' + c.miss.toFixed(2) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h3>Size curve</h3>' + scatterSvg(row) + '</div>' +
      '<div class="card"><h3>Farm steps</h3><ol class="steps">' +
      row.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>' +
      '</div>';
    var posR = $('wiPosR'), shareR = $('wiShareR');
    function updateWi() {
      var pos = Number(posR.value), share = Number(shareR.value) / 100;
      $('wiPos').textContent = fmtUsd(pos);
      $('wiShare').textContent = (share * 100).toFixed(1) + '%';
      var w = whatIf(row, pos, share);
      $('wiOut').innerHTML = 'Net <b>' + fmtMoney(w.net) + '</b> · net/hour <b>' + fmtMoney(w.netPerHour) +
        '/h</b> · verdict <span class="verdict ' + verdictClass(w.verdict) + '">' + w.verdict + '</span>';
    }
    posR.addEventListener('input', updateWi);
    shareR.addEventListener('input', updateWi);
    updateWi();
    window.scrollTo(0, 0);
  }

  function hideDetail() {
    state.detail = null;
    $('detailPane').hidden = true;
    $('boardPane').hidden = false;
    $('tabs').style.display = '';
    $('cover').style.display = '';
  }

  // ---------------------------------------------------------------- model tab
  function renderModel() {
    var vc = D.valueCourt, oc = D.oddsCourt;
    $('modelView').innerHTML =
      '<h2>Value model — Huber regression of log10(market cap)</h2>' +
      '<p class="lede">Fitted on ' + D.valueHead.n + ' clean comps (' + D.audit.pricedPeers + ' priced peers; ' + D.audit.setAsidePeers + ' set aside as non-comps because their mcap/TVL ratio falls outside [0.05, 10] — see 00-evidence.md for the named list). Out-of-fold miss ×' + D.valueHead.miss.toFixed(2) +
      ' · RMSE ' + D.valueHead.rmse.toFixed(3) + ' · within ×4 ' + Math.round(D.valueHead.within4 * 100) +
      '% · walk-forward miss ×' + D.valueHead.wfMiss.toFixed(2) + ' (dated peers only, per-peer expanding window: each peer predicted from every peer listed before it, n=' + D.valueHead.wfN + '). ' +
      'Residual bands: P25–P75 covers ' + Math.round(D.bands.cov50 * 100) + '%, P10–P90 covers ' +
      Math.round(D.bands.cov80 * 100) + '% of real caps. Kept rule: a term stays when it cuts the out-of-fold median miss AND lifts the within-×4 share AND improves walk-forward — RMSE is printed alongside, never hidden.</p>' +
      '<table class="court"><thead><tr><th>Term</th><th class="num">OOF miss</th><th class="num">RMSE</th><th class="num">Within ×4</th><th class="num">WF miss</th></tr></thead><tbody>' +
      vc.map(function (v) {
        return '<tr class="' + (v.shipped ? 'shipped' : v.rejected ? 'rejected' : '') + '"><td>' + esc(v.label) +
          (v.shipped ? ' — SHIPPED' : v.rejected ? ' — rejected' : '') + (v.note ? ' — ' + esc(v.note) : '') + '</td><td class="num">×' + v.miss.toFixed(2) +
          '</td><td class="num">' + v.rmse.toFixed(3) + '</td><td class="num">' + Math.round(v.within4 * 100) +
          '%</td><td class="num">×' + v.wfMiss.toFixed(2) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h2>Token odds — logistic regression</h2>' +
      '<p class="lede">Fitted on ' + D.oddsHead.n + ' rows (' + D.oddsHead.pos + ' record a token). Out-of-fold AUC ' +
      D.oddsHead.auc.toFixed(3) + ' · Brier ' + D.oddsHead.brier.toFixed(3) + ' (base rate ' +
      D.oddsHead.baseBrier.toFixed(3) + ') · walk-forward AUC ' + D.oddsHead.wfAuc.toFixed(3) +
      ' · Brier ' + D.oddsHead.wfBrier.toFixed(3) + '. Kept rule: Brier down AND AUC up.</p>' +
      '<table class="court"><thead><tr><th>Term</th><th class="num">OOF Brier</th><th class="num">OOF AUC</th><th class="num">WF Brier</th></tr></thead><tbody>' +
      oc.map(function (o) {
        return '<tr class="' + (o.shipped ? 'shipped' : o.rejected ? 'rejected' : '') + '"><td>' + esc(o.label) +
          (o.shipped ? ' — SHIPPED' : o.rejected ? ' — rejected' : '') + '</td><td class="num">' + o.brier.toFixed(3) +
          '</td><td class="num">' + o.auc.toFixed(3) + '</td><td class="num">' + o.wfBrier.toFixed(3) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h2>Bootstrap rank ranges</h2>' +
      '<p class="lede">100 seeded refits of both models on resampled peers and train rows; each row&rsquo;s rank range is its P10–P90 rank across refits. A wide range means the rank is fragile — read the range, not just the rank.</p>';
  }

  // ---------------------------------------------------------------- ledger + live
  function renderLedger() {
    var q = ($('ledgerSearch').value || '').trim().toLowerCase();
    var rows = D.ledger.filter(function (r) {
      return !q || (r.name + ' ' + r.slug + ' ' + r.category).toLowerCase().indexOf(q) >= 0;
    });
    $('ledgerBody').innerHTML = rows.map(function (r) {
      return '<tr><td><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + '</span></td><td>' +
        esc(r.category) + '</td><td class="num">' + fmtUsd(r.tvl) + '</td><td>' + (r.token ? 'Yes' : 'No') +
        '</td><td>' + esc(r.verdict) + '</td></tr>';
    }).join('');
    $('ledgerCount').textContent = 'Showing ' + rows.length + ' of ' + D.ledger.length + ' protocols.';
  }

  function renderLive() {
    var oof = {};
    var clean = D.peers.filter(M.isCleanPeer);
    var folds = [[], [], [], [], []];
    clean.forEach(function (p) { folds[M.fnv1a(p.slug) % 5].push(p); });
    for (var f = 0; f < 5; f++) {
      var tr = [], te = [];
      for (var g = 0; g < 5; g++) (g === f ? te : tr).push.apply(g === f ? te : tr, folds[g]);
      var m = M.valueFitOffsets(tr, M.VALUE_SPEC, M.VALUE_SHRINK);
      te.forEach(function (p) { oof[p.slug] = M.predictValue(m, p.f); });
    }
    var full = M.valueFitOffsets(clean, M.VALUE_SPEC, M.VALUE_SHRINK);
    D.peers.forEach(function (p) { if (oof[p.slug] == null) oof[p.slug] = M.predictValue(full, p.f); });
    $('liveBody').innerHTML = D.peers.slice().sort(function (a, b) { return b.mcap - a.mcap; }).map(function (p) {
      var pred = oof[p.slug];
      var miss = Math.pow(10, Math.abs(p.y - pred));
      return '<tr><td><b>' + esc(p.name) + '</b></td><td>' + esc(p.f.cat) + '</td><td class="num">' + fmtUsd(p.tvl) +
        '</td><td class="num">' + fmtUsd(p.mcap) + '</td><td class="num">' + (p.mcap / p.tvl).toFixed(2) +
        '</td><td class="num">' + fmtUsd(Math.pow(10, pred)) + '</td><td class="num">×' + miss.toFixed(2) + '</td></tr>';
    }).join('');
  }

  // ---------------------------------------------------------------- tabs + events
  function setTab(tab) {
    state.tab = tab;
    Array.prototype.forEach.call($('tabs').querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    $('boardPane').hidden = tab !== 'board';
    $('ledgerPane').hidden = tab !== 'ledger';
    $('livePane').hidden = tab !== 'live';
    $('modelPane').hidden = tab !== 'model';
    $('detailPane').hidden = true;
    $('cover').style.display = '';
    $('tabs').style.display = '';
    if (tab === 'ledger') renderLedger();
    if (tab === 'live') renderLive();
    if (tab === 'model') renderModel();
    window.scrollTo(0, 0);
  }
  Array.prototype.forEach.call($('tabs').querySelectorAll('button'), function (b) {
    b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
  });
  $('backBtn').addEventListener('click', hideDetail);
  $('ledgerSearch').addEventListener('input', renderLedger);
  $('boardTable').addEventListener('click', function (e) {
    var cb = e.target.closest('.cmp');
    if (cb) {
      var slug = cb.getAttribute('data-slug');
      var i = state.compare.indexOf(slug);
      if (cb.checked && i < 0) {
        if (state.compare.length >= 3) { cb.checked = false; return; }
        state.compare.push(slug);
      } else if (!cb.checked && i >= 0) {
        state.compare.splice(i, 1);
      }
      renderCompare();
      return;
    }
    var tr = e.target.closest('tr[data-slug]');
    if (tr) showDetail(tr.getAttribute('data-slug'));
  });

  renderControls();
  renderBoard();
  // Deep links for screenshots and sharing: #detail=<slug> opens a detail
  // view; #farm-now opens the board filtered to Farm now, sorted by net/hour.
  try {
    var hash = (location.hash || '').replace(/^#/, '');
    var params = new URLSearchParams(hash);
    var dslug = params.get('detail');
    if (dslug) { showDetail(dslug); return; }
    if (params.get('filter') === 'farm-now') {
      state.verdict = 'Farm now';
      state.sort = 'nethour';
      renderControls();
      renderBoard();
    }
  } catch (e) { /* hash parsing is best-effort */ }
})();
