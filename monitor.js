const https = require('https');
const url = require('url');
const { exec } = require('child_process');

const NTFY_TOPIC = 'jananayagan_velachery_pvr';
const CHECK_INTERVAL_MS = 15000;

const THEATERS = [
  { name: 'PVR: Grand Mall, Velachery', url: 'https://in.bookmyshow.com/chennai/cinemas/pvr-grand-mall-velachery/PVRG' },
  { name: 'Luxe / PVR: Phoenix Marketcity, Velachery', url: 'https://in.bookmyshow.com/chennai/cinemas/luxe-cinemas-phoenix-market-city-velachery/LXCH' },
  { name: 'AGS Cinemas, Velachery', url: 'https://in.bookmyshow.com/chennai/cinemas/ags-cinemas-velachery/AGSV' },
  { name: 'PVR: Heritage ECR, Uthandi', url: 'https://in.bookmyshow.com/chennai/cinemas/pvr-heritage-ecr-chennai/PVRE' }
];

console.log('================================================================');
console.log('🎬 JANANAYAGAN PRO MULTI-THEATER TERMINAL MONITOR');
console.log(`📍 Targets (${THEATERS.length}) : PVR Grand Mall, Luxe Phoenix, AGS Velachery, PVR ECR`);
console.log(`📱 Mobile Push  : https://ntfy.sh/${NTFY_TOPIC}`);
console.log('⏳ Polling Rate : Every 15 seconds');
console.log('================================================================\n');

function triggerSystemBeepAndOpenBrowser(targetUrl) {
  const psSoundCommand = `powershell -c "[console]::beep(1000, 400); [console]::beep(1400, 400); [console]::beep(1800, 600)"`;
  exec(psSoundCommand, (err) => {
    if (err) console.error('Beep error:', err.message);
  });

  const openBrowserCmd = `start "" "${targetUrl}"`;
  exec(openBrowserCmd, (err) => {
    if (err) console.error('Browser open error:', err.message);
  });
}

function sendNtfyMobilePush(title, message, clickUrl) {
  return new Promise((resolve) => {
    const ntfyUrl = `https://ntfy.sh/${NTFY_TOPIC}`;
    const parsed = url.parse(ntfyUrl);
    const cleanTitle = title.replace(/[^\x00-\x7F]/g, "").trim() || "Jananayagan Ticket Alert";

    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.path,
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Title': cleanTitle,
        'Priority': '5',
        'Tags': 'movie,ticket,bell',
        'Click': clickUrl || THEATERS[0].url
      },
      timeout: 8000
    }, (res) => {
      resolve({ success: res.statusCode === 200 });
    });

    req.on('error', (err) => resolve({ success: false, error: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout' }); });
    req.write(message);
    req.end();
  });
}

let alertedTheaters = new Set();

function fetchUrl(targetUrl) {
  return new Promise((resolve) => {
    const parsed = url.parse(targetUrl);
    const options = {
      hostname: parsed.hostname,
      path: parsed.path,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      },
      timeout: 10000
    };

    const req = https.get(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ success: true, body }));
    });

    req.on('error', (err) => resolve({ success: false, error: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout' }); });
  });
}

async function checkNow() {
  const timestamp = new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour12: true });

  for (const theater of THEATERS) {
    const result = await fetchUrl(theater.url);
    if (result.success && result.body) {
      const htmlLower = result.body.toLowerCase();
      const isFound = htmlLower.includes('jananayagan') || htmlLower.includes('jana nayagan') || htmlLower.includes('jananayaka');

      if (isFound) {
        console.log(`\n🎉 [${timestamp}] TICKETS ARE OPEN AT ${theater.name}!`);
        if (!alertedTheaters.has(theater.name)) {
          alertedTheaters.add(theater.name);
          console.log(`🚨 Triggering System Beep & Launching Browser Direct Booking Page...`);
          triggerSystemBeepAndOpenBrowser(theater.url);
          console.log(`📱 Sending Mobile Push Notification via ntfy.sh/${NTFY_TOPIC}...`);
          sendNtfyMobilePush(
            `Jananayagan OPEN at ${theater.name}!`,
            `Booking is live for Jananayagan at ${theater.name}! Tap to book.`,
            theater.url
          );
        }
      }
    }
  }

  console.log(`[${timestamp}] ⏳ Monitoring live across ${THEATERS.length} Velachery/Chennai theaters. Next check in 15s.`);
}

checkNow();
setInterval(checkNow, CHECK_INTERVAL_MS);
