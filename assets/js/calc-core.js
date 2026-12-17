/*!
 * TokenMargin — calculation core
 * Pure functions, no DOM. Shared by the browser UI and the test harness.
 *
 * Conventions
 *  - All money is USD. Token rates are per 1M tokens.
 *  - "days" defaults to 30 (the site states a 30-day month everywhere).
 *  - Percent inputs are plain numbers (5 means 5%).
 *  - Batch processing is modelled as a 50% discount on every token charge,
 *    which matches OpenAI, Anthropic and Google batch tiers at the time of writing.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./pricing-data.js'));
  } else {
    root.CalcCore = factory(root.PricingData);
  }
})(typeof self !== 'undefined' ? self : this, function (PricingData) {
  'use strict';

  var MILLION = 1000000;

  function clamp(value, min, max) {
    var n = Number(value);
    if (isNaN(n)) n = min;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function num(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : (fallback || 0);
  }

  function ratesFor(modelId, custom) {
    if (modelId === 'custom') {
      var c = custom || {};
      var input = Math.max(0, num(c.input, 0));
      return {
        id: 'custom',
        name: c.name || 'Custom model',
        provider: c.provider || 'Custom',
        input: input,
        output: Math.max(0, num(c.output, 0)),
        cached: c.cached === '' || c.cached === null || c.cached === undefined ? input : Math.max(0, num(c.cached, input))
      };
    }
    var model = PricingData.getModel(modelId);
    if (!model) throw new Error('Unknown model: ' + modelId);
    return {
      id: model.id,
      name: model.name,
      provider: model.provider,
      input: model.input,
      output: model.output,
      cached: model.cached === null || model.cached === undefined ? model.input : model.cached
    };
  }

  /**
   * Cost of one workload.
   * cfg: { modelId, inputTokens, outputTokens, requestsPerDay, cachedSharePct, batch, days,
   *        custom: {input, output, cached} }
   */
  function llmCost(cfg) {
    cfg = cfg || {};
    var rates = ratesFor(cfg.modelId, cfg.custom);
    var batchFactor = cfg.batch ? 0.5 : 1;
    var cachedShare = clamp(num(cfg.cachedSharePct, 0), 0, 100) / 100;
    var inputTokens = Math.max(0, num(cfg.inputTokens, 0));
    var outputTokens = Math.max(0, num(cfg.outputTokens, 0));
    var requestsPerDay = Math.max(0, num(cfg.requestsPerDay, 0));
    var days = Math.max(1, num(cfg.days, 30));

    var effectiveInputRate = rates.input * (1 - cachedShare) + rates.cached * cachedShare;
    var perRequest = (inputTokens * effectiveInputRate + outputTokens * rates.output) / MILLION * batchFactor;
    var daily = perRequest * requestsPerDay;
    var monthly = daily * days;

    return {
      modelId: rates.id,
      modelName: rates.name,
      provider: rates.provider,
      rates: rates,
      batchFactor: batchFactor,
      cachedShare: cachedShare,
      inputTokens: inputTokens,
      outputTokens: outputTokens,
      requestsPerDay: requestsPerDay,
      days: days,
      effectiveInputRate: effectiveInputRate * batchFactor,
      effectiveOutputRate: rates.output * batchFactor,
      perRequest: perRequest,
      daily: daily,
      monthly: monthly,
      yearly: monthly * 12
    };
  }

  /** Compare every model in one call. Returns rows sorted by monthly cost. */
  function compareModels(cfg) {
    var ids = (cfg && cfg.modelIds) || PricingData.models.map(function (m) { return m.id; });
    var rows = ids.map(function (id) {
      var copy = {};
      for (var k in cfg) { if (Object.prototype.hasOwnProperty.call(cfg, k)) copy[k] = cfg[k]; }
      copy.modelId = id;
      return llmCost(copy);
    });
    rows.sort(function (a, b) { return a.monthly - b.monthly; });
    return rows;
  }

  /**
   * Unit economics for a subscription product.
   * cfg: { price, billing ('monthly'|'annual'), annualDiscountPct, platform,
   *        intlSharePct, refundPct, llmPerPayer, supportPerPayer,
   *        freePerPayer, freeCostPerUser, infraMonthly, otherFixedMonthly, subscribers,
   *        custom: {percent, fixed, monthly, intlPct, payoutFeePct, payoutCap} }
   */
  function marginCore(cfg) {
    cfg = cfg || {};
    var platform = cfg.platform === 'custom' ? customPlatform(cfg.custom) : PricingData.getPlatform(cfg.platform);
    if (!platform) platform = PricingData.getPlatform('polar-starter');

    var price = Math.max(0, num(cfg.price, 0));
    var subscribers = Math.max(0, num(cfg.subscribers, 0));
    var billing = cfg.billing === 'annual' ? 'annual' : 'monthly';
    var annualDiscount = billing === 'annual' ? clamp(num(cfg.annualDiscountPct, 0), 0, 90) : 0;
    var discountFactor = 1 - annualDiscount / 100;

    var effectiveMonthlyPrice = price * discountFactor;
    var chargeAmount = billing === 'annual' ? price * 12 * discountFactor : price;
    var transactionsPerYear = billing === 'annual' ? 1 : 12;

    var intlShare = clamp(num(cfg.intlSharePct, 0), 0, 100) / 100;
    var percentRate = platform.percent + intlShare * num(platform.intlPct, 0);
    var feePerTransaction = chargeAmount * percentRate / 100 + num(platform.fixed, 0);
    var paymentFeeMonthly = feePerTransaction * transactionsPerYear / 12;

    var payoutFeeMonthly = 0;
    var payoutFeePct = num(platform.payoutFeePct, 0);
    if (payoutFeePct > 0 && subscribers > 0) {
      var netAfterMarketplace = Math.max(0, subscribers * effectiveMonthlyPrice - subscribers * paymentFeeMonthly);
      var cap = platform.payoutCap === null || platform.payoutCap === undefined ? Infinity : num(platform.payoutCap, Infinity);
      payoutFeeMonthly = Math.min(netAfterMarketplace * payoutFeePct / 100, cap) / subscribers;
    }

    var platformFeePerPayer = paymentFeeMonthly + payoutFeeMonthly;
    var refundLoss = effectiveMonthlyPrice * clamp(num(cfg.refundPct, 0), 0, 100) / 100;
    var netRevenuePerPayer = effectiveMonthlyPrice - refundLoss - platformFeePerPayer;

    var freePerPayer = Math.max(0, num(cfg.freePerPayer, 0));
    var freeCostPerUser = Math.max(0, num(cfg.freeCostPerUser, 0));
    var llmPerPayer = Math.max(0, num(cfg.llmPerPayer, 0));
    var supportPerPayer = Math.max(0, num(cfg.supportPerPayer, 0));
    var variableCostPerPayer = llmPerPayer + supportPerPayer + freePerPayer * freeCostPerUser;

    var contributionPerPayer = netRevenuePerPayer - variableCostPerPayer;
    var grossMarginPct = netRevenuePerPayer > 0 ? (contributionPerPayer / netRevenuePerPayer) * 100 : 0;
    var marginOnListPct = price > 0 ? (contributionPerPayer / price) * 100 : 0;

    var fixedMonthly = Math.max(0, num(cfg.infraMonthly, 0)) +
      Math.max(0, num(cfg.otherFixedMonthly, 0)) +
      num(platform.monthly, 0);

    var breakevenSubscribers = contributionPerPayer > 0 ? Math.ceil(fixedMonthly / contributionPerPayer) : null;
    var mrr = subscribers * effectiveMonthlyPrice;
    var netMrr = subscribers * netRevenuePerPayer;
    var monthlyProfit = subscribers * contributionPerPayer - fixedMonthly;

    return {
      platformKey: platform.key,
      platformName: platform.name,
      platformKind: platform.kind,
      platformNote: platform.note,
      billing: billing,
      price: price,
      effectiveMonthlyPrice: effectiveMonthlyPrice,
      annualDiscountPct: annualDiscount,
      chargeAmount: chargeAmount,
      percentRate: percentRate,
      feePerTransaction: feePerTransaction,
      paymentFeeMonthly: paymentFeeMonthly,
      payoutFeeMonthly: payoutFeeMonthly,
      platformFeePerPayer: platformFeePerPayer,
      platformMonthlyFee: num(platform.monthly, 0),
      refundLoss: refundLoss,
      netRevenuePerPayer: netRevenuePerPayer,
      llmPerPayer: llmPerPayer,
      supportPerPayer: supportPerPayer,
      freePerPayer: freePerPayer,
      freeCostPerUser: freeCostPerUser,
      variableCostPerPayer: variableCostPerPayer,
      contributionPerPayer: contributionPerPayer,
      grossMarginPct: grossMarginPct,
      marginOnListPct: marginOnListPct,
      fixedMonthly: fixedMonthly,
      breakevenSubscribers: breakevenSubscribers,
      subscribers: subscribers,
      mrr: mrr,
      netMrr: netMrr,
      monthlyProfit: monthlyProfit,
      annualRunRate: mrr * 12
    };
  }

  /** margin() adds the reverse-solved price; marginCore() stays loop-free. */
  function margin(cfg) {
    var result = marginCore(cfg);
    result.breakevenPriceAtTarget = solveBreakevenPrice(cfg);
    return result;
  }

  function customPlatform(custom) {
    var c = custom || {};
    return {
      key: 'custom',
      name: c.name || 'Custom provider',
      kind: 'custom',
      percent: Math.max(0, num(c.percent, 0)),
      fixed: Math.max(0, num(c.fixed, 0)),
      monthly: Math.max(0, num(c.monthly, 0)),
      intlPct: Math.max(0, num(c.intlPct, 0)),
      payoutFeePct: Math.max(0, num(c.payoutFeePct, 0)),
      payoutCap: c.payoutCap === '' || c.payoutCap === null || c.payoutCap === undefined ? null : Math.max(0, num(c.payoutCap, 0)),
      note: 'Rates you entered.'
    };
  }

  function profitAtPrice(price, cfg, platform) {
    var copy = {};
    for (var k in cfg) { if (Object.prototype.hasOwnProperty.call(cfg, k)) copy[k] = cfg[k]; }
    copy.price = price;
    copy.platform = platform.key;
    copy.custom = customFromPlatform(platform);
    return marginCore(copy).monthlyProfit;
  }

  function customFromPlatform(p) {
    return {
      name: p.name, percent: p.percent, fixed: p.fixed, monthly: p.monthly,
      intlPct: p.intlPct, payoutFeePct: p.payoutFeePct, payoutCap: p.payoutCap
    };
  }

  /**
   * Smallest price (to the cent) at which the target subscriber count covers
   * fixed costs. Returns null when even a very high price cannot get there
   * (only possible when fixed costs are zero and margin is negative).
   */
  function solveBreakevenPrice(cfg, platform) {
    platform = platform || (cfg.platform === 'custom' ? customPlatform(cfg.custom) : PricingData.getPlatform(cfg.platform));
    if (!platform) return null;
    var high = 1000000;
    if (profitAtPrice(high, cfg, platform) < 0) return null;
    var low = 0;
    for (var i = 0; i < 90; i++) {
      var mid = (low + high) / 2;
      if (profitAtPrice(mid, cfg, platform) >= 0) high = mid; else low = mid;
    }
    return Math.ceil(high * 100) / 100;
  }

  /** Monthly profit for a range of subscriber counts, for the chart. */
  function subscriberCurve(cfg, points) {
    var count = points || 24;
    var max = Math.max(10, Math.ceil(Math.max(num(cfg.subscribers, 100), (margin(cfg).breakevenSubscribers || 10) * 1.6) / 10) * 10);
    var series = [];
    for (var i = 1; i <= count; i++) {
      var subs = Math.round(max * i / count);
      var copy = {};
      for (var k in cfg) { if (Object.prototype.hasOwnProperty.call(cfg, k)) copy[k] = cfg[k]; }
      copy.subscribers = subs;
      var m = marginCore(copy);
      series.push({ subscribers: subs, profit: m.monthlyProfit, revenue: m.netMrr, contribution: m.contributionPerPayer * subs });
    }
    return { maxSubscribers: max, series: series };
  }

  /**
   * One plan, one customer: turn a token workload into margin, break-even and a price target.
   * cfg: { modelId, requestsPerMonth, inputTokens, outputTokens, cachedSharePct, batch,
   *        price, platform, subscribers, infraMonthly, supportPerPayer, freePerPayer,
   *        freeUserCostRatio, targetMarginPct, custom }
   */
  function planMargin(cfg) {
    cfg = cfg || {};
    var requestsPerMonth = Math.max(0, num(cfg.requestsPerMonth, 600));
    var requestsPerDay = requestsPerMonth / 30;
    var workload = {
      modelId: cfg.modelId,
      inputTokens: cfg.inputTokens,
      outputTokens: cfg.outputTokens,
      requestsPerDay: requestsPerDay,
      cachedSharePct: cfg.cachedSharePct,
      batch: cfg.batch,
      days: 30,
      custom: cfg.custom
    };
    var cost = llmCost(workload);
    var apiPerCustomer = cost.monthly;

    var freePerPayer = Math.max(0, num(cfg.freePerPayer, 0));
    var freeRatio = clamp(num(cfg.freeUserCostRatio, 0), 0, 200) / 100;
    var freeCostPerUser = apiPerCustomer * freeRatio;
    var supportPerPayer = Math.max(0, num(cfg.supportPerPayer, 0));
    var targetMarginPct = clamp(num(cfg.targetMarginPct, 70), 0, 99);

    var marginCfg = {
      price: Math.max(0, num(cfg.price, 0)),
      platform: cfg.platform || 'polar-starter',
      custom: cfg.custom,
      subscribers: Math.max(0, num(cfg.subscribers, 0)),
      llmPerPayer: apiPerCustomer,
      supportPerPayer: supportPerPayer,
      freePerPayer: freePerPayer,
      freeCostPerUser: freeCostPerUser,
      infraMonthly: Math.max(0, num(cfg.infraMonthly, 0)),
      otherFixedMonthly: 0
    };
    var economics = margin(marginCfg);

    // Price that lands exactly on the target gross margin.
    var targetPrice = null;
    var platform = economics ? { key: economics.platformKey } : null;
    if (cost.monthly >= 0) {
      targetPrice = solveMarginPrice(marginCfg, targetMarginPct);
    }

    // Largest API spend per paying customer that still hits the target margin.
    var headroom = Math.max(0, economics.netRevenuePerPayer * (1 - targetMarginPct / 100) - supportPerPayer);
    var maxApiCost = headroom / (1 + freePerPayer * freeRatio);

    return {
      workload: cost,
      requestsPerMonth: requestsPerMonth,
      apiPerCustomer: apiPerCustomer,
      apiPerCustomerYear: apiPerCustomer * 12,
      freeCostPerUser: freeCostPerUser,
      targetMarginPct: targetMarginPct,
      targetPrice: targetPrice,
      maxApiCost: maxApiCost,
      margin: economics,
      platformKey: platform ? platform.key : null
    };
  }

  /** Smallest price whose gross margin reaches targetPct. */
  function solveMarginPrice(cfg, targetPct) {
    function marginAt(price) {
      var copy = {};
      for (var k in cfg) { if (Object.prototype.hasOwnProperty.call(cfg, k)) copy[k] = cfg[k]; }
      copy.price = price;
      return marginCore(copy).grossMarginPct;
    }
    var low = 0;
    var high = 1000000;
    if (marginAt(high) < targetPct) return null;
    for (var i = 0; i < 90; i++) {
      var mid = (low + high) / 2;
      if (marginAt(mid) >= targetPct) high = mid; else low = mid;
    }
    return Math.ceil(high * 100) / 100;
  }

  function formatUSD(value) {
    var v = Number(value);
    if (!isFinite(v)) return '—';
    var abs = Math.abs(v);
    if (abs === 0) return '$0.00';
    if (abs < 0.000001) return '$' + v.toExponential(2);
    if (abs < 0.01) return '$' + trimZeros(v.toFixed(6));
    if (abs < 1) return '$' + v.toFixed(4);
    return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function trimZeros(s) {
    return s.replace(/0+$/, '').replace(/\.$/, '');
  }

  function formatNumber(value, digits) {
    var v = Number(value);
    if (!isFinite(v)) return '—';
    return v.toLocaleString('en-US', {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits || 0
    });
  }

  function formatPercent(value, digits) {
    var v = Number(value);
    if (!isFinite(v)) return '—';
    return v.toFixed(digits === undefined ? 1 : digits) + '%';
  }

  return {
    llmCost: llmCost,
    compareModels: compareModels,
    margin: margin,
    marginCore: marginCore,
    planMargin: planMargin,
    solveMarginPrice: solveMarginPrice,
    subscriberCurve: subscriberCurve,
    solveBreakevenPrice: solveBreakevenPrice,
    ratesFor: ratesFor,
    formatUSD: formatUSD,
    formatNumber: formatNumber,
    formatPercent: formatPercent
  };
});
