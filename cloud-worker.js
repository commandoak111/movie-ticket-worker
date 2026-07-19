/**
 * Standalone 24/7 Sleep-Proof Cloud Worker for Jananayagan Ticket Release
 * Can be deployed for FREE to Render.com, Replit.com, or Railway.app!
 */

const https = require('https');
const url = require('url');

const NTFY_TOPIC = 'jananayagan_velachery_pvr';
const CHECK_INTERVAL_MS = 15000; // Check every 15 seconds

const THEATERS = [
  { name: 'PVR: Grand Mall, Velachery', url: 'https://in.bookmyshow.com/chennai/cinemas/pvr-grand-mall-velachery/PVRG' },
  { name: 'Luxe / PVR: Phoenix Marketcity, Velachery', url: 'https://in.bookmyshow.com/chennai/cinemas/luxe-cinemas-phoenix-market-city-velachery/LXCH' },
  { name: 'AGS Cinemas, Velachery', url: 'https://in.bookmyshow.com/chennai/cinemas/ags-cinemas-velachery/AGSV' },
  { name: 'PVR: Heritage ECR, Uthandi', url: 'https://in.bookmyshow.com/chennai/cinemas/pvr-heritage-ecr-chennai/PVRE' }
];

console.log('================================================================');
console.log('☁️ 24/7 SLEEP-PROOF CLOUD TICKET WORKER RUNNING');
console.log(`📱 Push Topic : https://ntfy.sh/${NTFY_TOPIC}`);
console.log(`📍 Theaters   : Velachery & Chennai Locations (${THEATERS.length})`);
console.log('================================================================\n');

function sendNtfyPush(title, message, clickUrl) {
  return new Promise((resolve) => {
    const target = `https://ntfy.sh/${NTFY_TOPIC}`;
    const parsed = url.parse(target);
    const cleanTitle = title.replace(/[^\x00-\x7F]/g, "").trim() || "Jananayagan Ticket Alert";

    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Title': cleanTitle,
        'Priority': '5',
        'Tags': 'movie,ticket,fire',
        'Click': clickUrl || THEATERS[0].url
      },
      timeout: 8000
    }, (res) => resolve(res.statusCode === 200));

    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.write(message);
    req.end();
  });
}

function fetchUrl(targetUrl) {
  return new Promise((resolve) => {
    const parsed = url.parse(targetUrl);
    const req = https.get({
      hostname: parsed.hostname,
      path: parsed.path,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      },
      timeout: 8000
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ success: true, body }));
    });

    req.on('error', (err) => resolve({ success: false, error: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout' }); });
  });
}

let notifiedTheaters = new Set();

async function checkAllTheaters() {
  const timestamp = new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour12: true });

  for (const theater of THEATERS) {
    const result = await fetchUrl(theater.url);
    if (result.success && result.body) {
      const htmlLower = result.body.toLowerCase();
      const isFound = htmlLower.includes('jananayagan') || htmlLower.includes('jana nayagan') || htmlLower.includes('jananayaka');

      if (isFound && !notifiedTheaters.has(theater.name)) {
        notifiedTheaters.add(theater.name);
        console.log(`\n🎉 [${timestamp}] TICKETS OPEN AT ${theater.name}!`);
        sendNtfyPush(
          `Jananayagan OPEN at ${theater.name}!`,
          `Booking is LIVE for Jananayagan at ${theater.name}! Tap to book now.`,
          theater.url
        );
      }
    }
  }

  console.log(`[${timestamp}] ☁️ Cloud Scan OK. Active monitoring...`);
}

checkAllTheaters();
setInterval(checkAllTheaters, CHECK_INTERVAL_MS);
