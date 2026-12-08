/* TokenMargin — home page quick estimate */
(function () {
  'use strict';

  function init() {
    var PD = window.PricingData;
    var CC = window.CalcCore;
    var UI = window.TM;
    if (!PD || !CC) return;

    var $ = UI.$;
    var select = $('#q-model');
    if (!select) return;

    var providers = [];
    PD.models.forEach(function (m) { if (providers.indexOf(m.provider) === -1) providers.push(m.provider); });
    select.innerHTML = providers.map(function (provider) {
      var options = PD.models.filter(function (m) { return m.provider === provider; }).map(function (m) {
        return '<option value="' + m.id + '">' + m.name + ' ($' + m.input.toFixed(2) + ' / $' + m.output.toFixed(2) + ')</option>';
      }).join('');
      return '<optgroup label="' + provider + '">' + options + '</optgroup>';
    }).join('');
    select.value = 'claude-sonnet-5.5';

    var results = $('#q-results');
    var note = $('#q-note');

    function render() {
      var cfg = {
        modelId: select.value,
        inputTokens: UI.readNumber($('#q-in'), 1200, 0),
        outputTokens: UI.readNumber($('#q-out'), 400, 0),
        requestsPerDay: UI.readNumber($('#q-requests'), 2000, 0),
        cachedSharePct: 0,
        batch: false
      };
      var row = CC.llmCost(cfg);
      var rows = CC.compareModels(Object.assign({}, cfg, { modelIds: PD.models.map(function (m) { return m.id; }) }));
      var cheapest = rows[0];
      var saving = row.monthly - cheapest.monthly;

      results.innerHTML =
        '<div class="result-tile primary"><div class="result-label">Monthly</div>' +
        '<div class="result-value">' + CC.formatUSD(row.monthly) + '</div>' +
        '<div class="result-sub">' + row.modelName + '</div></div>' +
        '<div class="result-tile"><div class="result-label">Per request</div>' +
        '<div class="result-value">' + CC.formatUSD(row.perRequest) + '</div>' +
        '<div class="result-sub">' + CC.formatNumber(row.inputTokens) + ' in · ' + CC.formatNumber(row.outputTokens) + ' out</div></div>' +
        '<div class="result-tile"><div class="result-label">Per year</div>' +
        '<div class="result-value">' + CC.formatUSD(row.yearly) + '</div>' +
        '<div class="result-sub">at 30 days a month</div></div>';

      if (saving > 0.01) {
        note.innerHTML = 'The cheapest model for this workload is <strong>' + cheapest.modelName + '</strong> at ' +
          CC.formatUSD(cheapest.monthly) + '/month — ' + CC.formatUSD(saving) + ' less each month. ' +
          '<a href="tools/llm-cost-calculator.html">Compare all models →</a>';
      } else {
        note.innerHTML = 'You are already on the cheapest model for this workload. ' +
          '<a href="tools/llm-cost-calculator.html">Check caching and batch discounts →</a>';
      }
    }

    ['#q-model', '#q-requests', '#q-in', '#q-out'].forEach(function (selector) {
      var el = $(selector);
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
