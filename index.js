/**
 * Phone Widget — SillyTavern Extension
 * index.js
 *
 * วางไฟล์นี้ใน: SillyTavern/public/scripts/extensions/third-party/phone-widget/
 */

import { getContext, extension_settings, saveSettingsDebounced } from '../../../../extensions.js';
import { substituteParams, eventSource, event_types } from '../../../../../script.js';

const EXT_NAME = 'phone-widget';

// ── Default Settings ─────────────────────────────────────
const defaultSettings = {
  notes: [],
  playlist: [],
  petType: null,
  petName: '',
  petStats: { hunger: 70, happy: 80, clean: 60 },
  petLog: [],
  balance: 12450,
  transactions: [
    { label: 'รับเงินเดือน', amount: 25000, date: '1 เม.ย.' },
    { label: 'ค่าเช่า',      amount: -6000, date: '1 เม.ย.' },
    { label: 'ซื้อกาแฟ',    amount: -80,   date: 'เมื่อวาน' },
    { label: 'โอนเงิน',     amount: -500,  date: 'เมื่อวาน' },
  ],
  weatherCity: 'กรุงเทพมหานคร',
  weatherDesc: 'แดดออกบางส่วน ☀️',
  weatherSeason: 'หน้าร้อน',
  weatherTemp: 28,
  userPhone: '+66-098-765-4321',
  userEmoji: '😊',
  userName: 'ผู้เล่น',
  wallpaperIndex: 0,
  darkMode: false,
  // per-char data keyed by charName
  charData: {},
};

// ── Per-char structure ────────────────────────────────────
function defaultCharData(charName, charEmoji = '🌸') {
  return {
    emoji: charEmoji,
    igPosts: [
      { img: '🌸', caption: `วันนี้อากาศดีมาก ✨`, likes: 284, comments: ['สวยมาก!', 'ชอบเลย~'] },
      { img: '🌟', caption: `ขอบคุณที่ติดตามนะ`, likes: 152, comments: ['💕', 'เยี่ยมมาก'] },
    ],
    igStory: { emoji: '🌸', caption: `สวัสดียามเช้า~ ✨` },
    igFollowers: Math.floor(Math.random() * 5000) + 800,
    igFollowing: Math.floor(Math.random() * 500) + 100,
    igChats: [{ sender: charName, msg: `สวัสดี! ยินดีที่ได้รู้จักค่ะ 🌸`, time: '10:30' }],
    lineChats: [{ sender: charName, msg: `หวัดดีจ้า 👋`, time: '10:00' }],
    tweets: [
      { priv: 'public', text: `วันนี้ดีใจมากที่ได้เจอแฟนๆ 💕 #เก่ง`, likes: 310, rts: 42, comments: ['รักเลย!', '555+'] },
    ],
    tiktoks: [
      { emoji: '🕺', desc: `ลองเต้นตามเทรนด์ใหม่นะ~ 🎵 #dance`, likes: '124K', coms: '980' },
    ],
  };
}

// ── State ─────────────────────────────────────────────────
const ST = {
  settings: null,
  currentPage: 'home',
  currentChar: null,       // charName of active char
  currentCharData: null,   // ref to settings.charData[currentChar]
  igChatTarget: null,      // charName of open IG DM
  lineChatTarget: null,
  tweetPrivacy: 'public',
  playing: false,
  currentTrack: 0,
  musicSecs: 0,
  musicDur: 240,
  musicInterval: null,
  petDecayTimer: null,
  callTimer: null,
  callSecs: 0,
  storyTimer: null,
};

// ── Helpers ───────────────────────────────────────────────
function save() {
  extension_settings[EXT_NAME] = ST.settings;
  saveSettingsDebounced();
}

function getCharName() {
  try {
    const ctx = getContext();
    return ctx?.name2 || substituteParams('{{char}}') || 'Char';
  } catch { return 'Char'; }
}

function getNPCs() {
  // Returns list of NPC names from context (personas / group members)
  try {
    const ctx = getContext();
    const members = ctx?.members || [];
    return members
      .filter(m => m.name !== getCharName())
      .map(m => ({ name: m.name, emoji: '👤' }));
  } catch { return []; }
}

function ensureCharData(charName) {
  if (!ST.settings.charData[charName]) {
    ST.settings.charData[charName] = defaultCharData(charName);
    save();
  }
  return ST.settings.charData[charName];
}

function timeNow() {
  const d = new Date();
  return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
}

const THAI_MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const THAI_DAYS   = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์'];

// ── Bootstrap ─────────────────────────────────────────────
jQuery(async () => {
  // Load settings
  if (!extension_settings[EXT_NAME]) extension_settings[EXT_NAME] = structuredClone(defaultSettings);
  ST.settings = extension_settings[EXT_NAME];
  // Fill missing defaults
  for (const [k, v] of Object.entries(defaultSettings)) {
    if (ST.settings[k] === undefined) ST.settings[k] = structuredClone(v);
  }

  // Inject CSS link (style.css loaded via manifest)
  // Build HTML
  $('body').append(buildPhoneHTML());

  // FAB click
  $('#st-phone-fab').on('click', togglePhone);

  // Listen for character change
  eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => {
    const name = getCharName();
    if (name !== ST.currentChar) {
      ST.currentChar = name;
      ST.currentCharData = ensureCharData(name);
      if ($('#st-phone-overlay').hasClass('ph-open')) refreshCurrentPage();
    }
  });

  // Clock
  updateClock();
  setInterval(updateClock, 15000);
});

// ── HTML Builder ──────────────────────────────────────────
function buildPhoneHTML() {
  return `
<button id="st-phone-fab" title="เปิดโทรศัพท์">📱</button>

<div id="st-phone-overlay">
  <div id="st-phone">

    <!-- Status bar -->
    <div class="ph-statusbar">
      <span id="ph-clock-sm">12:00</span>
      <span style="display:flex;gap:6px;">🔋 📶</span>
    </div>

    <!-- Screen -->
    <div class="ph-screen" id="ph-screen">

      ${buildHome()}
      ${buildIG()}
      ${buildIGDM()}
      ${buildIGChat()}
      ${buildIGProfile()}
      ${buildLINE()}
      ${buildLINEChat()}
      ${buildTikTok()}
      ${buildTwitter()}
      ${buildSettings()}
      ${buildNotes()}
      ${buildMusic()}
      ${buildWeather()}
      ${buildPet()}

      <!-- Overlays (absolute, inside screen) -->
      <div id="ph-story-ov"  class="ph-story-overlay"  style="display:none;"></div>
      <div id="ph-call-ov"   class="ph-call-overlay"   style="display:none;"></div>

    </div><!-- /ph-screen -->

    <!-- Bottom Nav -->
    <div class="ph-bottomnav">
      <button class="ph-navitem ph-nav-active" id="phnav-home"   onclick="phNav('home')"><span class="nav-ico">🏠</span><span class="nav-lbl">หน้าแรก</span></button>
      <button class="ph-navitem" id="phnav-ig"     onclick="phNav('ig')"><span class="nav-ico">📷</span><span class="nav-lbl">IG</span></button>
      <button class="ph-navitem" id="phnav-line"   onclick="phNav('line')"><span class="nav-ico">💬</span><span class="nav-lbl">LINE</span></button>
      <button class="ph-navitem" id="phnav-music"  onclick="phNav('music')"><span class="nav-ico">🎧</span><span class="nav-lbl">เพลง</span></button>
      <button class="ph-navitem" id="phnav-close"  onclick="togglePhone()"><span class="nav-ico">✕</span><span class="nav-lbl">ปิด</span></button>
    </div>

  </div><!-- /st-phone -->
</div><!-- /st-phone-overlay -->`;
}

// ─── Page Templates ───────────────────────────────────────
function buildHome() {
  return `<div class="ph-page ph-active" id="ph-page-home">
  <div class="ph-wallpaper" id="ph-wallpaper">
    <div class="ph-clock" id="ph-clock">12:00</div>
    <div class="ph-datestr" id="ph-datestr">วันนี้</div>
  </div>
  <div class="ph-app-grid">
    ${appIcon('📷','ig','Instagram','linear-gradient(135deg,#f09433,#dc2743,#bc1888)')}
    ${appIcon('💬','line','LINE','#06c755')}
    ${appIcon('🎵','tiktok','TikTok','#010101')}
    ${appIcon('🐦','twitter','Twitter','#1da1f2')}
    ${appIcon('⚙️','settings','ตั้งค่า','linear-gradient(135deg,#7b85a8,#4a5270)')}
    ${appIcon('📝','notes','บันทึก','linear-gradient(135deg,#fbbf24,#f59e0b)')}
    ${appIcon('🎧','music','เพลง','linear-gradient(135deg,#6c8fff,#a78bfa)')}
    ${appIcon('🌤️','weather','อากาศ','linear-gradient(135deg,#38bdf8,#6c8fff)')}
    ${appIcon('🐾','pet','เลี้ยงสัตว์','linear-gradient(135deg,#a8e6cf,#6ec6a0)')}
  </div>
</div>`;
}

function appIcon(ico, page, label, bg) {
  return `<div class="ph-app-icon" onclick="phShow('${page}')">
    <div class="ph-app-img" style="background:${bg};">${ico}</div>
    <div class="ph-app-lbl">${label}</div>
  </div>`;
}

function buildIG() {
  return `<div class="ph-page" id="ph-page-ig">
  <div class="ph-ig-header">
    <span class="ph-ig-logo">Instagram</span>
    <div style="display:flex;gap:10px;">
      <button class="ph-icon-btn" onclick="phShow('ig-dm')">💌</button>
      <button class="ph-icon-btn" onclick="phShow('ig-profile')">👤</button>
      <button class="ph-icon-btn" onclick="phShow('home')">←</button>
    </div>
  </div>
  <div class="ph-story-row" id="ph-ig-stories"></div>
  <div style="flex:1;overflow-y:auto;" id="ph-ig-feed"></div>
</div>`;
}

function buildIGDM() {
  return `<div class="ph-page" id="ph-page-ig-dm">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('ig')">←</button>
    <span>ข้อความ Direct</span>
  </div>
  <div style="flex:1;overflow-y:auto;" id="ph-ig-dm-list"></div>
</div>`;
}

function buildIGChat() {
  return `<div class="ph-page" id="ph-page-ig-chat">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('ig-dm')">←</button>
    <span id="ph-ig-chat-name">แชท</span>
  </div>
  <div class="ph-chat-msgs" id="ph-ig-chat-msgs"></div>
  <div class="ph-chat-input-row">
    <button class="ph-icon-btn">📸</button>
    <input class="ph-chat-input" id="ph-ig-chat-input" placeholder="ข้อความ..." />
    <button class="ph-send-btn" id="ph-ig-send-btn">➤</button>
  </div>
</div>`;
}

function buildIGProfile() {
  return `<div class="ph-page" id="ph-page-ig-profile">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('ig')">←</button>
    <span>โปรไฟล์</span>
  </div>
  <div style="flex:1;overflow-y:auto;" id="ph-ig-profile-content"></div>
</div>`;
}

function buildLINE() {
  return `<div class="ph-page" id="ph-page-line">
  <div class="ph-line-header">
    <span>💬</span><span>LINE</span>
    <button class="ph-icon-btn" style="margin-left:auto;color:#fff;" onclick="phShow('home')">⬅</button>
  </div>
  <div style="flex:1;overflow-y:auto;" id="ph-line-contacts"></div>
</div>`;
}

function buildLINEChat() {
  return `<div class="ph-page" id="ph-page-line-chat">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('line')">←</button>
    <span id="ph-line-chat-name">แชท</span>
    <div style="margin-left:auto;display:flex;gap:8px;">
      <button class="ph-icon-btn" id="ph-line-voice-btn">📞</button>
      <button class="ph-icon-btn" id="ph-line-video-btn">📹</button>
    </div>
  </div>
  <div class="ph-chat-msgs" id="ph-line-chat-msgs"></div>
  <div class="ph-chat-input-row">
    <button class="ph-icon-btn" id="ph-line-loc-btn">📍</button>
    <input class="ph-chat-input" id="ph-line-chat-input" placeholder="ข้อความ..." />
    <button class="ph-icon-btn" id="ph-line-sticker-btn">😊</button>
    <button class="ph-send-btn" id="ph-line-send-btn">➤</button>
  </div>
</div>`;
}

function buildTikTok() {
  return `<div class="ph-page" id="ph-page-tiktok" style="background:#000;padding:0;">
  <div style="flex:1;overflow-y:auto;scroll-snap-type:y mandatory;" id="ph-tt-feed"></div>
  <div class="ph-tt-bottomnav">
    <div class="ph-tt-navitem"><span class="t-ico">🏠</span><span>หน้าแรก</span></div>
    <div class="ph-tt-navitem"><span class="t-ico">🔍</span><span>ค้นหา</span></div>
    <div class="ph-tt-navitem" onclick="phShow('home')"><div style="width:40px;height:28px;background:#fff;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:18px;">➕</div></div>
    <div class="ph-tt-navitem"><span class="t-ico">🔔</span><span>แจ้งเตือน</span></div>
    <div class="ph-tt-navitem"><span class="t-ico">👤</span><span>โปรไฟล์</span></div>
  </div>
</div>`;
}

function buildTwitter() {
  return `<div class="ph-page" id="ph-page-twitter">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('home')">←</button>
    <span style="color:#1da1f2;">🐦 Twitter</span>
  </div>
  <div class="ph-compose-area">
    <textarea class="ph-compose-ta" id="ph-tw-compose" placeholder="มีอะไรอยากบอก?" rows="3"></textarea>
    <div class="ph-compose-row">
      <div class="ph-privacy-group">
        <button class="ph-privacy-btn active" id="ph-tw-pub">🌍 สาธารณะ</button>
        <button class="ph-privacy-btn" id="ph-tw-priv">🔒 ส่วนตัว</button>
      </div>
      <button class="ph-tweet-btn" id="ph-tw-post-btn">ทวีต</button>
    </div>
  </div>
  <div style="flex:1;overflow-y:auto;" id="ph-tw-feed"></div>
</div>`;
}

function buildSettings() {
  return `<div class="ph-page" id="ph-page-settings">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('home')">←</button>
    <span>⚙️ ตั้งค่า</span>
  </div>
  <div style="flex:1;overflow-y:auto;padding-bottom:14px;">
    <div class="ph-separator">บัญชีผู้ใช้</div>
    <div class="ph-settings-section">
      <div class="ph-settings-item" id="ph-set-profile">
        <div class="ph-settings-ico" style="background:#e8f0ff;">👤</div>
        <div class="ph-settings-lbl" id="ph-set-username">โปรไฟล์ผู้เล่น</div>
        <div class="ph-settings-val">แก้ไข ›</div>
      </div>
      <div class="ph-settings-item" id="ph-set-phone-item">
        <div class="ph-settings-ico" style="background:#fff3e0;">📞</div>
        <div class="ph-settings-lbl">เบอร์โทรศัพท์</div>
        <div class="ph-settings-val" id="ph-set-phone-val">+66-xxx-xxx</div>
      </div>
      <div class="ph-settings-item" id="ph-set-balance-item">
        <div class="ph-settings-ico" style="background:#e8f5e9;">💰</div>
        <div class="ph-settings-lbl">ยอดเงินในบัญชี</div>
        <div class="ph-settings-val" id="ph-set-balance-val">฿12,450</div>
      </div>
    </div>
    <div class="ph-separator">การปรับแต่ง</div>
    <div class="ph-settings-section">
      <div class="ph-settings-item" id="ph-set-wallpaper">
        <div class="ph-settings-ico" style="background:#f3e8ff;">🎨</div>
        <div class="ph-settings-lbl">พื้นหลังโทรศัพท์</div>
        <div class="ph-settings-val">เปลี่ยน ›</div>
      </div>
      <div class="ph-settings-item">
        <div class="ph-settings-ico" style="background:#e3f2fd;">🌙</div>
        <div class="ph-settings-lbl">โหมดกลางคืน</div>
        <label class="ph-toggle"><input type="checkbox" id="ph-dark-toggle"><span class="ph-toggle-slider"></span></label>
      </div>
    </div>
    <div class="ph-separator">ธุรกรรมล่าสุด</div>
    <div class="ph-settings-section" id="ph-transactions"></div>
  </div>
</div>`;
}

function buildNotes() {
  return `<div class="ph-page" id="ph-page-notes">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('home')">←</button>
    <span>📝 บันทึกความจำ</span>
  </div>
  <div style="flex:1;overflow-y:auto;" id="ph-notes-list"></div>
  <div class="ph-chat-input-row">
    <input class="ph-chat-input" id="ph-note-input" placeholder="เพิ่มบันทึก..."/>
    <button class="ph-add-btn" id="ph-note-add-btn" style="border-radius:12px;">บันทึก</button>
  </div>
</div>`;
}

function buildMusic() {
  return `<div class="ph-page" id="ph-page-music">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('home')">←</button>
    <span>🎧 เพลง</span>
  </div>
  <div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;">
    <div class="ph-music-player">
      <div class="ph-music-cover" id="ph-music-cover">🎵</div>
      <div class="ph-music-title" id="ph-music-title">เลือกเพลง</div>
      <div class="ph-music-artist" id="ph-music-artist">ใส่ลิงก์ YouTube ด้านล่าง</div>
      <div class="ph-progress-wrap">
        <div class="ph-progress-bar" id="ph-progress-bar">
          <div class="ph-progress-fill" id="ph-progress-fill" style="width:0%"></div>
        </div>
        <div class="ph-progress-times"><span id="ph-music-cur">0:00</span><span id="ph-music-dur">0:00</span></div>
      </div>
      <div class="ph-music-controls">
        <button class="ph-music-ctrl-btn" id="ph-music-prev">⏮</button>
        <button class="ph-music-ctrl-btn" id="ph-music-shuffle">🔀</button>
        <button class="ph-music-play" id="ph-music-play">▶</button>
        <button class="ph-music-ctrl-btn" id="ph-music-repeat" style="opacity:0.45;">🔁</button>
        <button class="ph-music-ctrl-btn" id="ph-music-next">⏭</button>
      </div>
      <div class="ph-vol-row">🔈<input type="range" min="0" max="100" value="70" id="ph-vol-slider">🔊</div>
    </div>
    <div class="ph-playlist" id="ph-playlist"></div>
  </div>
  <div class="ph-add-music-row">
    <input class="ph-url-input" id="ph-music-url" placeholder="วาง YouTube URL เพลงที่ชอบ..." />
    <button class="ph-add-btn" id="ph-music-add-btn">+ เพิ่ม</button>
  </div>
</div>`;
}

function buildWeather() {
  return `<div class="ph-page" id="ph-page-weather">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('home')">←</button>
    <span>🌤️ สภาพอากาศ & วันที่</span>
  </div>
  <div style="flex:1;overflow-y:auto;">
    <div class="ph-weather-card">
      <div class="ph-w-city" id="ph-w-city">กรุงเทพมหานคร 📍</div>
      <div class="ph-w-temp" id="ph-w-temp">28°</div>
      <div class="ph-w-desc" id="ph-w-desc">แดดออกบางส่วน ☀️</div>
      <div class="ph-w-details">
        <div class="ph-w-detail"><div class="ph-w-detail-lbl">ความชื้น</div><div class="ph-w-detail-val" id="ph-w-humid">72%</div></div>
        <div class="ph-w-detail"><div class="ph-w-detail-lbl">ลม</div><div class="ph-w-detail-val" id="ph-w-wind">12 km/h</div></div>
        <div class="ph-w-detail"><div class="ph-w-detail-lbl">ฤดูกาล</div><div class="ph-w-detail-val" id="ph-w-season">หน้าร้อน</div></div>
        <div class="ph-w-detail"><div class="ph-w-detail-lbl">เดือน</div><div class="ph-w-detail-val" id="ph-w-month">เมษายน</div></div>
      </div>
    </div>
    <div class="ph-cal-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:14px;font-weight:800;color:var(--ph-text);">ปฏิทิน</span>
        <span style="font-size:13px;font-weight:700;color:var(--ph-accent);" id="ph-cal-label"></span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-bottom:4px;">
        ${['อา','จ','อ','พ','พฤ','ศ','ส'].map(d=>`<div class="ph-cal-dow">${d}</div>`).join('')}
      </div>
      <div class="ph-cal-grid" id="ph-cal-grid"></div>
    </div>
    <div class="ph-w-setup">
      <div class="ph-w-setup-title">ตั้งค่าโลกของฉัน</div>
      <input class="ph-w-input" id="ph-w-city-in"    placeholder="สถานที่ (เช่น กรุงเทพ, โตเกียว)" />
      <input class="ph-w-input" id="ph-w-weather-in" placeholder="สภาพอากาศ (เช่น ฝนตก, แดดออก)" />
      <input class="ph-w-input" id="ph-w-season-in"  placeholder="ฤดูกาล (เช่น หน้าฝน, หน้าหนาว)" />
      <button class="ph-w-update-btn" id="ph-w-update-btn">อัปเดตสภาพอากาศ 🌤️</button>
    </div>
  </div>
</div>`;
}

function buildPet() {
  return `<div class="ph-page" id="ph-page-pet">
  <div class="ph-navbar">
    <button class="ph-back" onclick="phShow('home')">←</button>
    <span>🐾 เลี้ยงสัตว์แก้เบื่อ</span>
  </div>
  <!-- Select screen -->
  <div id="ph-pet-select" style="flex:1;overflow-y:auto;">
    <div class="ph-empty" style="padding-top:16px;">เลือกสัตว์เลี้ยงของคุณ 🐾</div>
    <div class="ph-pet-select">
      ${[['🐱','แมว'],['🐶','หมา'],['🐰','กระต่าย'],['🐹','แฮมสเตอร์'],['🦊','หมาจิ้งจอก'],['🐻','หมี'],['🐼','แพนด้า'],['🐸','กบ'],['🐧','เพนกวิน']]
        .map(([e,n])=>`<div class="ph-pet-choice" data-emoji="${e}" data-name="${n}">${e}</div>`).join('')}
    </div>
  </div>
  <!-- Game screen -->
  <div id="ph-pet-game" style="flex:1;display:none;flex-direction:column;overflow:hidden;">
    <div class="ph-pet-stage">
      <div class="ph-pet-emoji" id="ph-pet-emoji">🐱</div>
    </div>
    <div class="ph-pet-bars">
      <div class="ph-pet-bar"><div class="ph-pet-bar-lbl">🍖 หิว</div><div class="ph-pet-bar-track"><div class="ph-pet-bar-fill hunger-fill" id="ph-pet-hunger" style="width:70%"></div></div></div>
      <div class="ph-pet-bar"><div class="ph-pet-bar-lbl">💜 สุข</div><div class="ph-pet-bar-track"><div class="ph-pet-bar-fill happy-fill"  id="ph-pet-happy"  style="width:80%"></div></div></div>
      <div class="ph-pet-bar"><div class="ph-pet-bar-lbl">🛁 สะอาด</div><div class="ph-pet-bar-track"><div class="ph-pet-bar-fill clean-fill"  id="ph-pet-clean"  style="width:60%"></div></div></div>
    </div>
    <div class="ph-pet-actions">
      <button class="ph-pet-btn" style="background:#fde68a;color:#92400e;" data-action="feed">🍖 ให้อาหาร</button>
      <button class="ph-pet-btn" style="background:#bfdbfe;color:#1e40af;" data-action="bath">🛁 อาบน้ำ</button>
      <button class="ph-pet-btn" style="background:#ddd6fe;color:#5b21b6;" data-action="brush">🪮 แปรงขน</button>
      <button class="ph-pet-btn" style="background:#bbf7d0;color:#14532d;" data-action="walk">🚶 เดินเล่น</button>
      <button class="ph-pet-btn" style="background:#fecaca;color:#7f1d1d;" data-action="tease">😈 แกล้ง</button>
      <button class="ph-pet-btn" style="background:#e0f2fe;color:#0c4a6e;" data-action="play">🎾 เล่น</button>
    </div>
    <div class="ph-pet-log" id="ph-pet-log"></div>
    <button id="ph-pet-reset" style="margin:8px 14px;background:none;border:0.5px solid var(--ph-border);border-radius:10px;padding:8px;font-size:12px;cursor:pointer;color:var(--ph-muted);font-family:var(--ph-font);">เปลี่ยนสัตว์เลี้ยง</button>
  </div>
</div>`;
}

// ── Page Navigation ───────────────────────────────────────
window.phShow = function(page) {
  $('.ph-page').removeClass('ph-active');
  $(`#ph-page-${page}`).addClass('ph-active');
  ST.currentPage = page;
  refreshCurrentPage(page);
};

window.phNav = function(tab) {
  $('.ph-navitem').removeClass('ph-nav-active');
  $(`#phnav-${tab}`).addClass('ph-nav-active');
  phShow(tab);
};

function refreshCurrentPage(page) {
  page = page || ST.currentPage;
  const char = getCharName();
  ST.currentChar = char;
  ST.currentCharData = ensureCharData(char);

  switch (page) {
    case 'ig':          renderIG();          break;
    case 'ig-dm':       renderIGDMList();    break;
    case 'ig-profile':  renderIGProfile();   break;
    case 'line':        renderLINEContacts();break;
    case 'tiktok':      renderTikTok();      break;
    case 'twitter':     renderTwitter();     break;
    case 'settings':    renderSettings();    break;
    case 'notes':       renderNotes();       break;
    case 'music':       renderPlaylist();    break;
    case 'weather':     renderWeather();     break;
    case 'pet':         renderPetSelect();   break;
  }
}

// ── Toggle Phone ──────────────────────────────────────────
window.togglePhone = function() {
  const ov = document.getElementById('st-phone-overlay');
  const isOpen = ov.classList.contains('ph-open');
  ov.classList.toggle('ph-open', !isOpen);
  if (!isOpen) {
    ST.currentChar = getCharName();
    ST.currentCharData = ensureCharData(ST.currentChar);
    initAllPages();
  }
};

function initAllPages() {
  updateClock();
  renderSettings();
  renderNotes();
  renderPlaylist();
  renderWeather();
  renderCalendar();
  if (ST.settings.petType) showPetGame();
  bindEvents();
}

// ── Clock ─────────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  const t = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  $('#ph-clock, #ph-clock-sm').text(t);
  $('#ph-datestr').text(`วัน${THAI_DAYS[now.getDay()]}ที่ ${now.getDate()} ${THAI_MONTHS[now.getMonth()]} ${now.getFullYear() + 543}`);
  $('#ph-w-month').text(THAI_MONTHS[now.getMonth()]);
}

// ── Bind Events ───────────────────────────────────────────
function bindEvents() {
  // IG send
  $('#ph-ig-send-btn').off('click').on('click', sendIGMsg);
  $('#ph-ig-chat-input').off('keydown').on('keydown', e => { if (e.key === 'Enter') sendIGMsg(); });

  // LINE send
  $('#ph-line-send-btn').off('click').on('click', sendLINEMsg);
  $('#ph-line-chat-input').off('keydown').on('keydown', e => { if (e.key === 'Enter') sendLINEMsg(); });
  $('#ph-line-voice-btn').off('click').on('click', () => startCall('voice'));
  $('#ph-line-video-btn').off('click').on('click', () => startCall('video'));
  $('#ph-line-sticker-btn').off('click').on('click', sendSticker);
  $('#ph-line-loc-btn').off('click').on('click', shareLocation);

  // Twitter
  $('#ph-tw-pub').off('click').on('click', () => setPrivacy('public'));
  $('#ph-tw-priv').off('click').on('click', () => setPrivacy('private'));
  $('#ph-tw-post-btn').off('click').on('click', postTweet);

  // Settings
  $('#ph-set-profile').off('click').on('click', editProfile);
  $('#ph-set-phone-item').off('click').on('click', () => alert('เบอร์: ' + ST.settings.userPhone));
  $('#ph-set-balance-item').off('click').on('click', showBalance);
  $('#ph-set-wallpaper').off('click').on('click', changeWallpaper);
  $('#ph-dark-toggle').off('change').on('change', function() {
    ST.settings.darkMode = this.checked;
    $('#st-phone').attr('data-dark', this.checked ? '1' : '0');
    save();
  });
  $('#ph-dark-toggle').prop('checked', ST.settings.darkMode);
  $('#st-phone').attr('data-dark', ST.settings.darkMode ? '1' : '0');

  // Notes
  $('#ph-note-add-btn').off('click').on('click', addNote);
  $('#ph-note-input').off('keydown').on('keydown', e => { if (e.key === 'Enter') addNote(); });

  // Music
  $('#ph-music-play').off('click').on('click', togglePlay);
  $('#ph-music-prev').off('click').on('click', prevTrack);
  $('#ph-music-next').off('click').on('click', nextTrack);
  $('#ph-music-shuffle').off('click').on('click', shufflePlay);
  $('#ph-music-repeat').off('click').on('click', toggleRepeat);
  $('#ph-music-add-btn').off('click').on('click', addMusic);
  $('#ph-music-url').off('keydown').on('keydown', e => { if (e.key === 'Enter') addMusic(); });
  $('#ph-progress-bar').off('click').on('click', seekMusic);

  // Weather
  $('#ph-w-update-btn').off('click').on('click', updateWeather);

  // Pet
  $(document).off('click', '.ph-pet-choice').on('click', '.ph-pet-choice', function() {
    selectPet($(this).data('emoji'), $(this).data('name'));
  });
  $(document).off('click', '.ph-pet-btn').on('click', '.ph-pet-btn', function() {
    doPetAction($(this).data('action'));
  });
  $('#ph-pet-emoji').off('click').on('click', petTap);
  $('#ph-pet-reset').off('click').on('click', resetPet);
}

// ══════════════════════════════════════════════════════════
//  INSTAGRAM
// ══════════════════════════════════════════════════════════
function renderIG() {
  renderIGStories();
  renderIGFeed();
}

function renderIGStories() {
  const cd = ST.currentCharData;
  const name = ST.currentChar;
  const npcs = getNPCs();

  let html = `<div class="ph-story-item" onclick="phIGAddStory()">
    <div class="ph-story-ring"><div class="ph-story-inner" style="font-size:18px;">➕</div></div>
    <div class="ph-story-name">สตอรี่ฉัน</div>
  </div>`;

  // Main char story
  html += storyItem(name, cd.emoji, cd.igStory);

  // NPC stories
  npcs.forEach(n => {
    const nd = ensureCharData(n.name);
    html += storyItem(n.name, nd.emoji, nd.igStory);
  });

  $('#ph-ig-stories').html(html);
}

function storyItem(name, emoji, story) {
  const safe = JSON.stringify(story).replace(/'/g, "\\'");
  return `<div class="ph-story-item" onclick="phViewStory('${escQ(name)}','${emoji}',${safe})">
    <div class="ph-story-ring"><div class="ph-story-inner">${emoji}</div></div>
    <div class="ph-story-name">${name}</div>
  </div>`;
}

window.phViewStory = function(name, emoji, story) {
  const ov = document.getElementById('ph-story-ov');
  ov.innerHTML = `
    <div class="ph-story-bar"><div class="ph-story-bar-fill" id="ph-sb-fill"></div></div>
    <div class="ph-story-user">${name}</div>
    <div class="ph-story-emoji">${story.emoji || emoji}</div>
    <div class="ph-story-cap">${story.caption || ''}</div>
    <button class="ph-story-close" onclick="phCloseStory()">ปิด ✕</button>`;
  ov.style.display = 'flex';
  setTimeout(() => { const f = document.getElementById('ph-sb-fill'); if (f) f.style.width = '100%'; }, 50);
  ST.storyTimer = setTimeout(phCloseStory, 5200);
};
window.phCloseStory = function() {
  document.getElementById('ph-story-ov').style.display = 'none';
  clearTimeout(ST.storyTimer);
};
window.phIGAddStory = function() {
  const txt = prompt('ข้อความในสตอรี่:');
  if (txt) toast('โพสต์สตอรี่แล้ว! ✨');
};

function renderIGFeed() {
  const cd = ST.currentCharData;
  const npcs = getNPCs();
  let posts = [];

  // Char posts
  cd.igPosts.forEach((p, i) => {
    posts.push({ ...p, author: ST.currentChar, emoji: cd.emoji, idx: `c-${i}` });
  });
  // NPC posts
  npcs.forEach(n => {
    const nd = ensureCharData(n.name);
    nd.igPosts.forEach((p, i) => posts.push({ ...p, author: n.name, emoji: nd.emoji, idx: `n-${n.name}-${i}` }));
  });
  // Shuffle a bit
  posts = posts.sort(() => Math.random() - 0.5);

  const html = posts.map(p => `
    <div class="ph-ig-post">
      <div class="ph-ig-post-hdr">
        <div class="ph-avatar" style="background:linear-gradient(135deg,#f09433,#bc1888);color:#fff;">${p.emoji}</div>
        <div><div style="font-size:13px;font-weight:800;color:var(--ph-text);">${p.author}</div>
          <div style="font-size:10px;color:var(--ph-muted);">เมื่อกี้</div></div>
        <button class="ph-icon-btn" style="margin-left:auto;">⋯</button>
      </div>
      <div class="ph-ig-post-img">${p.img}</div>
      <div class="ph-ig-post-actions">
        <button class="ph-ig-action" data-idx="${p.idx}" data-type="like">🤍</button>
        <button class="ph-ig-action" data-idx="${p.idx}" data-type="comment">💬</button>
        <button class="ph-ig-action" data-idx="${p.idx}" data-type="share">📤</button>
      </div>
      <div class="ph-ig-likes">${p.likes.toLocaleString()} ถูกใจ</div>
      <div class="ph-ig-caption"><b>${p.author}</b> ${p.caption}</div>
      <div style="padding:0 14px 10px;">
        ${p.comments.map(c=>`<div style="font-size:11px;color:var(--ph-muted);padding:1px 0;">${c}</div>`).join('')}
      </div>
    </div>`).join('');

  $('#ph-ig-feed').html(html);

  // Like/comment
  $(document).off('click', '.ph-ig-action').on('click', '.ph-ig-action', function() {
    const type = $(this).data('type');
    if (type === 'like') { $(this).text('❤️'); }
    if (type === 'comment') {
      const txt = prompt('เขียนคอมเมนต์:');
      if (txt) toast('คอมเมนต์แล้ว: ' + txt);
    }
  });
}

function renderIGDMList() {
  const cd = ST.currentCharData;
  const npcs = getNPCs();
  let items = [{ name: ST.currentChar, emoji: cd.emoji, chats: cd.igChats }];
  npcs.forEach(n => {
    const nd = ensureCharData(n.name);
    items.push({ name: n.name, emoji: nd.emoji, chats: nd.igChats });
  });

  const html = items.map(it => {
    const last = it.chats[it.chats.length - 1];
    return `<div class="ph-list-item" data-chatname="${escQ(it.name)}">
      <div class="ph-avatar" style="background:linear-gradient(135deg,#f09433,#bc1888);color:#fff;">${it.emoji}</div>
      <div>
        <div class="ph-item-name">${it.name}</div>
        <div class="ph-item-preview">${last ? last.msg.substring(0,30) : 'เริ่มแชท...'}</div>
      </div>
      <div class="ph-item-time">${last ? last.time : ''}</div>
    </div>`;
  }).join('');

  $('#ph-ig-dm-list').html(html);
  $(document).off('click', '#ph-ig-dm-list .ph-list-item').on('click', '#ph-ig-dm-list .ph-list-item', function() {
    openIGChat($(this).data('chatname'));
  });
}

function openIGChat(name) {
  ST.igChatTarget = name;
  $('#ph-ig-chat-name').text(name);
  renderIGChatMsgs();
  phShow('ig-chat');
}

function renderIGChatMsgs() {
  const cd = ST.settings.charData[ST.igChatTarget] || ST.currentCharData;
  const msgs = cd.igChats || [];
  const html = msgs.map(m => `<div class="ph-bubble ${m.sender === ST.currentChar || m.sender === ST.igChatTarget ? 'recv' : 'sent'}">${m.msg}</div>`).join('');
  $('#ph-ig-chat-msgs').html(html);
  document.getElementById('ph-ig-chat-msgs').scrollTop = 9999;
}

function sendIGMsg() {
  const input = document.getElementById('ph-ig-chat-input');
  const txt = input.value.trim();
  if (!txt) return;
  const cd = ST.settings.charData[ST.igChatTarget];
  if (!cd) return;
  cd.igChats.push({ sender: 'user', msg: txt, time: timeNow() });
  input.value = '';
  renderIGChatMsgs();
  save();
  const replies = ['อ่อ~ จริงๆ ด้วยนะ 😊','ฉันก็คิดแบบนั้น!','หิ ขำมาก 555','เดี๋ยวนะ ฉันยุ่งอยู่นิด~','💕','จริงเหรอ ไม่รู้มาก่อนเลย'];
  setTimeout(() => {
    cd.igChats.push({ sender: ST.igChatTarget, msg: replies[Math.floor(Math.random()*replies.length)], time: timeNow() });
    renderIGChatMsgs();
    save();
  }, 1100 + Math.random()*800);
}

function renderIGProfile() {
  const s = ST.settings;
  const cd = ST.currentCharData;
  const html = `
    <div class="ph-profile-card">
      <div class="ph-profile-hdr">
        <div class="ph-profile-avatar">${s.userEmoji}</div>
        <div class="ph-profile-name">${s.userName}</div>
        <div class="ph-profile-handle">@${s.userName.toLowerCase().replace(/\s/g,'_')}</div>
        <button class="ph-edit-btn" id="ph-ig-edit-btn">แก้ไขโปรไฟล์</button>
      </div>
      <div class="ph-profile-stats">
        <div class="ph-profile-stat"><div class="ph-stat-num">24</div><div class="ph-stat-lbl">โพสต์</div></div>
        <div class="ph-profile-stat"><div class="ph-stat-num">1.2k</div><div class="ph-stat-lbl">ผู้ติดตาม</div></div>
        <div class="ph-profile-stat"><div class="ph-stat-num">348</div><div class="ph-stat-lbl">ติดตาม</div></div>
      </div>
    </div>
    <div style="padding:10px 14px 4px;font-size:13px;font-weight:800;color:var(--ph-text);">โพสต์ของฉัน</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2px;padding:0 12px 12px;">
      ${['🌸','🌟','🎵','🌈','🍜','🌙','☀️','🎨','✨'].map(e=>`<div style="aspect-ratio:1;background:linear-gradient(135deg,#e0eaff,#f0d6ff);display:flex;align-items:center;justify-content:center;font-size:30px;border-radius:6px;cursor:pointer;">${e}</div>`).join('')}
    </div>
    <div style="padding:0 12px;font-size:13px;font-weight:800;color:var(--ph-text);margin-bottom:8px;">กำลังติดตาม ${ST.currentChar}</div>
    <div style="padding:0 12px 12px;">
      <div style="background:var(--ph-surface);border-radius:14px;padding:14px;display:flex;align-items:center;gap:12px;border:0.5px solid var(--ph-border);">
        <div style="font-size:32px;">${cd.emoji}</div>
        <div>
          <div style="font-size:13px;font-weight:800;color:var(--ph-text);">${ST.currentChar}</div>
          <div style="font-size:11px;color:var(--ph-muted);">ผู้ติดตาม ${cd.igFollowers?.toLocaleString() || '1.2k'} · โพสต์ ${cd.igPosts.length}</div>
        </div>
        <button onclick="phShow('ig')" style="margin-left:auto;background:var(--ph-accent);color:#fff;border:none;border-radius:10px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;font-family:var(--ph-font);">ดูโปรไฟล์</button>
      </div>
    </div>`;
  $('#ph-ig-profile-content').html(html);
  $('#ph-ig-edit-btn').on('click', editProfile);
}

// ══════════════════════════════════════════════════════════
//  LINE
// ══════════════════════════════════════════════════════════
function renderLINEContacts() {
  const cd = ST.currentCharData;
  const npcs = getNPCs();
  let contacts = [{ name: ST.currentChar, emoji: cd.emoji, chats: cd.lineChats }];
  npcs.forEach(n => {
    const nd = ensureCharData(n.name);
    contacts.push({ name: n.name, emoji: nd.emoji, chats: nd.lineChats });
  });

  const html = contacts.map(c => {
    const last = c.chats[c.chats.length-1];
    return `<div class="ph-list-item" data-contact="${escQ(c.name)}">
      <div class="ph-avatar" style="background:#06c755;color:#fff;">${c.emoji}</div>
      <div style="flex:1;">
        <div class="ph-item-name">${c.name}</div>
        <div class="ph-item-preview">${last ? last.msg.substring(0,35) : 'เริ่มแชท...'}</div>
      </div>
      <div class="ph-item-time">${last ? last.time : ''}</div>
    </div>`;
  }).join('');

  $('#ph-line-contacts').html(html);
  $(document).off('click','#ph-line-contacts .ph-list-item').on('click','#ph-line-contacts .ph-list-item', function() {
    openLINEChat($(this).data('contact'));
  });
}

function openLINEChat(name) {
  ST.lineChatTarget = name;
  $('#ph-line-chat-name').text(name);
  renderLINEChatMsgs();
  phShow('line-chat');
}

function renderLINEChatMsgs() {
  const cd = ST.settings.charData[ST.lineChatTarget];
  if (!cd) return;
  const html = cd.lineChats.map(m => `<div class="ph-bubble ${m.sender === 'user' ? 'sent' : 'recv'}">${m.msg}</div>`).join('');
  $('#ph-line-chat-msgs').html(html);
  document.getElementById('ph-line-chat-msgs').scrollTop = 9999;
}

function sendLINEMsg() {
  const input = document.getElementById('ph-line-chat-input');
  const txt = input.value.trim();
  if (!txt) return;
  const cd = ST.settings.charData[ST.lineChatTarget];
  if (!cd) return;
  cd.lineChats.push({ sender: 'user', msg: txt, time: timeNow() });
  input.value = '';
  renderLINEChatMsgs();
  save();
  const replies = ['โอเค~','ได้เลย! 👍','อ่อ เข้าใจ!','555+','รอแป๊บ','เห้ย จริงด้วย!','😊'];
  setTimeout(() => {
    cd.lineChats.push({ sender: ST.lineChatTarget, msg: replies[Math.floor(Math.random()*replies.length)], time: timeNow() });
    renderLINEChatMsgs();
    save();
  }, 900 + Math.random()*700);
}

function sendSticker() {
  const st = ['😍','🥰','😂','🎉','💕','🔥','✨','🌸','👍','😎'];
  const input = document.getElementById('ph-line-chat-input');
  input.value = st[Math.floor(Math.random()*st.length)];
  sendLINEMsg();
}

function shareLocation() {
  const cd = ST.settings.charData[ST.lineChatTarget];
  if (!cd) return;
  cd.lineChats.push({ sender: 'user', msg: `📍 ส่งพิกัดแล้ว: ${ST.settings.weatherCity}`, time: timeNow() });
  renderLINEChatMsgs();
  save();
}

function startCall(type) {
  const name = ST.lineChatTarget || ST.currentChar;
  const emoji = (ST.settings.charData[name] || ST.currentCharData).emoji;
  const ov = document.getElementById('ph-call-ov');
  ov.innerHTML = `
    <div style="text-align:center;">
      <div class="ph-call-avatar">${emoji}</div>
      <div class="ph-call-name">${name}</div>
      <div class="ph-call-status" id="ph-call-status">กำลัง${type==='video'?'วิดีโอ':''}โทร...</div>
    </div>
    <div class="ph-call-btns">
      <button class="ph-call-btn action">🔇</button>
      <button class="ph-call-btn action">${type==='video'?'📷':'🔊'}</button>
      <button class="ph-call-btn end" id="ph-call-end">📵</button>
    </div>`;
  ov.style.display = 'flex';
  document.getElementById('ph-call-end').onclick = endCall;
  setTimeout(() => {
    const st = document.getElementById('ph-call-status');
    if (st) { st.textContent = 'รับสาย ⏱ 0:00'; startCallTimer(); }
  }, 1800);
}

function startCallTimer() {
  ST.callSecs = 0;
  ST.callTimer = setInterval(() => {
    ST.callSecs++;
    const m = Math.floor(ST.callSecs/60), s = ST.callSecs%60;
    const el = document.getElementById('ph-call-status');
    if (el) el.textContent = `รับสาย ⏱ ${m}:${String(s).padStart(2,'0')}`;
  }, 1000);
}

function endCall() {
  clearInterval(ST.callTimer);
  document.getElementById('ph-call-ov').style.display = 'none';
}

// ══════════════════════════════════════════════════════════
//  TikTok
// ══════════════════════════════════════════════════════════
function renderTikTok() {
  const cd = ST.currentCharData;
  const npcs = getNPCs();
  let vids = [...cd.tiktoks.map(v => ({ ...v, author: ST.currentChar }))];
  npcs.forEach(n => {
    const nd = ensureCharData(n.name);
    nd.tiktoks.forEach(v => vids.push({ ...v, author: n.name }));
  });
  // Extra generic vids to fill
  const extras = [
    { emoji:'🍜', desc:'สูตรราเมงง่ายๆ 🍜 #cooking', likes:'89K', coms:'543', author:'@cooking_world' },
    { emoji:'🌊', desc:'ทะเลใสๆ ที่สมุย 🏖️ #travel', likes:'512K', coms:'3.1K', author:'@travel_th' },
    { emoji:'🎸', desc:'คัฟเวอร์เพลงฮิต 🎵 #music', likes:'178K', coms:'2.4K', author:'@music_vibes' },
  ];
  vids = [...vids, ...extras];

  const bgs = ['#1a0030','#003018','#001830','#180020','#001a10','#0a0020'];
  const html = vids.map((v,i) => `
    <div class="ph-tt-video" style="background:${bgs[i%bgs.length]};">
      <div class="ph-tt-bg">${v.emoji || '🎵'}</div>
      <div class="ph-tt-grad"></div>
      <div class="ph-tt-right">
        <div class="ph-tt-action" onclick="this.querySelector('span').textContent='❤️'"><span class="ph-tt-action-ico">🤍</span><span>${v.likes}</span></div>
        <div class="ph-tt-action"><span class="ph-tt-action-ico">💬</span><span>${v.coms}</span></div>
        <div class="ph-tt-action"><span class="ph-tt-action-ico">📤</span><span>แชร์</span></div>
        <div class="ph-tt-action" onclick="this.children[0].textContent='✅'"><span class="ph-tt-action-ico">➕</span><span>ติดตาม</span></div>
      </div>
      <div class="ph-tt-info">
        <div class="ph-tt-user">${v.author}</div>
        <div class="ph-tt-desc">${v.desc}</div>
      </div>
    </div>`).join('');

  $('#ph-tt-feed').html(html);
}

// ══════════════════════════════════════════════════════════
//  Twitter
// ══════════════════════════════════════════════════════════
function renderTwitter() {
  const cd = ST.currentCharData;
  const npcs = getNPCs();
  let tweets = [...cd.tweets.map(t => ({ ...t, author: ST.currentChar, emoji: cd.emoji, handle: '@' + ST.currentChar.toLowerCase() }))];
  npcs.forEach(n => {
    const nd = ensureCharData(n.name);
    nd.tweets.forEach(t => tweets.push({ ...t, author: n.name, emoji: nd.emoji, handle: '@'+n.name.toLowerCase() }));
  });
  tweets = tweets.sort(() => Math.random()-0.5);

  const html = tweets.map((t,i) => `
    <div class="ph-tweet">
      <div class="ph-tweet-hdr">
        <div class="ph-tweet-avatar">${t.emoji}</div>
        <div>
          <div class="ph-tweet-name">${t.author} ${t.priv==='private'?'🔒':''}</div>
          <div class="ph-tweet-handle">${t.handle || ''} · เมื่อกี้</div>
        </div>
      </div>
      <div class="ph-tweet-text">${t.text}</div>
      <div style="padding:0 0 8px;font-size:11px;color:var(--ph-muted);">${(t.comments||[]).join(' · ')}</div>
      <div class="ph-tweet-actions">
        <button class="ph-tweet-action" data-ti="${i}" data-type="like">🤍 ${t.likes}</button>
        <button class="ph-tweet-action" data-ti="${i}" data-type="rt">🔁 ${t.rts}</button>
        <button class="ph-tweet-action" data-ti="${i}" data-type="comment">💬 ตอบ</button>
        <button class="ph-tweet-action">📤</button>
      </div>
    </div>`).join('');

  $('#ph-tw-feed').html(html);
  $(document).off('click','.ph-tweet-action').on('click','.ph-tweet-action', function() {
    const type = $(this).data('type');
    if (type==='like') tweets[$(this).data('ti')].likes++;
    if (type==='rt')   tweets[$(this).data('ti')].rts++;
    if (type==='comment') { const r=prompt('ตอบกลับ:'); if(r) toast('ตอบแล้ว!'); }
    renderTwitter();
  });
}

function setPrivacy(p) {
  ST.tweetPrivacy = p;
  $('#ph-tw-pub').toggleClass('active', p==='public');
  $('#ph-tw-priv').toggleClass('active', p==='private');
}

function postTweet() {
  const txt = $('#ph-tw-compose').val().trim();
  if (!txt) return;
  const s = ST.settings;
  const userEmoji = s.userEmoji || '😊';
  // Store in current char's context? Or user's own tweets — store in settings root
  if (!s.userTweets) s.userTweets = [];
  s.userTweets.unshift({ text: txt, priv: ST.tweetPrivacy, likes: 0, rts: 0, comments: [], author: s.userName, emoji: userEmoji, handle: '@'+s.userName.toLowerCase() });
  $('#ph-tw-compose').val('');
  // Inject into char's tweets list for rendering
  ST.currentCharData.tweets.unshift({ text: txt, priv: ST.tweetPrivacy, likes: 0, rts: 0, comments: [] });
  renderTwitter();
  save();
  toast('ทวีตแล้ว! 🐦');
}

// ══════════════════════════════════════════════════════════
//  Settings
// ══════════════════════════════════════════════════════════
function renderSettings() {
  const s = ST.settings;
  $('#ph-set-username').text('โปรไฟล์ ' + s.userName);
  $('#ph-set-phone-val').text(s.userPhone);
  $('#ph-set-balance-val').text('฿' + s.balance.toLocaleString());
  const txHTML = s.transactions.map(t => `
    <div class="ph-settings-item">
      <div class="ph-settings-ico" style="background:${t.amount>0?'#e8f5e9':'#fce4ec'};">${t.amount>0?'💵':'💳'}</div>
      <div class="ph-settings-lbl">${t.label}</div>
      <div class="ph-settings-val" style="color:${t.amount>0?'#22c55e':'#ef4444'};font-weight:800;">${t.amount>0?'+':''}฿${Math.abs(t.amount).toLocaleString()}</div>
    </div>`).join('');
  $('#ph-transactions').html(txHTML);
}

function editProfile() {
  const name = prompt('ชื่อของคุณ:', ST.settings.userName);
  if (name) { ST.settings.userName = name; renderSettings(); renderIGProfile(); save(); }
}

function showBalance() {
  const s = ST.settings;
  alert(`💰 ยอดเงิน: ฿${s.balance.toLocaleString()}\n\nธุรกรรมล่าสุด:\n${s.transactions.map(t=>`${t.label}: ${t.amount>0?'+':''}฿${Math.abs(t.amount).toLocaleString()} (${t.date})`).join('\n')}`);
}

const WALLPAPERS = [
  'linear-gradient(160deg,#dce8ff,#ede0ff,#ffd6e8)',
  'linear-gradient(160deg,#d4fce8,#e0f4ff,#fff3d4)',
  'linear-gradient(160deg,#ffe0f0,#f0e0ff,#e0f0ff)',
  'linear-gradient(160deg,#fff3d4,#ffd4d4,#d4e8ff)',
  'linear-gradient(160deg,#e0ffe8,#d4f4ff,#f8e0ff)',
];
function changeWallpaper() {
  ST.settings.wallpaperIndex = (ST.settings.wallpaperIndex + 1) % WALLPAPERS.length;
  $('#ph-wallpaper').css('background', WALLPAPERS[ST.settings.wallpaperIndex]);
  save();
}

// ══════════════════════════════════════════════════════════
//  Notes
// ══════════════════════════════════════════════════════════
function renderNotes() {
  const notes = ST.settings.notes;
  if (!notes.length) {
    $('#ph-notes-list').html('<div class="ph-empty">ยังไม่มีบันทึก<br>เพิ่มสิ่งที่ตัวละครควรจำไว้</div>');
    return;
  }
  const html = notes.map((n,i) => `
    <div class="ph-note-card">
      <div style="display:flex;align-items:flex-start;">
        <div class="ph-note-text">${n.text}</div>
        <button class="ph-note-del" data-ni="${i}">×</button>
      </div>
      <div class="ph-note-meta">
        <span>📅 ${n.date}</span>
        ${n.charTag ? `<span>🏷️ ${n.charTag}</span>` : ''}
      </div>
    </div>`).join('');
  $('#ph-notes-list').html(html);
  $(document).off('click','.ph-note-del').on('click','.ph-note-del', function() {
    ST.settings.notes.splice($(this).data('ni'), 1);
    renderNotes(); save();
  });
}

function addNote() {
  const input = document.getElementById('ph-note-input');
  const txt = input.value.trim();
  if (!txt) return;
  const now = new Date();
  ST.settings.notes.unshift({
    text: txt,
    date: `${now.getDate()} ${THAI_MONTHS[now.getMonth()]} ${now.getFullYear()+543}`,
    charTag: ST.currentChar,
  });
  input.value = '';
  renderNotes();
  save();
  toast('บันทึกแล้ว! 📝');
}

// ══════════════════════════════════════════════════════════
//  Music
// ══════════════════════════════════════════════════════════
function addMusic() {
  const url = $('#ph-music-url').val().trim();
  if (!url) return;
  const isYT = url.includes('youtube') || url.includes('youtu.be');
  let title = 'เพลง ' + (ST.settings.playlist.length + 1);
  // Try extract ID for embed
  let ytId = null;
  if (isYT) {
    const m = url.match(/[?&]v=([^&]+)/) || url.match(/youtu\.be\/([^?]+)/);
    if (m) ytId = m[1];
    title = 'YouTube Track ' + (ST.settings.playlist.length + 1);
  }
  ST.settings.playlist.push({ url, title, artist: isYT ? '🎵 YouTube' : 'ไม่ทราบศิลปิน', ytId });
  $('#ph-music-url').val('');
  renderPlaylist();
  if (ST.settings.playlist.length === 1) loadTrack(0);
  save();
  toast('เพิ่มเพลงแล้ว! 🎵');
}

function renderPlaylist() {
  const pl = ST.settings.playlist;
  if (!pl.length) {
    $('#ph-playlist').html('<div class="ph-empty">ยังไม่มีเพลง<br>วาง YouTube URL ด้านล่าง</div>');
    return;
  }
  const html = pl.map((t,i) => `
    <div class="ph-playlist-item ${i===ST.currentTrack?'active':''}" data-pli="${i}">
      <div class="ph-pl-num">${i===ST.currentTrack&&ST.playing?'▶':(i+1)}</div>
      <div class="ph-pl-info">
        <div class="ph-pl-title">${t.title}</div>
        <div class="ph-pl-artist">${t.artist}</div>
      </div>
      <button class="ph-pl-del" data-pli="${i}">×</button>
    </div>`).join('');
  $('#ph-playlist').html(html);

  $(document).off('click','.ph-playlist-item').on('click','.ph-playlist-item', function(e) {
    if (!$(e.target).hasClass('ph-pl-del')) { loadTrack($(this).data('pli')); }
  });
  $(document).off('click','.ph-pl-del').on('click','.ph-pl-del', function(e) {
    e.stopPropagation();
    ST.settings.playlist.splice($(this).data('pli'),1);
    if (ST.currentTrack >= ST.settings.playlist.length) ST.currentTrack = Math.max(0, ST.settings.playlist.length-1);
    renderPlaylist(); save();
  });
}

function loadTrack(i) {
  const pl = ST.settings.playlist;
  if (!pl.length || i < 0 || i >= pl.length) return;
  ST.currentTrack = i;
  ST.musicSecs = 0;
  const t = pl[i];
  $('#ph-music-title').text(t.title);
  $('#ph-music-artist').text(t.artist);
  // Show YouTube embed if possible
  if (t.ytId) {
    $('#ph-music-cover').html(`<iframe width="100%" height="100%" src="https://www.youtube.com/embed/${t.ytId}?autoplay=0" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="border-radius:14px;"></iframe>`);
  } else {
    $('#ph-music-cover').text('🎵').css('font-size','64px');
  }
  renderPlaylist();
}

let _musicRepeat = false;
function togglePlay() {
  ST.playing = !ST.playing;
  $('#ph-music-play').text(ST.playing ? '⏸' : '▶');
  $('#ph-music-cover').toggleClass('playing', ST.playing);
  if (ST.playing) {
    ST.musicInterval = setInterval(() => {
      ST.musicSecs = (ST.musicSecs + 1) % ST.musicDur;
      const pct = (ST.musicSecs / ST.musicDur * 100).toFixed(1);
      $('#ph-progress-fill').css('width', pct + '%');
      const m = Math.floor(ST.musicSecs/60), s = ST.musicSecs%60;
      $('#ph-music-cur').text(`${m}:${String(s).padStart(2,'0')}`);
      const dm = Math.floor(ST.musicDur/60), ds = ST.musicDur%60;
      $('#ph-music-dur').text(`${dm}:${String(ds).padStart(2,'0')}`);
      if (ST.musicSecs >= ST.musicDur - 1) { _musicRepeat ? (ST.musicSecs=0) : nextTrack(); }
    }, 1000);
  } else {
    clearInterval(ST.musicInterval);
  }
}

function nextTrack() { if(!ST.settings.playlist.length) return; loadTrack((ST.currentTrack+1) % ST.settings.playlist.length); ST.musicSecs=0; }
function prevTrack() { if(!ST.settings.playlist.length) return; loadTrack((ST.currentTrack-1+ST.settings.playlist.length) % ST.settings.playlist.length); ST.musicSecs=0; }
function shufflePlay() { if(!ST.settings.playlist.length) return; loadTrack(Math.floor(Math.random()*ST.settings.playlist.length)); ST.musicSecs=0; }
function toggleRepeat() { _musicRepeat = !_musicRepeat; $('#ph-music-repeat').css('opacity', _musicRepeat?'1':'0.45'); }
function seekMusic(e) { const bar = document.getElementById('ph-progress-bar'); ST.musicSecs = Math.floor((e.offsetX/bar.offsetWidth)*ST.musicDur); }

// ══════════════════════════════════════════════════════════
//  Weather & Calendar
// ══════════════════════════════════════════════════════════
function renderWeather() {
  const s = ST.settings;
  $('#ph-w-city').text(s.weatherCity + ' 📍');
  $('#ph-w-temp').text(s.weatherTemp + '°');
  $('#ph-w-desc').text(s.weatherDesc);
  $('#ph-w-season').text(s.weatherSeason);
  renderCalendar();
}

function renderCalendar() {
  const now = new Date();
  const y = now.getFullYear(), mo = now.getMonth();
  $('#ph-cal-label').text(`${THAI_MONTHS[mo]} ${y+543}`);
  const first = new Date(y, mo, 1).getDay();
  const days  = new Date(y, mo+1, 0).getDate();
  let html = '';
  for (let i=0;i<first;i++) html += `<div class="ph-cal-day muted"></div>`;
  for (let d=1;d<=days;d++) html += `<div class="ph-cal-day ${d===now.getDate()?'today':''}">${d}</div>`;
  $('#ph-cal-grid').html(html);
}

function updateWeather() {
  const city    = $('#ph-w-city-in').val()    || ST.settings.weatherCity;
  const weather = $('#ph-w-weather-in').val() || ST.settings.weatherDesc;
  const season  = $('#ph-w-season-in').val()  || ST.settings.weatherSeason;
  const tempMap = { 'ฝนตก':24, 'หิมะ':3, 'แดด':33, 'มีเมฆ':28, 'หนาว':18 };
  let temp = ST.settings.weatherTemp;
  for (const [k,v] of Object.entries(tempMap)) { if (weather.includes(k)) { temp=v; break; } }
  ST.settings.weatherCity = city;
  ST.settings.weatherDesc = weather;
  ST.settings.weatherSeason = season;
  ST.settings.weatherTemp = temp;
  save();
  renderWeather();
  toast(`อัปเดตแล้ว: ${city} — ${weather} 🌤️`);
}

// ══════════════════════════════════════════════════════════
//  Pet Game
// ══════════════════════════════════════════════════════════
const PET_ACTIONS = {
  feed:  { d:{ hunger:+30, happy:+5 },  log: n=>`ให้อาหาร${n}แล้ว! 🍖` },
  bath:  { d:{ clean:+40,  happy:-5 },  log: n=>`อาบน้ำ${n}แล้ว! 🛁` },
  brush: { d:{ clean:+20,  happy:+10 }, log: n=>`แปรงขน${n}! 🪮 สวยมาก` },
  walk:  { d:{ happy:+25,  hunger:-10 },log: n=>`พา${n}เดินเล่น! 🚶` },
  tease: { d:{ happy:-15,  hunger:-5 }, log: n=>`แกล้ง${n}! 😈 มันโกรธนิด~` },
  play:  { d:{ happy:+20,  hunger:-8 }, log: n=>`เล่นกับ${n}! 🎾` },
};

function renderPetSelect() {
  if (ST.settings.petType) showPetGame();
}

function selectPet(emoji, name) {
  ST.settings.petType = emoji;
  ST.settings.petName = name;
  ST.settings.petStats = { hunger:70, happy:80, clean:60 };
  ST.settings.petLog = [];
  save();
  showPetGame();
  addPetLog(`รับเลี้ยง${name}มาแล้ว! 🎉`);
  startPetDecay();
}

function showPetGame() {
  $('#ph-pet-select').hide();
  $('#ph-pet-game').css('display','flex');
  $('#ph-pet-emoji').text(ST.settings.petType || '🐱');
  updatePetBars();
  renderPetLog();
  if (!ST.petDecayTimer) startPetDecay();
}

function updatePetBars() {
  const ps = ST.settings.petStats;
  $('#ph-pet-hunger').css('width', ps.hunger + '%');
  $('#ph-pet-happy').css('width',  ps.happy  + '%');
  $('#ph-pet-clean').css('width',  ps.clean  + '%');
}

function startPetDecay() {
  if (ST.petDecayTimer) clearInterval(ST.petDecayTimer);
  ST.petDecayTimer = setInterval(() => {
    const ps = ST.settings.petStats;
    ps.hunger = Math.max(0, ps.hunger - 3);
    ps.happy  = Math.max(0, ps.happy  - 1);
    updatePetBars();
    if (ps.hunger < 20) addPetLog(`${ST.settings.petName}หิวมากแล้ว! 😢`);
    save();
  }, 20000);
}

function petTap() {
  const el = document.getElementById('ph-pet-emoji');
  el.style.transform = 'scale(1.25) rotate(12deg)';
  setTimeout(() => el.style.transform = '', 200);
  ST.settings.petStats.happy = Math.min(100, ST.settings.petStats.happy + 5);
  updatePetBars();
  addPetLog(`${ST.settings.petName}ดีใจที่คุณลูบหัว! 💕`);
  save();
}

function doPetAction(action) {
  const act = PET_ACTIONS[action];
  if (!act) return;
  const ps = ST.settings.petStats;
  for (const [stat, delta] of Object.entries(act.d)) {
    ps[stat] = Math.max(0, Math.min(100, ps[stat] + delta));
  }
  updatePetBars();
  addPetLog(act.log(ST.settings.petName));
  save();
}

function addPetLog(msg) {
  ST.settings.petLog.unshift(`${timeNow()} — ${msg}`);
  if (ST.settings.petLog.length > 25) ST.settings.petLog.pop();
  renderPetLog();
}

function renderPetLog() {
  $('#ph-pet-log').html(ST.settings.petLog.map(l => `<div class="ph-pet-log-item">${l}</div>`).join(''));
}

function resetPet() {
  clearInterval(ST.petDecayTimer);
  ST.petDecayTimer = null;
  ST.settings.petType = null;
  ST.settings.petLog = [];
  save();
  $('#ph-pet-game').hide();
  $('#ph-pet-select').show();
}

// ══════════════════════════════════════════════════════════
//  Utilities
// ══════════════════════════════════════════════════════════
function toast(msg) {
  const t = $(`<div style="position:fixed;bottom:110px;left:50%;transform:translateX(-50%);background:rgba(30,33,64,0.9);color:#fff;padding:9px 20px;border-radius:22px;font-size:13px;font-family:var(--ph-font);font-weight:700;z-index:99999;pointer-events:none;backdrop-filter:blur(8px);">${msg}</div>`);
  $('body').append(t);
  setTimeout(() => t.fadeOut(300, () => t.remove()), 2200);
}

function escQ(s) { return String(s).replace(/'/g, "\\'").replace(/"/g, '&quot;'); }
