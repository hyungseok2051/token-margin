/* TokenMargin — token-to-margin (per-customer) calculator page */
(function () {
  'use strict';

  var PRESETS = {
    chat: { rpm: 600, i: 1200, o: 400, c: 20, b: false },
    rag: { rpm: 300, i: 8000, o: 600, c: 60, b: false },
    agent: { rpm: 200, i: 25000, o: 2000, c: 40, b: false },
    batch: { rpm: 4000, i: 4000, o: 300, c: 0, b: true }
  };

  var SCALE = [10, 25, 50, 100, 250, 500];

  function init() {
    var PD = window.PricingData;
    var CC = window.CalcCore;
    var UI = window.TM;
    if (!PD || !CC || !UI) return;

    var $ = UI.$;
    var $$ = UI.$$;
    var form = $('#plan-form');
    var summary = $('#plan-summary');
    var breakdown = $('#plan-breakdown');
    var scaleBody = $('#scale-table tbody');
    var modelBody = $('#model-table tbody');
    var insight = $('#plan-insight');
    var shareBtn = $('#share-btn');
    var shareStatus = $('#share-status');

    // ------------------------------------------------------------------ model select
    var modelSelect = $('#plan-model');
    var providers = [];
    PD.models.forEach(function (m) {
      if (providers.indexOf(m.provider) === -1) providers.push(m.provider);
    });
    modelSelect.innerHTML = providers.map(function (provider) {
      var options = PD.models.filter(function (m) { return m.provider === provider; }).map(function (m) {
        return '<option value="' + m.id + '"' + (m.id === 'gpt-6.1-terra' ? ' selected' : '') + '>' +
          m.name + ' — $' + m.input.toFixed(2) + ' in / $' + m.output.toFixed(2) + ' out</option>';
      }).join('');
      return '<optgroup label="' + provider + '">' + options + '</optgroup>';
    }).join('') + '<optgroup label="My own rates"><option value="custom">Custom rates (below)</option></optgroup>';

    // ------------------------------------------------------------------ config
    function readConfig() {
      var custom = {
        input: UI.readNumber($('#custom-input'), 1, 0),
        output: UI.readNumber($('#custom-output'), 4, 0),
        cached: $('#custom-cached').value === '' ? null : UI.readNumber($('#custom-cached'), 0, 0),
        name: 'Your custom model'
      };
      return {
        modelId: modelSelect.value,
        custom: custom,
        requestsPerMonth: UI.readNumber($('#plan-rpm'), 600, 0),
        inputTokens: UI.readNumber($('#plan-in'), 1200, 0),
        outputTokens: UI.readNumber($('#plan-out'), 400, 0),
        cachedSharePct: UI.readNumber($('#plan-cached'), 0, 0, 90),
        batch: $('#plan-batch').checked,
        price: UI.readNumber($('#plan-price'), 29, 0),
        platform: $('#plan-platform').value,
        subscribers: UI.readNumber($('#plan-subs'), 50, 0),
        infraMonthly: UI.readNumber($('#plan-infra'), 30, 0),
        supportPerPayer: UI.readNumber($('#plan-support'), 0.5, 0),
        freePerPayer: UI.readNumber($('#plan-free'), 2, 0),
        freeUserCostRatio: UI.readNumber($('#plan-freeratio'), 10, 0, 200),
        targetMarginPct: UI.readNumber($('#plan-target'), 70, 0, 99)
      };
    }

    // ------------------------------------------------------------------ helpers
    function economicsFor(cfg, apiCost, subscribers) {
      var freePerPayer = Math.max(0, cfg.freePerPayer);
      var ratio = Math.max(0, cfg.freeUserCostRatio) / 100;
      return CC.margin({
        price: cfg.price,
        platform: cfg.platform,
        subscribers: subscribers === undefined ? cfg.subscribers : subscribers,
        llmPerPayer: apiCost,
        supportPerPayer: cfg.supportPerPayer,
        freePerPayer: freePerPayer,
        freeCostPerUser: apiCost * ratio,
        infraMonthly: cfg.infraMonthly,
        otherFixedMonthly: 0
      });
    }

    function tile(label, value, sub, extraClass) {
      return '<div class="result-tile' + (extraClass ? ' ' + extraClass : '') + '">' +
        '<div class="result-label">' + label + '</div>' +
        '<div class="result-value">' + value + '</div>' +
        '<div class="result-sub">' + sub + '</div></div>';
    }

    function marginTone(pct) {
      if (!isFinite(pct)) return '';
      if (pct >= 70) return 'good';
      if (pct >= 40) return 'warn';
      return 'bad';
    }

    function priceLabel(value) {
      var n = Number(value);
      if (!isFinite(n)) return '—';
      return n < 0 ? '−' + CC.formatUSD(Math.abs(n)) : CC.formatUSD(n);
    }

    function deduction(value) {
      var n = Number(value) || 0;
      return n > 0.0000001 ? '−' + priceLabel(n) : '$0.00';
    }

    // ------------------------------------------------------------------ render
    function render() {
      var cfg = readConfig();
      $('#plan-cached-out').textContent = cfg.cachedSharePct + '%';
      $('#plan-target-out').textContent = cfg.targetMarginPct + '%';
      var useCustom = cfg.modelId === 'custom';
      $('#custom-rates').open = useCustom;
      if (useCustom) {
        cfg.custom = {
          input: UI.readNumber($('#custom-input'), 1, 0),
          output: UI.readNumber($('#custom-output'), 4, 0),
          cached: $('#custom-cached').value === '' ? null : UI.readNumber($('#custom-cached'), 0, 0),
          name: 'Your custom model'
        };
      }

      var plan = CC.planMargin(cfg);
      var m = plan.margin;
      var w = plan.workload;
      var marginPct = m.netRevenuePerPayer > 0 ? m.grossMarginPct : (m.contributionPerPayer < 0 ? -100 : 0);

      summary.innerHTML =
        tile('API cost per customer', CC.formatUSD(plan.apiPerCustomer),
          w.modelName + ' · ' + CC.formatNumber(cfg.requestsPerMonth) + ' requests at ' +
          CC.formatNumber(cfg.inputTokens) + ' in / ' + CC.formatNumber(cfg.outputTokens) + ' out', 'primary') +
        tile('Gross margin', CC.formatPercent(marginPct),
          priceLabel(m.contributionPerPayer) + ' contribution per paying customer', marginTone(marginPct)) +
        tile('Break-even customers', m.breakevenSubscribers === null ? '—' : CC.formatNumber(m.breakevenSubscribers),
          'covers ' + priceLabel(m.fixedMonthly) + ' of fixed monthly cost') +
        tile('Price for ' + plan.targetMarginPct + '% margin',
          plan.targetPrice === null ? '—' : priceLabel(plan.targetPrice),
          plan.targetPrice === null ? 'not reachable at any price' : 'you charge ' + priceLabel(m.price) + ' today');

      var variable = m.variableCostPerPayer;
      var breakdownRows = [
        ['List price per customer', priceLabel(m.price), false],
        ['Payment & platform fees', deduction(m.platformFeePerPayer), false],
        ['Refunds (est.)', deduction(m.refundLoss), false],
        ['Net revenue per customer', priceLabel(m.netRevenuePerPayer), false],
        ['API / token cost', deduction(plan.apiPerCustomer), false],
        ['Support', deduction(m.supportPerPayer), false],
        [CC.formatNumber(cfg.freePerPayer, 1) + ' free users carried', deduction(m.freePerPayer * m.freeCostPerUser), false],
        ['Contribution per customer', priceLabel(m.contributionPerPayer), true],
        ['Variable cost ratio', CC.formatPercent(m.netRevenuePerPayer > 0 ? variable / m.netRevenuePerPayer * 100 : 0), false],
        ['Largest API cost that keeps ' + plan.targetMarginPct + '%', priceLabel(plan.maxApiCost), false]
      ];
      breakdown.innerHTML = breakdownRows.map(function (row) {
        var value = row[1];
        var classes = 'num' + (value.charAt(0) === '−' ? ' neg' : '');
        var style = row[2] ? ' style="font-weight:600"' : '';
        return '<tr><th scope="row"' + style + '>' + row[0] + '</th><td class="' + classes + '"' + style + '>' + value + '</td></tr>';
      }).join('');

      scaleBody.innerHTML = SCALE.map(function (subs) {
        var scaled = economicsFor(cfg, plan.apiPerCustomer, subs);
        var api = plan.apiPerCustomer * subs;
        var feePct = scaled.netRevenuePerPayer > 0 ? (scaled.contributionPerPayer / scaled.netRevenuePerPayer) * 100
          : (scaled.contributionPerPayer < 0 ? -100 : 0);
        return '<tr' + (subs === cfg.subscribers ? ' class="best"' : '') + '>' +
          '<th scope="row">' + CC.formatNumber(subs) + '</th>' +
          '<td class="num">' + CC.formatUSD(scaled.mrr) + '</td>' +
          '<td class="num">' + CC.formatUSD(api) + '</td>' +
          '<td class="num">' + priceLabel(scaled.netMrr) + '</td>' +
          '<td class="num">' + priceLabel(scaled.monthlyProfit) + '</td>' +
          '<td class="num">' + CC.formatPercent(feePct) + '</td></tr>';
      }).join('');

      var rows = PD.models.map(function (model) {
        var alt = CC.planMargin(Object.assign({}, cfg, { modelId: model.id, custom: null }));
        return {
          name: model.name,
          provider: model.provider,
          rate: model.input,
          api: alt.apiPerCustomer,
          margin: alt.margin.grossMarginPct,
          be: alt.margin.breakevenSubscribers
        };
      });
      if (useCustom) {
        var customAlt = CC.planMargin(cfg);
        rows.push({
          name: 'Your custom model', provider: 'Custom', rate: customAlt.workload.rates.input,
          api: customAlt.apiPerCustomer, margin: customAlt.margin.grossMarginPct,
          be: customAlt.margin.breakevenSubscribers
        });
      }
      rows.sort(function (a, b) { return b.margin - a.margin; });
      modelBody.innerHTML = rows.map(function (row) {
        var alt = economicsFor(cfg, row.api);
        var altMargin = alt.netRevenuePerPayer > 0 ? alt.grossMarginPct : (alt.contributionPerPayer < 0 ? -100 : 0);
        return '<tr' + (row.name === w.modelName ? ' class="best"' : '') + '>' +
          '<th scope="row">' + row.name + '<span class="provider">' + row.provider + '</span></th>' +
          '<td class="num">$' + row.rate.toFixed(2) + '</td>' +
          '<td class="num">' + CC.formatUSD(row.api) + '</td>' +
          '<td class="num">' + CC.formatPercent(altMargin) + '</td>' +
          '<td class="num">' + priceLabel(alt.monthlyProfit) + '</td></tr>';
      }).join('');

      var messages = [];
      if (marginPct < 60) {
        messages.push('<strong>Margin is thin.</strong> At ' + priceLabel(m.price) + ' you keep ' +
          priceLabel(m.contributionPerPayer) + ' per customer. Raising the price to ' +
          priceLabel(plan.targetPrice || 0) + ' reaches ' + plan.targetMarginPct + '%.');
      }
      if (plan.targetPrice !== null && plan.targetPrice > m.price) {
        messages.push('A price of ' + priceLabel(plan.targetPrice) + ' would give ' + plan.targetMarginPct +
          '% gross margin on this workload — ' + priceLabel(plan.targetPrice - m.price) + ' more than today.');
      }
      if (plan.apiPerCustomer > plan.maxApiCost) {
        messages.push('Token spend is above the ' + plan.targetMarginPct + '% budget of ' +
          priceLabel(plan.maxApiCost) + '. Shorten prompts or move to a cheaper model.');
      }
      if (cfg.freePerPayer > 0) {
        messages.push('Each paying customer carries ' + CC.formatNumber(cfg.freePerPayer, 1) +
          ' free users, which costs ' + priceLabel(m.freePerPayer * m.freeCostPerUser) + ' a month and lowers margin by ' +
          CC.formatPercent(m.netRevenuePerPayer > 0 ? (m.freePerPayer * m.freeCostPerUser) / m.netRevenuePerPayer * 100 : 0) + '.');
      }
      if (messages.length) {
        insight.innerHTML = messages.map(function (msg) { return '<p>' + msg + '</p>'; }).join('');
        insight.hidden = false;
      } else {
        insight.hidden = true;
      }

      updateUrl(cfg);
    }

    // ------------------------------------------------------------------ URL state
    var lastUrl = '';

    function updateUrl(cfg) {
      var params = new URLSearchParams();
      params.set('m', cfg.modelId);
      params.set('q', String(cfg.requestsPerMonth));
      params.set('i', String(cfg.inputTokens));
      params.set('o', String(cfg.outputTokens));
      if (cfg.cachedSharePct) params.set('c', String(cfg.cachedSharePct));
      if (cfg.batch) params.set('b', '1');
      params.set('p', String(cfg.price));
      params.set('pl', cfg.platform);
      params.set('n', String(cfg.subscribers));
      if (cfg.infraMonthly) params.set('f', String(cfg.infraMonthly));
      if (cfg.freePerPayer) params.set('fr', String(cfg.freePerPayer));
      params.set('t', String(cfg.targetMarginPct));
      var url = location.pathname + '?' + params.toString();
      if (url !== lastUrl && location.protocol !== 'file:') {
        history.replaceState(null, '', url);
        lastUrl = url;
      }
    }

    function applyUrl() {
      var params = new URLSearchParams(location.search);
      if (params.has('m') && (PD.getModel(params.get('m')) || params.get('m') === 'custom')) {
        modelSelect.value = params.get('m');
      }
      var numbers = {
        q: '#plan-rpm', i: '#plan-in', o: '#plan-out', c: '#plan-cached',
        p: '#plan-price', n: '#plan-subs', f: '#plan-infra', t: '#plan-target', fr: '#plan-free'
      };
      Object.keys(numbers).forEach(function (key) {
        if (!params.has(key)) return;
        var el = $(numbers[key]);
        var value = Number(params.get(key));
        if (el && isFinite(value) && value >= 0) el.value = String(value);
      });
      if (params.get('b') === '1') $('#plan-batch').checked = true;
      if (params.has('pl')) {
        var platform = params.get('pl');
        var exists = $$('option', $('#plan-platform')).some(function (option) { return option.value === platform; });
        if (exists) $('#plan-platform').value = platform;
      }
    }

    // ------------------------------------------------------------------ events
    form.addEventListener('input', render);
    form.addEventListener('change', render);
    form.addEventListener('submit', function (event) { event.preventDefault(); });

    $$('[data-preset]', form).forEach(function (button) {
      button.addEventListener('click', function () {
        var preset = PRESETS[button.getAttribute('data-preset')];
        if (!preset) return;
        $('#plan-rpm').value = preset.rpm;
        $('#plan-in').value = preset.i;
        $('#plan-out').value = preset.o;
        $('#plan-cached').value = preset.c;
        $('#plan-batch').checked = preset.b;
        $$('[data-preset]', form).forEach(function (other) { other.setAttribute('aria-pressed', 'false'); });
        button.setAttribute('aria-pressed', 'true');
        render();
      });
    });

    shareBtn.addEventListener('click', function () {
      var url = location.origin + location.pathname + location.search;
      UI.copyText(url).then(function () {
        shareStatus.textContent = 'Link copied.';
        setTimeout(function () { shareStatus.textContent = ''; }, 4000);
      }).catch(function () {
        shareStatus.textContent = 'Copy failed — select the address bar instead.';
      });
    });

    // Platform select from the shared pricing data.
    var platformSelect = $('#plan-platform');
    platformSelect.innerHTML = PD.platforms.map(function (p) {
      var selected = p.key === 'polar-starter' ? ' selected' : '';
      return '<option value="' + p.key + '"' + selected + '>' + p.name + ' — ' +
        p.percent + '% + $' + p.fixed.toFixed(2) + '</option>';
    }).join('');

    applyUrl();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
