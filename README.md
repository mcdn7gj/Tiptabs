# Tiptabs

Tiptabs is a Flask-backed currency converter with a React and Ant Design interface. It uses free reference rates from [Frankfurter](https://frankfurter.dev/) (no API key required). These rates are published reference rates, not live trading quotes.

## Run locally

1. Create a virtual environment and install the Python package: `pip install -e .`
2. Build the frontend from `Tiptabs/Angular/TiptabsJS`: `npm install` then `npm run build`.
3. Start the app from the repository root: `python -m Tiptabs.main`.
4. Open <http://localhost:5000>.

The first rate fetch runs when the app starts. Rates refresh hourly by default. The in-memory cache serves the most recent successful rates if Frankfurter is temporarily unavailable; freshness warnings appear when cached data is older than 48 hours. The default provider base is EUR.

## Docker

`docker compose up --build` builds the React frontend and Python image, then serves the app on port 5000. The rate cache is process-local; Redis is not required for this single-container configuration.

## API

- `GET /api/currencies` returns the currency codes currently available in cache.
- `GET /api/rates?base=USD` returns `{ "base", "rates", "date", "stale" }`. Rates are normalized to the requested base.
- `GET /health` returns service health.

Rates are unavailable until the initial provider fetch completes. The UI offers a retry. A provider failure after a successful fetch leaves cached data available and marks it stale after the configured freshness window.

## Configuration

Copy `.env.example` to `.env` for local overrides. Set `FRANKFURTER_ENDPOINT`, `STARTING_RATE`, `FOREX_REFRESH_SECONDS` (default 3600), `FOREX_FRESHNESS_SECONDS` (default 172800), and optionally `APP_PORT` / `APP_HOST`. Do not commit `.env` or put credentials in it unless the integration requires them; Frankfurter is keyless.

## Tests

Run `python -m unittest discover -s tests -p 'test*.py'` from the repository root. Tests use deterministic fixtures and make no provider network calls.
