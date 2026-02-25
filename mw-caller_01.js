"use strict";

const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const ccxt = require('ccxt');

// Twilio setup
// Replace with your Twilio credentials
const accountSid = '';
const authToken = '';
const client = require('twilio')(accountSid, authToken);
const studioFlowSid = '';
const fromNumber = '+';
const toNumber = '+';

// CCXT MEXC futures client
const MEXC_FUTURES = new ccxt.mexc({
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  options: { defaultType: 'swap' },
});

// Global error handlers
process.on('uncaughtException', err => console.error('Uncaught Exception:', err));
process.on('unhandledRejection', (reason, promise) => console.error('Unhandled Rejection:', reason));

// Load alert configs from external file
const CONFIG_PATH = path.join(__dirname, '0_notification-config.json');
let alertConfigs = [];
let lastConfigMTime = null;

function loadAlertConfigs() {
  try {
    const stats = fs.statSync(CONFIG_PATH);
    const mtime = stats.mtimeMs;

    if (lastConfigMTime !== mtime) {
      const rawData = fs.readFileSync(CONFIG_PATH);
      alertConfigs = JSON.parse(rawData);
      lastConfigMTime = mtime;
      console.log('[INFO] Alert config reloaded.');
    }
  } catch (err) {
    console.error('Failed to load alert config:', err);
  }
}

// Send an alert via Twilio Studio
function sendAlert() {
  client.studio.v2.flows(studioFlowSid)
    .executions
    .create({ to: toNumber, from: fromNumber })
    .then(exec => console.log('Alert sent, execution SID:', exec.sid))
    .catch(err => console.error('Twilio error:', err));
}

// Main price-checking function
async function checkMEXCFutures() {
  loadAlertConfigs();

  try {
    const tickers = await MEXC_FUTURES.fetchTickers();

    for (const { enabled, symbol, down, up } of alertConfigs) {
      if (!enabled) continue;

      const data = tickers[symbol];
      if (!data) continue;

      const { last, info } = data;
      const indexPrice = info.indexPrice;
      const fundingRate = (info.fundingRate * 100).toFixed(3);
      const tempPricePct = ((indexPrice / last) * 100).toFixed(1);

      console.log(
        `MEXC FUTURES ${tempPricePct}%  ${symbol}  I: ${indexPrice}  L: ${last}  Funding: ${fundingRate}%  Vol: ${data.baseVolume}`
      );

      if (indexPrice > up) {
        console.log(`!!! Price alert: ${symbol} is above ${up}, at ${indexPrice}`);
        sendAlert();
        clearInterval(timer);
        return;
      }

      if (indexPrice < down) {
        console.log(`!!! Price alert: ${symbol} is below ${down}, at ${indexPrice}`);
        sendAlert();
        clearInterval(timer);
        return;
      }
    }
  } catch (error) {
    console.error('Error fetching or processing tickers:', error);
  }
}

// Schedule periodic checks
let timer = setInterval(checkMEXCFutures, 60000);
// Run immediately on start
checkMEXCFutures(); 