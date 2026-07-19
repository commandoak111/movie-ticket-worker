const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// Multi-Theater Configuration for Velachery & Chennai
const THEATERS = [
  { id: 'pvr-grand-mall', name: 'PVR: Grand Mall, Velachery', code: 'PVRG', url: 'https://in.bookmyshow.com/chennai/cinemas/pvr-grand-mall-velachery/PVRG', primary: true },
  { id: 'luxe-phoenix', name: 'Luxe / PVR: Phoenix Marketcity, Velachery', code: 'LUXE', url: 'https://in.bookmyshow.com/chennai/cinemas/luxe-cinemas-phoenix-market-city-velachery/LXCH', primary: false },
  { id: 'ags-velachery', name: 'AGS Cinemas, Velachery', code: 'AGSV', url: 'https://in.bookmyshow.com/chennai/cinemas/ags-cinemas-velachery/AGSV', primary: false },
  { id: 'pvr-ecr', name: 'PVR: Heritage ECR, Uthandi', code: 'PVRE', url: 'https://in.bookmyshow.com/chennai/cinemas/pvr-heritage-ecr-chennai/PVRE', primary: false }
];

const MONITOR_CONFIG = {
  movieName: 'Jananayagan',
  location: 'Chennai',
  theaters: THEATERS,
  ntfyTopic: 'jananayagan_velachery_pvr',
  whatsappApiKey: '', // Optional CallMeBot API key
  whatsappPhone: '',  // Optional CallMeBot phone number
  targetSeats: 2,
  targetCategory: 'PREMIUM',
  checkIntervalMs: 15000
};

let currentStatus = {
  isAvailable: false,
  movieFound: false,
  releasedTheaters: [],
  theaterStatusList: THEATERS.map(t => ({ id: t.id, name: t.name, url: t.url, released: false, showtimes: [] })),
  showtimes: [],
  lastChecked: null,
  statusMessage: 'Scanning PVR Grand Mall & nearby Velachery theaters for Jananayagan...',
  simulationMode: false,
  mobileAlertSent: false
};

let sseClients = [];

function sendSSE(data) {
  sseClients.forEach(res => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  });
}

function sendNtfyMobilePush(title, message, clickUrl) {
  return new Promise((resolve) => {
    const ntfyUrl = `https://ntfy.sh/${MONITOR_CONFIG.ntfyTopic}`;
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

function sendWhatsAppMessage(phone, apiKey, message) {
  if (!phone || !apiKey) return Promise.resolve({ success: false, reason: 'No WhatsApp Config' });
  return new Promise((resolve) => {
    const encodedMsg = encodeURIComponent(message);
    const targetUrl = `https://api.callmebot.com/whatsapp.php?phone=${phone}&text=${encodedMsg}&apikey=${apiKey}`;
    const parsed = url.parse(targetUrl);

    const req = https.get({
      hostname: parsed.hostname,
      path: parsed.path,
      timeout: 8000
    }, (res) => {
      resolve({ success: res.statusCode === 200 });
    });

    req.on('error', (err) => resolve({ success: false, error: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout' }); });
  });
}

function fetchUrl(targetUrl) {
  return new Promise((resolve) => {
    const parsedUrl = url.parse(targetUrl);
    const options = {
      hostname: parsedUrl.hostname,
      path: parsedUrl.path,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      timeout: 8000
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

async function performCheck() {
  const timestamp = new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour12: true });
  currentStatus.lastChecked = timestamp;

  if (currentStatus.simulationMode) {
    currentStatus.statusMessage = '🚨 SIMULATION ACTIVE: Tickets simulated as OPEN at PVR Grand Mall Velachery!';
    sendSSE(currentStatus);
    return;
  }

  let totalReleased = [];
  let allShowtimes = [];

  for (const theater of THEATERS) {
    const res = await fetchUrl(theater.url);
    let isFound = false;
    let detectedShows = [];

    if (res.success && res.body) {
      const htmlLower = res.body.toLowerCase();
      isFound = htmlLower.includes('jananayagan') || htmlLower.includes('jana nayagan') || htmlLower.includes('jananayaka');
      
      const showtimeRegex = /(\d{1,2}:\d{2}\s*(?:AM|PM))/gi;
      const matches = res.body.match(showtimeRegex) || [];
      const uniqueShows = [...new Set(matches)];

      if (uniqueShows.length > 0) {
        detectedShows = uniqueShows.map(t => ({
          time: t.toUpperCase(),
          link: `${theater.url}?qty=${MONITOR_CONFIG.targetSeats}`,
          theaterName: theater.name,
          platform: 'BookMyShow'
        }));
      }
    }

    const tIndex = currentStatus.theaterStatusList.findIndex(t => t.id === theater.id);
    if (tIndex !== -1) {
      currentStatus.theaterStatusList[tIndex].released = isFound || detectedShows.length > 0;
      currentStatus.theaterStatusList[tIndex].showtimes = detectedShows;
    }

    if (isFound || detectedShows.length > 0) {
      totalReleased.push(theater.name);
      allShowtimes.push(...detectedShows);
    }
  }

  currentStatus.releasedTheaters = totalReleased;
  currentStatus.showtimes = allShowtimes;

  if (totalReleased.length > 0) {
    currentStatus.isAvailable = true;
    currentStatus.movieFound = true;
    currentStatus.statusMessage = `🎉 TICKETS OPEN at ${totalReleased.join(', ')}!`;

    if (!currentStatus.mobileAlertSent) {
      currentStatus.mobileAlertSent = true;
      const releaseMsg = `Jananayagan Tickets are OPEN at ${totalReleased.join(', ')}! Click to book now.`;
      
      sendNtfyMobilePush(
        'Jananayagan Tickets OPEN!',
        releaseMsg,
        THEATERS[0].url
      );

      if (MONITOR_CONFIG.whatsappPhone && MONITOR_CONFIG.whatsappApiKey) {
        sendWhatsAppMessage(
          MONITOR_CONFIG.whatsappPhone,
          MONITOR_CONFIG.whatsappApiKey,
          `🚨 JANANAYAGAN RELEASE ALERT: Tickets open at ${totalReleased[0]}! Book now: ${THEATERS[0].url}`
        );
      }
    }
  } else {
    currentStatus.isAvailable = false;
    currentStatus.movieFound = false;
    currentStatus.mobileAlertSent = false;
    currentStatus.statusMessage = `Monitoring live across ${THEATERS.length} Velachery/Chennai theaters as of ${timestamp}...`;
  }

  sendSSE(currentStatus);
}

setInterval(performCheck, MONITOR_CONFIG.checkIntervalMs);
performCheck();

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;

  if (pathname === '/api/config') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(MONITOR_CONFIG));
  }

  if (pathname === '/api/config/update' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        if (payload.targetSeats) MONITOR_CONFIG.targetSeats = parseInt(payload.targetSeats, 10);
        if (payload.whatsappPhone !== undefined) MONITOR_CONFIG.whatsappPhone = payload.whatsappPhone;
        if (payload.whatsappApiKey !== undefined) MONITOR_CONFIG.whatsappApiKey = payload.whatsappApiKey;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, config: MONITOR_CONFIG }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  if (pathname === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(currentStatus));
  }

  if (pathname === '/api/test-mobile-push' && req.method === 'POST') {
    sendNtfyMobilePush(
      'TEST ALERT: Jananayagan Tracker',
      'This is a test notification from your Jananayagan multi-theater ticket monitor!',
      THEATERS[0].url
    ).then(result => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    });
    return;
  }

  if (pathname === '/api/test-whatsapp' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const phone = payload.phone || MONITOR_CONFIG.whatsappPhone;
        const apiKey = payload.apiKey || MONITOR_CONFIG.whatsappApiKey;

        sendWhatsAppMessage(
          phone,
          apiKey,
          '🔔 TEST ALERT: Jananayagan Ticket Tracker WhatsApp Notification is connected!'
        ).then(result => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result));
        });
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  if (pathname === '/api/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    sseClients.push(res);
    res.write(`data: ${JSON.stringify(currentStatus)}\n\n`);
    req.on('close', () => {
      sseClients = sseClients.filter(client => client !== res);
    });
    return;
  }

  if (pathname === '/api/simulate' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        currentStatus.simulationMode = !!payload.enable;

        if (currentStatus.simulationMode) {
          currentStatus.isAvailable = true;
          currentStatus.movieFound = true;
          currentStatus.releasedTheaters = [THEATERS[0].name, THEATERS[1].name];
          currentStatus.showtimes = [
            { time: '10:15 AM', link: `${THEATERS[0].url}?qty=${MONITOR_CONFIG.targetSeats}`, theaterName: THEATERS[0].name, platform: 'BookMyShow' },
            { time: '02:30 PM', link: `${THEATERS[0].url}?qty=${MONITOR_CONFIG.targetSeats}`, theaterName: THEATERS[0].name, platform: 'BookMyShow' },
            { time: '06:45 PM', link: `${THEATERS[0].url}?qty=${MONITOR_CONFIG.targetSeats}`, theaterName: THEATERS[0].name, platform: 'BookMyShow' },
            { time: '10:00 PM', link: `${THEATERS[0].url}?qty=${MONITOR_CONFIG.targetSeats}`, theaterName: THEATERS[0].name, platform: 'BookMyShow' }
          ];
          currentStatus.statusMessage = `🚨 [SIMULATION TEST] TICKETS RELEASED FOR JANANAYAGAN AT ${THEATERS[0].name}!`;

          sendNtfyMobilePush(
            'SIMULATION TEST: Jananayagan Tickets OPEN!',
            `Simulation Test: Tickets are live for ${THEATERS[0].name}!`,
            THEATERS[0].url
          );
        } else {
          currentStatus.isAvailable = false;
          currentStatus.movieFound = false;
          currentStatus.releasedTheaters = [];
          currentStatus.showtimes = [];
          currentStatus.mobileAlertSent = false;
          currentStatus.statusMessage = 'Simulation disabled. Resuming multi-theater live monitoring...';
        }
        performCheck();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, status: currentStatus }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'text/html';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Internal Error');
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`🎬 Jananayagan Multi-Theater Tracker running at http://localhost:${PORT}`);
  console.log(`📍 Theaters Monitored: PVR Grand Mall, Luxe Phoenix, AGS Velachery, PVR ECR`);
  console.log(`📱 Mobile Push  : Subscribe at https://ntfy.sh/${MONITOR_CONFIG.ntfyTopic}`);
  console.log(`=======================================================`);
});
