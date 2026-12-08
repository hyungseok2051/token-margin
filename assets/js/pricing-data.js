/*!
 * TokenMargin — pricing data
 * Rates in USD per 1,000,000 tokens, standard (non-batch) tier.
 * Verified against vendor pricing pages on 2026-12-08.
 * Update this file and notes/pricing-sources.md together.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PricingData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERIFIED_DATE = '2026-12-08';

  var MODELS = [
    // OpenAI — https://platform.openai.com/docs/pricing
    { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', provider: 'OpenAI', input: 8.0, output: 40.0, cached: 0.4, tier: 'frontier' },
    { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', provider: 'OpenAI', input: 2.0, output: 10.0, cached: 0.1, tier: 'balanced' },
    { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', provider: 'OpenAI', input: 1.0, output: 5.0, cached: 0.05, tier: 'balanced' },
    { id: 'gpt-6-luna', name: 'GPT-6 Luna', provider: 'OpenAI', input: 0.1, output: 0.5, cached: 0.01, tier: 'budget' },
    { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol', provider: 'OpenAI', input: 5.0, output: 30.0, cached: 0.5, tier: 'frontier' },
    { id: 'gpt-5.4-mini', name: 'GPT-5.4 mini', provider: 'OpenAI', input: 0.75, output: 4.5, cached: 0.075, tier: 'budget' },
    { id: 'gpt-5.4-nano', name: 'GPT-5.4 nano', provider: 'OpenAI', input: 0.2, output: 1.25, cached: 0.02, tier: 'budget' },
    { id: 'gpt-5.2', name: 'GPT-5.2', provider: 'OpenAI', input: 1.75, output: 14.0, cached: 0.175, tier: 'balanced' },
    { id: 'gpt-4o-mini', name: 'GPT-4o mini', provider: 'OpenAI', input: 0.15, output: 0.6, cached: 0.075, tier: 'legacy' },

    // Anthropic — https://platform.claude.com/docs/en/about-claude/pricing
    { id: 'claude-fable-5.2', name: 'Claude Fable 5.2', provider: 'Anthropic', input: 8.0, output: 40.0, cached: 0.2, tier: 'frontier' },
    { id: 'claude-opus-5.5', name: 'Claude Opus 5.5', provider: 'Anthropic', input: 4.0, output: 20.0, cached: 0.2, tier: 'frontier' },
    { id: 'claude-sonnet-5.5', name: 'Claude Sonnet 5.5', provider: 'Anthropic', input: 2.0, output: 10.0, cached: 0.1, tier: 'balanced' },
    { id: 'claude-sonnet-4.6', name: 'Claude Sonnet 4.6', provider: 'Anthropic', input: 3.0, output: 15.0, cached: 0.3, tier: 'legacy' },
    { id: 'claude-haiku-5.5', name: 'Claude Haiku 5.5', provider: 'Anthropic', input: 0.1, output: 0.5, cached: 0.01, tier: 'budget' },

    // Google — https://ai.google.dev/gemini-api/docs/pricing
    { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', provider: 'Google', input: 4.0, output: 20.0, cached: 0.2, tier: 'frontier' },
    { id: 'gemini-4-neon', name: 'Gemini 4 Neon', provider: 'Google', input: 3.0, output: 15.0, cached: 0.15, tier: 'balanced' },
    { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', provider: 'Google', input: 1.5, output: 7.5, cached: 0.075, tier: 'balanced' },
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', provider: 'Google', input: 0.75, output: 3.75, cached: 0.075, tier: 'budget' },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', provider: 'Google', input: 0.3, output: 2.5, cached: 0.03, tier: 'budget' }
  ];

  var MODEL_NOTES = {
    'gemini-3.8-flash': 'Introductory price through 2026-12-31 ($1.50 / $7.50 from 2027-01-01).',
    'claude-haiku-5.5': 'Rate shown for prompts up to 100K tokens; $0.50 / $2.50 above that.',
    'gpt-4o-mini': 'Older model, kept for cost comparisons against migrated apps.',
    'claude-sonnet-4.6': 'Previous generation; newer Claude models use a tokenizer that emits about 30% more tokens for the same text.'
  };

  var PLATFORMS = [
    {
      key: 'polar-starter', name: 'Polar (Starter)', kind: 'merchant-of-record',
      percent: 5.0, fixed: 0.5, monthly: 0, intlPct: 1.5, payoutFeePct: 0, payoutCap: null,
      note: 'Free plan: 5% + $0.50 per transaction, +1.5% on non-US cards. Polar collects and remits sales tax as merchant of record.',
      source: 'https://polar.sh/docs/merchant-of-record/fees'
    },
    {
      key: 'polar-pro', name: 'Polar (Pro)', kind: 'merchant-of-record',
      percent: 3.8, fixed: 0.4, monthly: 20, intlPct: 1.5, payoutFeePct: 0, payoutCap: null,
      note: '$20/month. Pays off above roughly $1,379 in monthly sales versus Starter.',
      source: 'https://polar.sh/docs/merchant-of-record/fees'
    },
    {
      key: 'polar-growth', name: 'Polar (Growth)', kind: 'merchant-of-record',
      percent: 3.6, fixed: 0.35, monthly: 100, intlPct: 1.5, payoutFeePct: 0, payoutCap: null,
      note: '$100/month. Pays off above roughly $5,634 in monthly sales versus Starter.',
      source: 'https://polar.sh/docs/merchant-of-record/fees'
    },
    {
      key: 'polar-scale', name: 'Polar (Scale)', kind: 'merchant-of-record',
      percent: 3.4, fixed: 0.3, monthly: 400, intlPct: 1.5, payoutFeePct: 0, payoutCap: null,
      note: '$400/month. Pays off above roughly $19,048 in monthly sales versus Starter.',
      source: 'https://polar.sh/docs/merchant-of-record/fees'
    },
    {
      key: 'stripe', name: 'Stripe (direct)', kind: 'payment-processor',
      percent: 2.9, fixed: 0.3, monthly: 0, intlPct: 1.5, payoutFeePct: 0, payoutCap: null,
      note: '2.9% + $0.30 per successful domestic card, +1.5% international. You are the seller, so sales tax and refunds are your responsibility.',
      source: 'https://stripe.com/pricing'
    },
    {
      key: 'rapidapi', name: 'RapidAPI marketplace', kind: 'marketplace',
      percent: 25, fixed: 0, monthly: 0, intlPct: 0, payoutFeePct: 2, payoutCap: 20,
      note: 'Flat 25% marketplace fee, then a PayPal payout fee of about 2% (capped at $20 per payout). Payouts land about a month after month end.',
      source: 'https://docs.rapidapi.com/docs/payouts-and-finance'
    },
    {
      key: 'apify', name: 'Apify Store', kind: 'marketplace',
      percent: 20, fixed: 0, monthly: 0, intlPct: 0, payoutFeePct: 0, payoutCap: null,
      note: 'Apify keeps 20% of Actor revenue; platform usage costs (compute, proxies, storage) are deducted from the payout as well.',
      source: 'https://docs.apify.com/actors/monetize/pricing-and-costs'
    },
    {
      key: 'custom', name: 'Custom / other', kind: 'custom',
      percent: 5, fixed: 0.5, monthly: 0, intlPct: 1.5, payoutFeePct: 0, payoutCap: null,
      note: 'Enter the rates your provider charges. Percentages are applied to the amount charged.',
      source: ''
    }
  ];

  var SOURCES = [
    { label: 'OpenAI API pricing', url: 'https://platform.openai.com/docs/pricing' },
    { label: 'Claude platform pricing', url: 'https://platform.claude.com/docs/en/about-claude/pricing' },
    { label: 'Gemini API pricing', url: 'https://ai.google.dev/gemini-api/docs/pricing' },
    { label: 'Polar fees', url: 'https://polar.sh/docs/merchant-of-record/fees' },
    { label: 'Stripe pricing', url: 'https://stripe.com/pricing' },
    { label: 'RapidAPI payouts & fees', url: 'https://docs.rapidapi.com/docs/payouts-and-finance' },
    { label: 'Apify monetization', url: 'https://docs.apify.com/actors/monetize/pricing-and-costs' }
  ];

  function getModel(id) {
    for (var i = 0; i < MODELS.length; i++) {
      if (MODELS[i].id === id) return MODELS[i];
    }
    return null;
  }

  function getPlatform(key) {
    for (var i = 0; i < PLATFORMS.length; i++) {
      if (PLATFORMS[i].key === key) return PLATFORMS[i];
    }
    return null;
  }

  return {
    verifiedDate: VERIFIED_DATE,
    models: MODELS,
    modelNotes: MODEL_NOTES,
    platforms: PLATFORMS,
    sources: SOURCES,
    getModel: getModel,
    getPlatform: getPlatform
  };
});
