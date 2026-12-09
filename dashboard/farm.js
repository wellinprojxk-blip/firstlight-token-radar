/* FIRSTLIGHT — farm economics.
 * Loaded by the dashboard (window.FIRSTLIGHT_FARM) and required by main.ts
 * (module.exports). Pure maths, no clock, no network, deterministic.
 *
 * The snapshot records no points programme, so none is invented: steps tell
 * the reader to check the protocol's own page. The modelled drop is an
 * assumption (7.5% of implied value, pro-rata by position/TVL) and is
 * labelled wherever it is used.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FIRSTLIGHT_FARM = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var POSITION = 7500;
  var DROP_SHARE = 0.075;
  var WEEKS = 12;
  var HANDS_H = 2.75;
  var TXNS = 17;
  var CARRY_RATE = 0.04;
  var TIERS = [1000, 3000, 7500, 15000];
  var SHARES = [0.03, 0.05, 0.075];

  // Cheapest-chain fee per transaction, USD. Unknown chain: 0.6.
  var FEES = {
    'Ethereum': 3, 'Solana': 0.25, 'Base': 0.4, 'Arbitrum': 0.4,
    'Optimism': 0.4, 'Polygon': 0.1, 'BNB': 0.3, 'Avalanche': 0.5,
    'Monad': 0.2, 'Hyperliquid': 0.5, 'Sui': 0.1, 'Aptos': 0.1,
    'Berachain': 0.2, 'Sonic': 0.1, 'Sei': 0.1, 'Tron': 1,
    'Bitcoin': 2, 'Bittensor': 0.5,
  };

  function feeOf(chain) {
    return FEES.hasOwnProperty(chain) ? FEES[chain] : 0.6;
  }

  function cheapestChain(chains) {
    var best = null, bestFee = Infinity;
    var list = Array.isArray(chains) && chains.length ? chains : ['Ethereum'];
    for (var i = 0; i < list.length; i++) {
      var f = feeOf(list[i]);
      if (f < bestFee) { bestFee = f; best = list[i]; }
    }
    return { chain: best, fee: bestFee };
  }

  function fmtUsd(v) {
    if (v == null || isNaN(v)) return '$0';
    var a = Math.abs(v);
    var s;
    if (a >= 1000000) s = '$' + (v / 1000000).toFixed(1) + 'M';
    else if (a >= 1000) s = '$' + (v / 1000).toFixed(1) + 'k';
    else if (a >= 100) s = '$' + Math.round(v);
    else s = '$' + v.toFixed(2);
    return s;
  }

  function fmtMoney(v) {
    var neg = v < 0;
    var a = Math.abs(v);
    var s = a >= 100 ? '$' + Math.round(a).toLocaleString('en-US') : '$' + a.toFixed(2);
    return neg ? '-' + s : s;
  }

  // One honest line per category: the protocol's own main action. Never
  // invents a points programme the snapshot does not record.
  function categoryAction(cat) {
    var map = {
      'Dexs': 'add liquidity to the pool the protocol lists first',
      'Lending': 'deposit the asset it lends against',
      'Derivatives': 'open the position type it routes first',
      'RWA': 'hold the tokenised asset it issues',
      'Yield': 'deposit into the vault it lists first',
      'Yield Aggregator': 'deposit into the vault it lists first',
      'CDP': 'mint against the collateral it accepts',
      'Basis Trading': 'open the basis position it routes first',
      'Options': 'open the option position it lists first',
      'Perps': 'open the perpetual position it routes first',
      'Prediction Market': 'take the position its market lists first',
      'NFT Marketplace': 'list or buy through its own marketplace',
      'Gaming': 'play through its own client, on its own terms',
      'Social': 'use the feature its own docs describe first',
    };
    return map[cat] || 'use the main action its own docs describe first';
  }

  function economics(row, impliedRaw, position) {
    position = position === undefined ? POSITION : position;
    var cc = cheapestChain(row.chains);
    var drop = impliedRaw * DROP_SHARE * position / Math.max(1, row.tvl);
    var fees = cc.fee * TXNS;
    var net = drop - fees;
    var carry = position * CARRY_RATE * WEEKS / 52;
    var netAfterCarry = net - carry;
    var netPerHour = net / HANDS_H;
    var verdict, waitReason = null;
    if (row.change7d != null && row.change7d <= -20) {
      verdict = 'WAIT';
      waitReason = 'TVL fell ' + row.change7d + '% in the last 7 days — wait a week and re-check; do not enter into a slide.';
    } else if (netPerHour >= 50 && net > carry) {
      verdict = 'Farm now';
    } else if (net > 0) {
      verdict = 'Marginal';
    } else {
      verdict = 'Skip';
    }
    return {
      position: position,
      chain: cc.chain,
      feePerTxn: cc.fee,
      txns: TXNS,
      fees: fees,
      drop: drop,
      net: net,
      carry: carry,
      netAfterCarry: netAfterCarry,
      handsH: HANDS_H,
      netPerHour: netPerHour,
      verdict: verdict,
      waitReason: waitReason,
      weeks: WEEKS,
      dropShare: DROP_SHARE,
    };
  }

  function tiers(row) {
    return TIERS.map(function (pos) {
      var e = economics(row, row.impliedRaw, pos);
      return {
        position: pos,
        net: e.net,
        netAfterCarry: e.netAfterCarry,
        netPerHour: e.netPerHour,
        verdict: e.verdict,
        clears50: e.netPerHour >= 50 && e.net > e.carry,
      };
    });
  }

  function sensitivity(row) {
    var out = [];
    for (var i = 0; i < SHARES.length; i++) {
      for (var j = 0; j < TIERS.length; j++) {
        var pos = TIERS[j];
        var cc = cheapestChain(row.chains);
        var drop = row.impliedRaw * SHARES[i] * pos / Math.max(1, row.tvl);
        var net = drop - cc.fee * TXNS;
        var carry = pos * CARRY_RATE * WEEKS / 52;
        out.push({
          dropShare: SHARES[i],
          position: pos,
          net: net,
          netAfterCarry: net - carry,
          netPerHour: net / HANDS_H,
        });
      }
    }
    return out;
  }

  function steps(row, farm) {
    var out = [];
    var chain = farm.chain;
    var pos = fmtUsd(farm.position);
    if (farm.verdict === 'WAIT') {
      out.push('WAIT — do not enter this week: ' + farm.waitReason + ' Enter only once the 7-day change is back above -20%.');
    }
    out.push('Day 1 — fresh wallet on ' + chain + ' (the cheapest chain this protocol runs on). Keep this wallet separate from your main funds; it holds this farm only.');
    out.push('Verify the protocol on its DefiLlama page (' + row.slug + ') and its official app, using only links the protocol itself publishes. Never trust a link from a DM or a search ad.');
    out.push('Fund the position: ' + pos + ' plus a gas buffer on ' + chain + '. Keep the buffer separate so a fee spike never touches the position.');
    out.push('Enter at plan size: ' + categoryAction(row.category) + '. Do it once, at the full plan size, from the fresh wallet.');
    out.push('Weekly x' + WEEKS + ' — one qualifying action a week, same wallet, and log the date. Consistency is the whole edge; a single week is worth nothing on its own.');
    if (row.tvl >= 500000000) {
      out.push('Big-TVL note: this protocol is already large (' + fmtUsd(row.tvl) + ' TVL), so the modelled drop per dollar is small — consistency beats size here; do not chase it with a bigger position.');
    }
    if (row.ageDays != null && row.ageDays >= 730) {
      var yrs = (row.ageDays / 365.25).toFixed(1);
      out.push('Old-protocol note: it has run ' + yrs + ' years without a token, so check its own points page before you farm. Claim only through its own links, and never pay anyone to claim.');
    }
    out.push('Exit trigger: stop adding if TVL falls 20% from the snapshot TVL (' + fmtUsd(row.tvl) + '). Unwind in reverse order in week ' + WEEKS + '.');
    return out;
  }

  return {
    POSITION: POSITION,
    DROP_SHARE: DROP_SHARE,
    WEEKS: WEEKS,
    HANDS_H: HANDS_H,
    TXNS: TXNS,
    CARRY_RATE: CARRY_RATE,
    TIERS: TIERS,
    SHARES: SHARES,
    feeOf: feeOf,
    cheapestChain: cheapestChain,
    fmtUsd: fmtUsd,
    fmtMoney: fmtMoney,
    economics: economics,
    tiers: tiers,
    sensitivity: sensitivity,
    steps: steps,
  };
});
