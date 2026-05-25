const BASE_URL = 'https://query2.finance.yahoo.com/v10/finance/quoteSummary/';
const CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const DEFAULT_HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'Mozilla/5.0 (compatible; InvestmentAnalyzer/1.0; +https://example.com)'
};

const getValue = (obj, path) => path.reduce((current, key) => (current && key in current ? current[key] : null), obj);
const formatValue = (value) => {
  if (value == null) return null;
  if (typeof value === 'object') {
    return value.fmt ?? (value.raw != null ? String(value.raw) : null);
  }
  return String(value);
};

const fetchJson = async (url) => {
  const response = await fetch(url, { headers: DEFAULT_HEADERS });
  if (!response.ok) {
    throw new Error(`Yahoo Finance request failed with ${response.status}`);
  }
  return response.json();
};

const percent = (from, to) => {
  if (from == null || to == null || from === 0) return null;
  return `${(((to - from) / from) * 100).toFixed(2)}%`;
};

exports.handler = async function (event) {
  try {
    const symbol = event.queryStringParameters?.symbol?.trim();
    if (!symbol) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Missing symbol query parameter.' })
      };
    }

    const crumb = event.queryStringParameters?.crumb?.trim();
    const crumbParam = crumb ? `&crumb=${encodeURIComponent(crumb)}` : '';

    const modules = [
      'assetProfile',
      'defaultKeyStatistics',
      'fundProfile',
      'financialData',
      'price',
      'fundPerformance'
    ].join(',');

    const summary = await fetchJson(`${BASE_URL}${encodeURIComponent(symbol)}?modules=${modules}`);
    const result = summary.quoteSummary?.result?.[0];

    if (!result) {
      return {
        statusCode: 404,
        body: JSON.stringify({ error: 'No quote data returned from Yahoo Finance.' })
      };
    }

    const assetProfile = result.assetProfile ?? {};
    const fundProfile = result.fundProfile ?? {};
    const defaultKeyStatistics = result.defaultKeyStatistics ?? {};
    const price = result.price ?? {};
    const fundPerformance = result.fundPerformance ?? {};

    const expenseRatio = formatValue(getValue(fundProfile, ['expenseRatio']));
    const sharpeRatio =
      formatValue(getValue(defaultKeyStatistics, ['sharpeRatio'])) || formatValue(getValue(fundPerformance, ['sharpeRatio']));

    const chartPayload = await fetchJson(
      `${CHART_URL}${encodeURIComponent(symbol)}?range=1y&interval=1d${crumbParam}`
    );

    const chart = chartPayload.chart?.result?.[0] ?? {};
    const timestamps = chart.timestamp ?? [];
    const closes = chart.indicators?.quote?.[0]?.close ?? [];
    const lastClose = closes.at(-1) ?? null;
    const firstClose = closes[0] ?? null;
    const indexAt = (index) => closes[index] ?? null;

    const yearStartIndex = timestamps.findIndex((timestamp) => {
      const date = new Date(timestamp * 1000);
      return date.getFullYear() === new Date().getFullYear();
    });

    const performance = {
      '1y': percent(firstClose, lastClose),
      '3m': percent(indexAt(Math.max(0, closes.length - 65)), lastClose),
      '6m': percent(indexAt(Math.max(0, closes.length - 130)), lastClose),
      ytd: yearStartIndex >= 0 ? percent(indexAt(yearStartIndex), lastClose) : null
    };

    const closeDate = new Date((getValue(price, ['regularMarketTime']) ?? Date.now()) * 1000)
      .toISOString()
      .slice(0, 10);

    return {
      statusCode: 200,
      body: JSON.stringify({
        symbol: symbol.toUpperCase(),
        name: formatValue(getValue(price, ['longName'])) || formatValue(getValue(price, ['shortName'])) || symbol.toUpperCase(),
        description: assetProfile.longBusinessSummary || assetProfile.description || null,
        expenseRatio,
        sharpeRatio,
        performance,
        closeDate
      })
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error instanceof Error ? error.message : 'Unexpected server error.' })
    };
  }
};
