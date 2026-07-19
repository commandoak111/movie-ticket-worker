// Global State
let currentData = null;
let currentFilter = 'all';
let hasTriggeredAlarm = false;
let audioCtx = null;

// DOM Elements
const banner = document.getElementById('alertBanner');
const bannerIcon = document.getElementById('bannerIcon');
const bannerTitle = document.getElementById('bannerTitle');
const bannerMessage = document.getElementById('bannerMessage');
const lastCheckedText = document.getElementById('lastCheckedText');
const showtimeContainer = document.getElementById('showtimeContainer');
const showCountBadge = document.getElementById('showCountBadge');
const theaterGrid = document.getElementById('theaterGrid');
const theaterCountBadge = document.getElementById('theaterCountBadge');
const seatQtySelect = document.getElementById('seatQtySelect');
const seatCategorySelect = document.getElementById('seatCategorySelect');

const alarmToggle = document.getElementById('alarmToggle');
const autoLaunchToggle = document.getElementById('autoLaunchToggle');
const testAudioBtn = document.getElementById('testAudioBtn');
const simulateBtn = document.getElementById('simulateBtn');
const testMobileBtn = document.getElementById('testMobileBtn');
const mobileTestStatus = document.getElementById('mobileTestStatus');
const testWaBtn = document.getElementById('testWaBtn');
const waPhoneInput = document.getElementById('waPhone');
const waApiKeyInput = document.getElementById('waApiKey');
const waTestStatus = document.getElementById('waTestStatus');
const cloudGuideBtn = document.getElementById('cloudGuideBtn');

const filterChips = document.querySelectorAll('.chip');

// Web Audio API synth alarm
function playLoudAlarm() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';

    const now = audioCtx.currentTime;
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.exponentialRampToValueAtTime(1760, now + 0.3);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.6);

    osc2.frequency.setValueAtTime(1108, now);
    osc2.frequency.exponentialRampToValueAtTime(2217, now + 0.3);

    gainNode.gain.setValueAtTime(0.3, now);
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + 1.2);

    osc1.connect(gainNode);
    osc2.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.2);
    osc2.stop(now + 1.2);
  } catch (err) {
    console.error('Audio playback error:', err);
  }
}

function parseHourFromTimeStr(timeStr) {
  const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return 12;
  let hours = parseInt(match[1], 10);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return hours;
}

function isShowInFilter(timeStr, filter) {
  if (filter === 'all') return true;
  const hour = parseHourFromTimeStr(timeStr);
  if (filter === 'morning' && hour >= 8 && hour < 12) return true;
  if (filter === 'matinee' && hour >= 12 && hour < 16) return true;
  if (filter === 'evening' && hour >= 16 && hour < 20) return true;
  if (filter === 'night' && (hour >= 20 || hour < 4)) return true;
  return false;
}

function renderTheaters(theaters) {
  if (!theaters || theaters.length === 0) return;
  theaterCountBadge.textContent = `${theaters.length} Theaters Live`;
  theaterGrid.innerHTML = theaters.map(t => `
    <div class="theater-card-item ${t.released ? 'released' : ''}">
      <div class="theater-info">
        <h4>${t.name}</h4>
        <p>${t.released ? '🎉 BOOKINGS RELEASED!' : '⏳ Monitoring live...'}</p>
      </div>
      <span class="status-badge ${t.released ? 'open' : 'waiting'}">
        ${t.released ? 'OPEN' : 'WAITING'}
      </span>
    </div>
  `).join('');
}

function renderDashboard(data) {
  currentData = data;

  if (data.lastChecked) {
    lastCheckedText.textContent = `Last Check: ${data.lastChecked}`;
  }

  if (data.theaterStatusList) {
    renderTheaters(data.theaterStatusList);
  }

  if (data.isAvailable) {
    banner.className = 'alert-banner available';
    bannerIcon.textContent = '🎉';
    bannerTitle.textContent = 'TICKETS OPEN NOW!';
    bannerMessage.textContent = data.statusMessage || 'Jananayagan showtimes are live at Velachery!';

    if (!hasTriggeredAlarm) {
      hasTriggeredAlarm = true;
      if (alarmToggle.checked) {
        playLoudAlarm();
        setTimeout(playLoudAlarm, 700);
        setTimeout(playLoudAlarm, 1400);
      }
      if (autoLaunchToggle.checked && data.showtimes && data.showtimes.length > 0) {
        window.open(data.showtimes[0].link, '_blank');
      }
    }
  } else {
    hasTriggeredAlarm = false;
    banner.className = 'alert-banner waiting';
    bannerIcon.textContent = '⏳';
    bannerTitle.textContent = 'MONITORING MULTI-THEATER RELEASE';
    bannerMessage.textContent = data.statusMessage;
  }

  const shows = data.showtimes || [];
  const filteredShows = shows.filter(s => isShowInFilter(s.time, currentFilter));

  showCountBadge.textContent = `${filteredShows.length} Shows (${currentFilter.toUpperCase()})`;

  if (filteredShows.length === 0) {
    if (data.isAvailable) {
      showtimeContainer.innerHTML = `
        <div class="empty-state">
          <p>No showtimes match the selected filter "${currentFilter}".</p>
          <small>Try selecting "All Shows" above!</small>
        </div>
      `;
    } else {
      showtimeContainer.innerHTML = `
        <div class="empty-state">
          <div class="spinner"></div>
          <p>Waiting for showtime release tonight...</p>
          <small>Once released, instant 1-click booking buttons for each showtime will appear here!</small>
        </div>
      `;
    }
  } else {
    showtimeContainer.innerHTML = filteredShows.map(show => `
      <a href="${show.link}" target="_blank" class="showtime-btn">
        <span class="showtime-time">${show.time}</span>
        <span class="showtime-platform">${show.theaterName || 'BookMyShow'}</span>
      </a>
    `).join('');
  }
}

function connectSSE() {
  const evtSource = new EventSource('/api/stream');

  evtSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      renderDashboard(data);
    } catch (e) {
      console.error('Failed to parse SSE payload', e);
    }
  };

  evtSource.onerror = () => {
    evtSource.close();
    setTimeout(connectSSE, 5000);
  };
}

function setupEventListeners() {
  filterChips.forEach(chip => {
    chip.addEventListener('click', () => {
      filterChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.dataset.filter;
      if (currentData) renderDashboard(currentData);
    });
  });

  seatQtySelect.addEventListener('change', async () => {
    fetch('/api/config/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetSeats: seatQtySelect.value })
    });
  });

  testAudioBtn.addEventListener('click', () => {
    playLoudAlarm();
  });

  testMobileBtn.addEventListener('click', async () => {
    mobileTestStatus.className = 'test-status';
    mobileTestStatus.textContent = 'Sending test notification...';
    try {
      const res = await fetch('/api/test-mobile-push', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        mobileTestStatus.className = 'test-status success';
        mobileTestStatus.textContent = '✅ Notification sent! Check your phone.';
      } else {
        mobileTestStatus.className = 'test-status error';
        mobileTestStatus.textContent = '⚠️ Failed to send mobile alert.';
      }
    } catch (err) {
      mobileTestStatus.className = 'test-status error';
      mobileTestStatus.textContent = '⚠️ Request error.';
    }
  });

  testWaBtn.addEventListener('click', async () => {
    const phone = waPhoneInput.value.trim();
    const apiKey = waApiKeyInput.value.trim();

    if (!phone || !apiKey) {
      waTestStatus.className = 'test-status error';
      waTestStatus.textContent = '⚠️ Enter Phone & CallMeBot API key first.';
      return;
    }

    waTestStatus.className = 'test-status';
    waTestStatus.textContent = 'Sending WhatsApp message...';

    try {
      const res = await fetch('/api/test-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, apiKey })
      });
      const data = await res.json();
      if (data.success) {
        waTestStatus.className = 'test-status success';
        waTestStatus.textContent = '✅ WhatsApp message sent!';
      } else {
        waTestStatus.className = 'test-status error';
        waTestStatus.textContent = '⚠️ WhatsApp send failed.';
      }
    } catch (e) {
      waTestStatus.className = 'test-status error';
      waTestStatus.textContent = '⚠️ Network error.';
    }
  });

  cloudGuideBtn.addEventListener('click', () => {
    alert(`📖 24/7 FREE CLOUD DEPLOYMENT GUIDE:\n\n1. Open your browser to https://render.com or https://replit.com (both 100% free).\n2. Upload your 'cloud-worker.js' file.\n3. Click 'Run'!\n\nYour cloud worker will scan 24/7 and send instant push notifications to your phone (ntfy.sh/jananayagan_velachery_pvr) even if your laptop is completely off!`);
  });

  simulateBtn.addEventListener('click', async () => {
    const isSimulating = simulateBtn.classList.contains('active-sim');
    const newState = !isSimulating;

    if (newState) {
      simulateBtn.classList.add('active-sim');
      simulateBtn.textContent = '⏹️ Stop Simulation';
    } else {
      simulateBtn.classList.remove('active-sim');
      simulateBtn.textContent = '⚡ Simulate Ticket Release';
    }

    try {
      await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable: newState })
      });
    } catch (err) {
      console.error('Simulation request failed:', err);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  connectSSE();
});
