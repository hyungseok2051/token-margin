/* TokenMargin — LLM cost calculator page */
(function () {
  'use strict';

  var DEFAULT_MODELS = [
    'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.4-mini',
    'claude-sonnet-5.5', 'claude-haiku-5.5',
    'gemini-3.8-flash', 'gemini-4-neon'
  ];

  function init() {
    var PD = window.PricingData;
    var CC = window.CalcCore;
    var UI = window.TM;
    if (!PD || !CC) return;

    var $ = UI.$;
    var $$ = UI.$$;
    var form = $('#llm-form');
    var picker = $('#model-picker');
    var tbody = $('#compare-table tbody');
    var summary = $('#summary');
    var insight = $('#insight');
    var empty = $('#table-empty');
    var shareBtn = $('#share-btn');
    var shareStatus = $('#share-status');

    var selected = new Set(DEFAULT_MODELS);

    // ---------------------------------------------------------------- picker
    var providers = [];
    PD.models.forEach(function (m) {
      if (providers.indexOf(m.provider) === -1) providers.push(m.provider);
    });

    var pickerHtml = providers.map(function (provider) {
      var options = PD.models.filter(function (m) { return m.provider === provider; }).map(function (m) {
        var checked = selected.has(m.id) ? ' checked' : '';
        return '<label class="model-option"><input type="checkbox" name="model" value="' + m.id + '"' + checked + '>' +
          '<span>' + m.name + '</span>' +
          '<span class="price-tag">$' + m.input.toFixed(2) + ' / $' + m.output.toFixed(2) + '</span></label>';
      }).join('');
      return '<p class="model-group-label">' + provider + '</p>' + options;
    }).join('');
    picker.innerHTML = pickerHtml;

    // ---------------------------------------------------------------- state
    function readConfig() {
      return {
        inputTokens: UI.readNumber($('#inputTokens'), 1200, 0),
        outputTokens: UI.readNumber($('#outputTokens'), 400, 0),
        requestsPerDay: UI.readNumber($('#requests'), 2000, 0),
        cachedSharePct: UI.readNumber($('#cachedShare'), 0, 0, 100),
        batch: $('#batch').checked,
        days: 30
      };
    }

    function customRates() {
      return {
        input: UI.readNumber($('#customInput'), 1, 0),
        output: UI.readNumber($('#customOutput'), 4, 0),
        cached: $('#customCached').value === '' ? null : UI.readNumber($('#customCached'), 0, 0)
      };
    }

    function rowsFor(base) {
      var rows = [];
      selected.forEach(function (id) {
        var cfg = Object.assign({}, base, { modelId: id });
        try { rows.push(CC.llmCost(cfg)); } catch (e) { /* stale id */ }
      });
      if ($('#useCustom').checked) {
        var custom = customRates();
        rows.push(CC.llmCost(Object.assign({}, base, {
          modelId: 'custom',
          custom: { input: custom.input, output: custom.output, cached: custom.cached, name: 'Your custom model' }
        })));
      }
      rows.sort(function (a, b) { return a.monthly - b.monthly; });
      return rows;
    }

    // ---------------------------------------------------------------- render
    function tile(label, value, sub, extraClass) {
      return '<div class="result-tile' + (extraClass ? ' ' + extraClass : '') + '">' +
        '<div class="result-label">' + label + '</div>' +
        '<div class="result-value">' + value + '</div>' +
        '<div class="result-sub">' + sub + '</div></div>';
    }

    function render() {
      var base = readConfig();
      $('#cachedShareOut').textContent = base.cachedSharePct + '%';
      var rows = rowsFor(base);

      if (!rows.length) {
        summary.innerHTML = '';
        tbody.innerHTML = '';
        empty.classList.remove('hidden');
        insight.hidden = true;
        updateUrl(base);
        return;
      }
      empty.classList.add('hidden');

      var cheapest = rows[0];
      var priciest = rows[rows.length - 1];
      var spread = cheapest.monthly > 0 ? priciest.monthly / cheapest.monthly : 0;

      summary.innerHTML =
        tile('Cheapest monthly bill', CC.formatUSD(cheapest.monthly),
          cheapest.modelName + ' · ' + CC.formatUSD(cheapest.perRequest) + ' per request', 'primary') +
        tile('Annual projection', CC.formatUSD(cheapest.yearly),
          'at ' + UI.readNumber($('#requests'), 0).toLocaleString('en-US') + ' requests/day') +
        tile('Cost per request', CC.formatUSD(cheapest.perRequest),
          CC.formatNumber(cheapest.inputTokens) + ' in / ' + CC.formatNumber(cheapest.outputTokens) + ' out tokens') +
        tile('Cheapest vs dearest', spread ? spread.toFixed(1) + '×' : '—',
          priciest.modelName + ' at ' + CC.formatUSD(priciest.monthly) + '/mo');

      var max = priciest.monthly || 1;
      tbody.innerHTML = rows.map(function (row, index) {
        var width = Math.max(2, Math.round(row.monthly / max * 100));
        return '<tr' + (index === 0 ? ' class="best"' : '') + '>' +
          '<th scope="row">' + row.modelName + '<span class="provider">' + row.provider + '</span></th>' +
          '<td class="num">$' + row.rates.input.toFixed(2) + '</td>' +
          '<td class="num">$' + row.rates.output.toFixed(2) + '</td>' +
          '<td class="num">' + CC.formatUSD(row.perRequest) + '</td>' +
          '<td class="num">' + CC.formatUSD(row.monthly) + '</td>' +
          '<td class="num">' + CC.formatUSD(row.yearly) + '</td>' +
          '<td><div class="bar-track" aria-hidden="true"><div class="bar-fill' + (index === 0 ? ' good' : '') + '" style="width:' + width + '%"></div></div></td>' +
          '</tr>';
      }).join('');

      // Insight: savings from switching, and from cache/batch settings.
      var messages = [];
      if (rows.length > 1 && priciest.monthly > cheapest.monthly) {
        var saved = priciest.monthly - cheapest.monthly;
        var pct = priciest.monthly > 0 ? Math.round(saved / priciest.monthly * 100) : 0;
        messages.push('<strong>' + cheapest.modelName + '</strong> costs ' + pct + '% less than ' +
          priciest.modelName + ' for this workload — ' + CC.formatUSD(saved) + ' a month, ' +
          CC.formatUSD(saved * 12) + ' a year.');
      }
      if (base.cachedSharePct > 0 || base.batch) {
        var plain = Object.assign({}, base, { cachedSharePct: 0, batch: false });
        var plainCost = rowsFor(plain)[0];
        var delta = plainCost ? plainCost.monthly - cheapest.monthly : 0;
        if (delta > 0) {
          messages.push('Caching' + (base.batch ? ' and batch processing' : '') + ' cut the cheapest bill by ' +
            CC.formatUSD(delta) + ' a month (' + Math.round(delta / plainCost.monthly * 100) + '%).');
        }
      }
      if (base.outputTokens > base.inputTokens * 2) {
        messages.push('Output dominates this workload. Trim answer length before switching models — output is priced several times higher than input.');
      }
      if (messages.length) {
        insight.innerHTML = messages.map(function (m) { return '<p>' + m + '</p>'; }).join('');
        insight.hidden = false;
      } else {
        insight.hidden = true;
      }

      updateUrl(base);
    }

    // ---------------------------------------------------------------- URL state
    var lastUrl = '';

    function updateUrl(base) {
      var params = new URLSearchParams();
      params.set('m', Array.from(selected).join(','));
      params.set('r', String(base.requestsPerDay));
      params.set('i', String(base.inputTokens));
      params.set('o', String(base.outputTokens));
      if (base.cachedSharePct) params.set('c', String(base.cachedSharePct));
      if (base.batch) params.set('b', '1');
      if ($('#useCustom').checked) {
        params.set('cu', '1');
        params.set('ci', $('#customInput').value);
        params.set('co', $('#customOutput').value);
      }
      var url = location.pathname + '?' + params.toString();
      if (url !== lastUrl && location.protocol !== 'file:') {
        history.replaceState(null, '', url);
        lastUrl = url;
      }
    }

    function applyUrl() {
      var params = new URLSearchParams(location.search);
      if (params.has('m')) {
        var ids = params.get('m').split(',').filter(function (id) {
          return PD.getModel(id) !== null;
        });
        selected = new Set(ids);
        $$('input[name="model"]', picker).forEach(function (box) {
          box.checked = selected.has(box.value);
        });
      }
      var numbers = { r: '#requests', i: '#inputTokens', o: '#outputTokens', c: '#cachedShare' };
      Object.keys(numbers).forEach(function (key) {
        if (params.has(key)) {
          var el = $(numbers[key]);
          var value = Number(params.get(key));
          if (isFinite(value) && value >= 0) el.value = String(value);
        }
      });
      if (params.get('b') === '1') $('#batch').checked = true;
      if (params.get('cu') === '1') {
        $('#useCustom').checked = true;
        if (params.has('ci')) $('#customInput').value = params.get('ci');
        if (params.has('co')) $('#customOutput').value = params.get('co');
      }
    }

    // ---------------------------------------------------------------- events
    picker.addEventListener('change', function (event) {
      if (event.target.name !== 'model') return;
      if (event.target.checked) selected.add(event.target.value);
      else selected.delete(event.target.value);
      render();
    });

    form.addEventListener('input', function (event) {
      if (event.target.name === 'model') return;
      render();
    });
    form.addEventListener('change', function (event) {
      if (event.target.name === 'model') return;
      render();
    });

    form.addEventListener('submit', function (event) { event.preventDefault(); });

    $$('[data-preset]', form).forEach(function (button) {
      button.addEventListener('click', function () {
        var presets = {
          chat: { r: 2000, i: 1200, o: 400, c: 20, b: false },
          rag: { r: 800, i: 8000, o: 600, c: 60, b: false },
          agent: { r: 300, i: 25000, o: 2000, c: 40, b: false },
          batch: { r: 5000, i: 4000, o: 300, c: 0, b: true }
        };
        var preset = presets[button.getAttribute('data-preset')];
        if (!preset) return;
        $('#requests').value = preset.r;
        $('#inputTokens').value = preset.i;
        $('#outputTokens').value = preset.o;
        $('#cachedShare').value = preset.c;
        $('#batch').checked = preset.b;
        $$('[data-preset]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        button.setAttribute('aria-pressed', 'true');
        render();
      });
    });

    $$('[data-select]', form).forEach(function (button) {
      button.addEventListener('click', function () {
        var mode = button.getAttribute('data-select');
        if (mode === 'none') {
          selected = new Set();
        } else if (mode === 'budget') {
          selected = new Set(PD.models.filter(function (m) { return m.tier === 'budget'; }).map(function (m) { return m.id; }));
        } else if (mode === 'balanced') {
          selected = new Set(PD.models.filter(function (m) { return m.tier === 'balanced'; }).map(function (m) { return m.id; }));
        } else if (mode === 'top') {
          var ranked = CC.compareModels({ inputTokens: 1200, outputTokens: 400, requestsPerDay: 2000, cachedSharePct: 0, batch: false });
          selected = new Set(ranked.slice(0, 3).map(function (r) { return r.modelId; }));
        }
        $$('input[name="model"]', picker).forEach(function (box) {
          box.checked = selected.has(box.value);
        });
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

    applyUrl();
    // A preset pressed state should reflect the matching default workload.
    $$('[data-preset]').forEach(function (b) {
      var active = b.getAttribute('data-preset') === 'chat';
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
