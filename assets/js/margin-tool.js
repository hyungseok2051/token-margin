/* TokenMargin — SaaS margin calculator page */
(function () {
  'use strict';

  function init() {
    var PD = window.PricingData;
    var CC = window.CalcCore;
    var UI = window.TM;
    if (!PD || !CC) return;

    var $ = UI.$;
    var $$ = UI.$$;
    var form = $('#margin-form');
    var platformSelect = $('#platform');
    var summary = $('#summary');
    var warnings = $('#warnings');
    var tbody = $('#breakdown-table tbody');
    var chart = $('#curve-chart');
    var curveNote = $('#curve-note');

    // ---------------------------------------------------------------- platform options
    platformSelect.innerHTML = PD.platforms.map(function (p) {
      var label = p.name;
      if (p.kind === 'merchant-of-record') label += ' — ' + p.percent + '% + $' + p.fixed.toFixed(2) + (p.monthly ? ', $' + p.monthly + '/mo' : '');
      else if (p.kind === 'payment-processor') label += ' — ' + p.percent + '% + $' + p.fixed.toFixed(2);
      else if (p.kind === 'marketplace') label += ' — ' + p.percent + '%';
      return '<option value="' + p.key + '">' + label + '</option>';
    }).join('');
    platformSelect.value = 'polar-starter';

    function platform() {
      return PD.getPlatform(platformSelect.value) || PD.platforms[0];
    }

    // ---------------------------------------------------------------- config
    function readConfig() {
      return {
        price: UI.readNumber($('#price'), 29, 0),
        billing: $('#billing').value,
        annualDiscountPct: UI.readNumber($('#annualDiscount'), 0, 0, 90),
        platform: platformSelect.value,
        intlSharePct: UI.readNumber($('#intlShare'), 0, 0, 100),
        refundPct: UI.readNumber($('#refundPct'), 0, 0, 100),
        llmPerPayer: UI.readNumber($('#llmPerPayer'), 0, 0),
        supportPerPayer: UI.readNumber($('#supportPerPayer'), 0, 0),
        freePerPayer: UI.readNumber($('#freePerPayer'), 0, 0),
        freeCostPerUser: UI.readNumber($('#freeCostPerUser'), 0, 0),
        infraMonthly: UI.readNumber($('#infraMonthly'), 0, 0),
        otherFixedMonthly: UI.readNumber($('#otherFixedMonthly'), 0, 0),
        subscribers: UI.readNumber($('#subscribers'), 0, 0),
        custom: {
          percent: UI.readNumber($('#customPercent'), 0, 0),
          fixed: UI.readNumber($('#customFixed'), 0, 0),
          monthly: UI.readNumber($('#customMonthly'), 0, 0),
          intlPct: UI.readNumber($('#customIntl'), 0, 0)
        }
      };
    }

    function syncVisibility() {
      var p = platform();
      $('#discount-field').classList.toggle('hidden', $('#billing').value !== 'annual');
      $('#custom-fields').classList.toggle('hidden', p.key !== 'custom');
      var showIntl = p.key === 'custom' || (p.intlPct || 0) > 0;
      $('#intl-field').classList.toggle('hidden', !showIntl);
      $('#platform-note').textContent = p.note || '';
    }

    // ---------------------------------------------------------------- render
    function tile(label, value, sub, cls, valueClass) {
      return '<div class="result-tile' + (cls ? ' ' + cls : '') + '">' +
        '<div class="result-label">' + label + '</div>' +
        '<div class="result-value' + (valueClass ? ' ' + valueClass : '') + '">' + value + '</div>' +
        '<div class="result-sub">' + sub + '</div></div>';
    }

    function money(value) {
      return CC.formatUSD(value);
    }

    function signedMoney(value) {
      return (value > 0 ? '+' : value < 0 ? '−' : '') + CC.formatUSD(Math.abs(value));
    }

    function render() {
      syncVisibility();
      var cfg = readConfig();
      var m = CC.margin(cfg);
      $('#discountOut').textContent = cfg.annualDiscountPct + '%';
      $('#intlOut').textContent = cfg.intlSharePct + '%';

      var marginClass = m.grossMarginPct >= 70 ? 'good' : m.grossMarginPct >= 40 ? '' : 'bad';
      var profitClass = m.monthlyProfit >= 0 ? 'good' : 'bad';
      var breakevenLabel = m.breakevenSubscribers === null ? 'Never' : CC.formatNumber(m.breakevenSubscribers);
      var breakevenSub = m.breakevenSubscribers === null
        ? 'contribution per customer is ' + money(m.contributionPerPayer)
        : 'to cover ' + money(m.fixedMonthly) + ' of fixed costs';

      summary.innerHTML =
        tile('Gross margin', CC.formatPercent(m.grossMarginPct), 'after fees, refunds and AI cost', 'primary', marginClass) +
        tile('Break-even subscribers', breakevenLabel, breakevenSub) +
        tile('Monthly profit at ' + CC.formatNumber(cfg.subscribers), signedMoney(m.monthlyProfit),
          'net revenue ' + money(m.netMrr) + '/mo', '', profitClass) +
        tile('Price for break-even', m.breakevenPriceAtTarget === null ? '—' : money(m.breakevenPriceAtTarget),
          'at ' + CC.formatNumber(cfg.subscribers) + ' subscribers');

      // ------------------------------------------------------------ warnings
      var notes = [];
      if (m.contributionPerPayer <= 0) {
        notes.push(['bad', '<strong>Each customer loses ' + money(Math.abs(m.contributionPerPayer)) +
          ' a month.</strong> No subscriber count reaches break-even at this price. Raise the price, cut inference cost, or drop the free tier.']);
      } else if (m.breakevenSubscribers !== null && cfg.subscribers < m.breakevenSubscribers) {
        notes.push(['warn', 'At ' + CC.formatNumber(cfg.subscribers) + ' subscribers you are ' +
          money(Math.abs(m.monthlyProfit)) + ' short each month. You need ' + CC.formatNumber(m.breakevenSubscribers) + ' to break even.']);
      }
      if (m.breakevenPriceAtTarget !== null && m.breakevenPriceAtTarget > cfg.price) {
        notes.push(['warn', 'To break even at ' + CC.formatNumber(cfg.subscribers) + ' subscribers the plan would need to cost ' +
          money(m.breakevenPriceAtTarget) + ' instead of ' + money(cfg.price) + '.']);
      }

      if (platformSelect.value === 'polar-starter') {
        var proCfg = Object.assign({}, cfg, { platform: 'polar-pro' });
        var pro = CC.margin(proCfg);
        var saving = (m.platformFeePerPayer - pro.platformFeePerPayer) * cfg.subscribers - pro.platformMonthlyFee;
        if (saving > 0) {
          notes.push(['good', 'At ' + money(m.mrr) + ' of monthly sales, <strong>Polar Pro</strong> would cost ' +
            money(saving) + ' less per month than Starter, including its $20 subscription.']);
        }
      }
      if (platformSelect.value === 'rapidapi') {
        notes.push(['', 'RapidAPI pays out about a month after the month ends, and the 2% PayPal payout fee is capped at $20 — the calculator applies that cap to your whole payout, not per customer.']);
      }
      if (cfg.billing === 'annual') {
        var monthlyCfg = Object.assign({}, cfg, { billing: 'monthly' });
        var monthly = CC.margin(monthlyCfg);
        var gain = m.contributionPerPayer - monthly.contributionPerPayer;
        if (gain > 0) {
          notes.push(['good', 'Charging annually adds ' + money(gain) + ' of contribution per customer per month, because the fixed card fee is charged once a year instead of twelve times.']);
        }
      }
      warnings.innerHTML = notes.map(function (n) {
        return '<div class="callout ' + n[0] + '"><p>' + n[1] + '</p></div>';
      }).join('');

      // ------------------------------------------------------------ breakdown
      var priceBase = m.effectiveMonthlyPrice || 1;
      function row(label, value, pctClass, strong) {
        var pct = priceBase ? (value / priceBase * 100) : 0;
        return '<tr' + (strong ? ' class="best"' : '') + '><th scope="row">' + label + '</th>' +
          '<td class="num">' + money(value) + '</td>' +
          '<td class="num">' + (pct >= 0 ? '' : '−') + Math.abs(pct).toFixed(1) + '%</td></tr>';
      }
      var rows = [
        row('List price (monthly equivalent)', m.effectiveMonthlyPrice),
        row('Payment &amp; platform fees', -m.platformFeePerPayer),
        row('Refunds (' + cfg.refundPct + '%)', -m.refundLoss),
        row('Net revenue', m.netRevenuePerPayer),
        row('AI inference', -m.llmPerPayer),
        row('Support', -m.supportPerPayer),
        row('Free-tier usage (' + CC.formatNumber(m.freePerPayer, 1) + ' free users)', -m.freePerPayer * m.freeCostPerUser),
        row('Contribution per customer', m.contributionPerPayer, '', true)
      ];
      tbody.innerHTML = rows.join('');

      renderCurve(cfg, m);
      updateUrl(cfg);
    }

    // ---------------------------------------------------------------- chart
    function renderCurve(cfg, m) {
      var data = CC.subscriberCurve(cfg, 28);
      var series = data.series;
      if (!series.length) { chart.innerHTML = ''; return; }

      var w = 640, h = 280;
      var pad = { l: 64, r: 18, t: 18, b: 38 };
      var xs = series.map(function (d) { return d.subscribers; });
      var ys = series.map(function (d) { return d.profit; });
      var minY = Math.min.apply(null, ys.concat([0]));
      var maxY = Math.max.apply(null, ys.concat([0]));
      if (maxY === minY) { maxY = minY + 1; }
      var span = maxY - minY;
      minY -= span * 0.08;
      maxY += span * 0.08;

      function X(v) { return pad.l + (v - xs[0]) / (xs[xs.length - 1] - xs[0] || 1) * (w - pad.l - pad.r); }
      function Y(v) { return pad.t + (maxY - v) / (maxY - minY) * (h - pad.t - pad.b); }

      var path = series.map(function (d, i) {
        return (i ? 'L' : 'M') + X(d.subscribers).toFixed(1) + ' ' + Y(d.profit).toFixed(1);
      }).join(' ');

      var gridlines = '';
      [0, 0.5, 1].forEach(function (t) {
        var value = minY + (maxY - minY) * t;
        gridlines += '<line x1="' + pad.l + '" y1="' + Y(value).toFixed(1) + '" x2="' + (w - pad.r) + '" y2="' + Y(value).toFixed(1) +
          '" stroke="var(--border)" stroke-width="1"/>' +
          '<text x="' + (pad.l - 8) + '" y="' + (Y(value) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="var(--muted)">' +
          shortMoney(value) + '</text>';
      });

      var zeroY = Y(0).toFixed(1);
      var marks = '<line x1="' + pad.l + '" y1="' + zeroY + '" x2="' + (w - pad.r) + '" y2="' + zeroY +
        '" stroke="var(--border-strong)" stroke-dasharray="4 4"/>';

      var labels = '';
      if (m.breakevenSubscribers !== null && m.breakevenSubscribers <= xs[xs.length - 1]) {
        labels += '<line x1="' + X(m.breakevenSubscribers).toFixed(1) + '" y1="' + pad.t + '" x2="' + X(m.breakevenSubscribers).toFixed(1) +
          '" y2="' + (h - pad.b) + '" stroke="var(--good)" stroke-width="2" stroke-dasharray="5 4"/>' +
          '<text x="' + (X(m.breakevenSubscribers) + 6).toFixed(1) + '" y="' + (pad.t + 14) + '" font-size="11" fill="var(--good)">break-even ' +
          CC.formatNumber(m.breakevenSubscribers) + '</text>';
      }
      if (cfg.subscribers > 0 && cfg.subscribers <= xs[xs.length - 1]) {
        labels += '<line x1="' + X(cfg.subscribers).toFixed(1) + '" y1="' + pad.t + '" x2="' + X(cfg.subscribers).toFixed(1) +
          '" y2="' + (h - pad.b) + '" stroke="var(--muted)" stroke-width="1"/>';
      }

      chart.innerHTML =
        '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' +
        'Monthly profit from ' + CC.formatNumber(series[0].subscribers) + ' to ' + CC.formatNumber(series[series.length - 1].subscribers) +
        ' subscribers, from ' + shortMoney(minY) + ' to ' + shortMoney(maxY) +
        (m.breakevenSubscribers !== null ? ', breaking even at ' + CC.formatNumber(m.breakevenSubscribers) : ', never breaking even') + '">' +
        gridlines + marks + labels +
        '<path d="' + path + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>' +
        '<circle cx="' + X(xs[0]) + '" cy="' + Y(ys[0]) + '" r="3" fill="var(--accent)"/>' +
        '<text x="' + (w - pad.r) + '" y="' + (h - 10) + '" text-anchor="end" font-size="11" fill="var(--muted)">' +
        CC.formatNumber(xs[xs.length - 1]) + ' subscribers</text>' +
        '</svg>';

      curveNote.textContent = m.breakevenSubscribers === null
        ? 'At this price and cost structure the line never crosses zero: every extra customer adds a loss.'
        : 'Break-even lands at ' + CC.formatNumber(m.breakevenSubscribers) + ' subscribers. At ' +
          CC.formatNumber(cfg.subscribers) + ' you would make ' + signedMoney(m.monthlyProfit) + ' a month.';
    }

    function shortMoney(value) {
      var abs = Math.abs(value);
      var sign = value < 0 ? '−' : '';
      if (abs >= 1000000) return sign + '$' + (abs / 1000000).toFixed(1) + 'M';
      if (abs >= 1000) return sign + '$' + (abs / 1000).toFixed(abs >= 10000 ? 0 : 1) + 'k';
      return sign + '$' + abs.toFixed(0);
    }

    // ---------------------------------------------------------------- URL state
    var lastUrl = '';

    function updateUrl(cfg) {
      var params = new URLSearchParams();
      params.set('p', String(cfg.price));
      if (cfg.billing === 'annual') { params.set('billing', 'annual'); params.set('d', String(cfg.annualDiscountPct)); }
      params.set('plat', cfg.platform);
      params.set('s', String(cfg.subscribers));
      params.set('llm', String(cfg.llmPerPayer));
      ['intlShare:il', 'refundPct:rf', 'supportPerPayer:su', 'freePerPayer:fr', 'freeCostPerUser:fc',
        'infraMonthly:inf', 'otherFixedMonthly:oth'].forEach(function (pair) {
        var parts = pair.split(':');
        params.set(parts[1], String(cfg[parts[0]]));
      });
      var url = location.pathname + '?' + params.toString();
      if (url !== lastUrl && location.protocol !== 'file:') {
        history.replaceState(null, '', url);
        lastUrl = url;
      }
    }

    function applyUrl() {
      var params = new URLSearchParams(location.search);
      function setNumber(el, key) {
        if (!params.has(key)) return;
        var value = Number(params.get(key));
        if (isFinite(value) && value >= 0) el.value = String(value);
      }
      if (params.has('p')) setNumber($('#price'), 'p');
      if (params.get('billing') === 'annual') {
        $('#billing').value = 'annual';
        setNumber($('#annualDiscount'), 'd');
      }
      if (params.has('plat') && PD.getPlatform(params.get('plat'))) platformSelect.value = params.get('plat');
      setNumber($('#subscribers'), 's');
      setNumber($('#llmPerPayer'), 'llm');
      setNumber($('#intlShare'), 'il');
      setNumber($('#refundPct'), 'rf');
      setNumber($('#supportPerPayer'), 'su');
      setNumber($('#freePerPayer'), 'fr');
      setNumber($('#freeCostPerUser'), 'fc');
      setNumber($('#infraMonthly'), 'inf');
      setNumber($('#otherFixedMonthly'), 'oth');
    }

    // ---------------------------------------------------------------- events
    form.addEventListener('input', render);
    form.addEventListener('change', render);
    form.addEventListener('submit', function (event) { event.preventDefault(); });

    $$('[data-preset]').forEach(function (button) {
      button.addEventListener('click', function () {
        var presets = {
          indie: { price: 9, llm: 0.6, support: 0.3, free: 6, freeCost: 0.05, infra: 0, other: 10, subs: 100, platform: 'polar-starter', intl: 20 },
          prosumer: { price: 29, llm: 1.8, support: 0.5, free: 4, freeCost: 0.15, infra: 20, other: 20, subs: 100, platform: 'polar-starter', intl: 20 },
          b2b: { price: 99, llm: 4.5, support: 3, free: 2, freeCost: 0.5, infra: 80, other: 50, subs: 50, platform: 'polar-pro', intl: 15 },
          market: { price: 49, llm: 2.5, support: 0.5, free: 1, freeCost: 0.1, infra: 15, other: 10, subs: 100, platform: 'rapidapi', intl: 0 }
        };
        var p = presets[button.getAttribute('data-preset')];
        if (!p) return;
        $('#price').value = p.price;
        $('#llmPerPayer').value = p.llm;
        $('#supportPerPayer').value = p.support;
        $('#freePerPayer').value = p.free;
        $('#freeCostPerUser').value = p.freeCost;
        $('#infraMonthly').value = p.infra;
        $('#otherFixedMonthly').value = p.other;
        $('#subscribers').value = p.subs;
        $('#intlShare').value = p.intl;
        platformSelect.value = p.platform;
        $('#billing').value = 'monthly';
        $$('[data-preset]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        button.setAttribute('aria-pressed', 'true');
        render();
      });
    });

    $('#share-btn').addEventListener('click', function () {
      var url = location.origin + location.pathname + location.search;
      UI.copyText(url).then(function () {
        $('#share-status').textContent = 'Link copied.';
        setTimeout(function () { $('#share-status').textContent = ''; }, 4000);
      }).catch(function () {
        $('#share-status').textContent = 'Copy failed — select the address bar instead.';
      });
    });

    applyUrl();
    $$('[data-preset]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-preset') === 'prosumer' ? 'true' : 'false');
    });
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
