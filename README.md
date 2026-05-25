# Investment Analyzer

A simple React single-page app that fetches Yahoo Finance metrics through a Netlify serverless function and stores snapshots in browser local storage by closing date.

## Features

- Enter ticker symbols and save a symbol list
- Fetch name, description, expense ratio, Sharpe ratio, and performance metrics
- Store retrieved quote snapshots by closing date in local storage
- PWA support with service worker and manifest for mobile install
- Local development with Netlify functions proxying `/api/getQuote`

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the app:
   ```bash
   npm run dev
   ```
3. Open the URL shown by Netlify Dev (usually `http://localhost:8888`).

## Notes

- The serverless function uses Yahoo Finance query endpoints as a proxy to avoid CORS issues.
- The app saves symbol snapshots keyed by the Yahoo closing date returned by the API.
- Install the PWA on supported devices by using the browser install prompt.

## Deployment

This project is structured for Netlify deployment with `netlify/functions` and `netlify.toml`.

## File structure

- `src/` — React app and PWA registration
- `public/` — static site assets and manifest
- `netlify/functions/getQuote.js` — serverless Yahoo Finance proxy
- `vite.config.ts` — Vite + PWA plugin config
