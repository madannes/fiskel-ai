const DEFAULT_HEADERS = {
  Accept: 'text/html',
  'User-Agent': 'Mozilla/5.0 (compatible; InvestmentAnalyzer/1.0; +https://example.com)'
};

exports.handler = async function () {
  try {
    const response = await fetch('https://finance.yahoo.com/quote/AAPL?p=AAPL', {
      headers: DEFAULT_HEADERS
    });

    if (!response.ok) {
      return {
        statusCode: response.status,
        body: JSON.stringify({ error: `Yahoo Finance crumb request failed with ${response.status}` })
      };
    }

    const html = await response.text();
    const match = html.match(/"CrumbStore":\{"crumb":"((?:\\.|[^"\\])*)"\}/);
    if (!match?.[1]) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: 'Unable to find Yahoo Finance crumb in HTML response.' })
      };
    }

    const crumb = JSON.parse(`"${match[1]}"`);
    return {
      statusCode: 200,
      body: JSON.stringify({ crumb })
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error instanceof Error ? error.message : 'Unexpected server error.' })
    };
  }
};
