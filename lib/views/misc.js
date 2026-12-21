const {
  esc,
  getTokenColor,
  computePatientAgeYears,
  parsePatientActivityDateMs
} = require('./helpers');

const SOCIAL_POSTERS = [
  { category: 'Dussehra', title: 'Dussehra', img: '/uploads/ImageCategories/Dussehra/Display/Dussehra.jpg' },
  { category: 'Independence Day', title: 'Happy Independence Day', img: '/uploads/ImageCategories/Independence Day/Display/IndependenceDay.jpg' },
  { category: 'Christmas', title: 'Christmas', img: '/uploads/ImageCategories/Christmas/Display/Christmas.png' },
  { category: 'Republic Day', title: 'Republic Day', img: '/uploads/ImageCategories/Republic Day/Display/RepublicDay.jpg' },
  { category: 'Holi', title: 'Holi', img: '/uploads/ImageCategories/Holi/Display/Holi.jpg' },
  { category: 'Shivratri', title: 'Shivratri', img: '/uploads/ImageCategories/Shivratri/Display/Shivratri.jpg' },
  { category: 'World Environment Day', title: 'World Environment Day', img: '/uploads/ImageCategories/World Environment Day/Display/EnvironmentDay.jpg' },
  { category: 'Ganesh Chaturthi', title: 'Ganesh Chaturthi', img: '/uploads/ImageCategories/Ganesh Chaturthi/Display/Ganesh.png' },
  { category: 'Akshay Tritiya', title: 'Akshay Tritiya', img: '/uploads/ImageCategories/Akshay Tritiya/Display/Diwali.png' },
  { category: 'Eid Mubarak', title: 'Eid Mubarak', img: '/uploads/ImageCategories/Eid Mubarak/Display/Eid mubark.png' },
  { category: 'Pongal', title: 'Pongal', img: '/uploads/ImageCategories/Pongal/Display/Pongal.jpg' },
  { category: 'Janmashtami', title: 'Janmashtami', img: '/uploads/ImageCategories/Janmashtami/Display/Janmashtami.jpg' },
  { category: 'Uttarayan', title: 'Uttarayan', img: '/uploads/ImageCategories/Uttarayan/Display/Uttarayan.jpg' },
  { category: 'Ugadi', title: 'Ugadi', img: '/uploads/ImageCategories/Ugadi/Display/Ugadi.jpg' },
  { category: 'Navratri', title: 'Navratri', img: '/uploads/ImageCategories/Navratri/Display/Navratri.jpg' },
  { category: 'Onam', title: 'Onam', img: '/uploads/ImageCategories/Onam/Display/Onam.jpg' },
  { category: 'World Health Day', title: 'World Health Day', img: '/uploads/ImageCategories/World Health Day/Display/WorldHealthDay.jpg' },
  { category: "Dentist's Day", title: "Happy Dentist's Day", img: "/uploads/ImageCategories/Dentist's Day/Display/Happy Dentist's Day.jpg" },
  { category: 'New Year', title: 'Happy New Year', img: '/uploads/ImageCategories/New Year/Display/HappyNewYear.jpg' },
  { category: 'Dental', title: 'Clean Dental Tips', img: '/uploads/ImageCategories/Dental/Display/Clean Dental Tips.jpg' },
  { category: 'Diwali', title: 'Happy Diwali', img: '/uploads/ImageCategories/Diwali/Display/Diwali-3.png' },
  { category: 'Dental', title: 'Modern Dental Care', img: '/uploads/ImageCategories/Dental/Display/Modern Dental Care.jpg' },
  { category: 'Dental', title: 'Simple Dental Health', img: '/uploads/ImageCategories/Dental/Display/Simple Dental Health.jpg' }
];

function buildSocialCardsHtml(filterName = '') {
  const q = String(filterName || '').trim().toLowerCase();
  const list = !q || q === 'all' || q === '0'
    ? SOCIAL_POSTERS
    : SOCIAL_POSTERS.filter((p) => p.category.toLowerCase().includes(q) || p.title.toLowerCase().includes(q));
  const items = list.length ? list : SOCIAL_POSTERS;
  return items.map((p) => `
    <div class="col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
      <div class="card h-100">
        <img class="img-responsive ui-poster-card-img" alt="${esc(p.title)} clinic poster" src="${esc(p.img)}" loading="lazy" decoding="async">
        <div class="p-3 d-flex justify-content-between align-items-center">
          <div>
            <div class="ui-fw-600 ui-fs-14 ui-text-ink">${esc(p.title)}</div>
            <div class="ui-fs-12 ui-text-muted">${esc(p.category)}</div>
          </div>
          <a href="${esc(p.img)}" download="${esc(p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}.svg" class="btn btn-xs btn-outline-secondary">Download</a>
        </div>
      </div>
    </div>`).join('');
}

function generateSocialImageSvg(title, category, kind = '', tokensCss = '', doctor = null) {
  const cleanTitle = decodeURIComponent(String(title || 'Healthy Smiles, Every Day'))
    .replace(/\.(png|jpe?g|gif|svg)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  const cleanCat = decodeURIComponent(String(category || 'Dental Care')).trim();
  const clinicTitle = (doctor && (doctor.clinicName || (doctor.name ? `${doctor.name} Dental Clinic` : ''))) || 'Dentagram Dental Clinic';
  const branchSub = (doctor && Array.isArray(doctor.locations) && doctor.locations.length)
    ? doctor.locations.map((l) => l.name).filter(Boolean).join(' · ')
    : ((doctor && doctor.city) ? doctor.city : 'Dental Care & Preventive Clinic');
  const lowCat = cleanCat.toLowerCase();
  const lowTitle = cleanTitle.toLowerCase();

  const teal = getTokenColor('--ui-teal', 'rgb(11, 100, 102)', tokensCss);
  const tealDark = getTokenColor('--ui-teal-dark', 'rgb(8, 81, 83)', tokensCss);
  const mint = getTokenColor('--ui-mint', 'rgb(224, 240, 238)', tokensCss);
  const mintSoft = getTokenColor('--ui-mint-soft', 'rgb(240, 247, 246)', tokensCss);
  const okColor = getTokenColor('--ui-ok', 'rgb(11, 122, 67)', tokensCss);
  const okDark = getTokenColor('--ui-ok-dark', 'rgb(8, 94, 51)', tokensCss);
  const okSoft = getTokenColor('--ui-ok-soft', 'rgb(230, 244, 236)', tokensCss);
  const saffron = getTokenColor('--ui-saffron', 'rgb(217, 138, 26)', tokensCss);
  const saffronSoft = getTokenColor('--ui-saffron-soft', 'rgb(253, 243, 223)', tokensCss);
  const saffronInk = getTokenColor('--ui-saffron-ink', 'rgb(133, 77, 14)', tokensCss);
  const danger = getTokenColor('--ui-danger', 'rgb(180, 35, 24)', tokensCss);
  const dangerSoft = getTokenColor('--ui-danger-soft', 'rgb(252, 236, 235)', tokensCss);
  const onAccent = getTokenColor('--ui-on-accent', 'rgb(255, 255, 255)', tokensCss);
  const ink = getTokenColor('--ui-ink', 'rgb(18, 33, 31)', tokensCss);
  const inkSec = getTokenColor('--ui-ink-secondary', 'rgb(62, 80, 77)', tokensCss);
  const surface = getTokenColor('--ui-surface', 'rgb(255, 255, 255)', tokensCss);
  const enamel = getTokenColor('--ui-enamel', 'rgb(246, 248, 248)', tokensCss);

  const toothShape = (cx, cy, sc = 1, fill = surface, stroke = teal) =>
    `<g transform="translate(${cx},${cy}) scale(${sc})"><path d="M0-34 C-18-34-30-22-30-4 C-30 14-20 34-14 44 C-10 50-4 46-2 30 C-1 22 1 22 2 30 C4 46 10 50 14 44 C20 34 30 14 30-4 C30-22 18-34 0-34 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></g>`;

  if (kind === 'guide') {
    let diagram = '';
    let bgTop = mintSoft;
    let bgBot = mint;
    let accent = teal;
    if (/endo|root/.test(lowCat + lowTitle)) {
      bgTop = saffronSoft; bgBot = enamel; accent = saffronInk;
      diagram = `${toothShape(300, 178, 2.0, surface, tealDark)}
        <path d="M300 118 C294 148 286 184 282 246 M300 118 C306 148 314 184 318 246" stroke="${danger}" stroke-width="5" stroke-linecap="round" fill="none"/>
        <ellipse cx="300" cy="126" rx="16" ry="12" fill="${saffron}" fill-opacity="0.35" stroke="${saffronInk}" stroke-width="2"/>
        <line x1="364" y1="126" x2="438" y2="126" stroke="${inkSec}" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="444" y="130" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Cleaned Pulp Chamber</text>
        <line x1="322" y1="218" x2="438" y2="218" stroke="${inkSec}" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="444" y="222" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Sealed Root Canals</text>`;
    } else if (/implant/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = enamel; accent = tealDark;
      diagram = `<rect x="140" y="210" width="320" height="82" rx="14" fill="${dangerSoft}" stroke="${danger}" stroke-opacity="0.3"/>
        <path d="M276 196 L324 196 L316 276 L284 276 Z" fill="${inkSec}"/>
        <path d="M276 214 H324 M278 232 H322 M280 250 H320 M282 268 H318" stroke="${mint}" stroke-width="3"/>
        <path d="M268 118 C268 96 332 96 332 118 L328 190 L272 190 Z" fill="${surface}" stroke="${teal}" stroke-width="3"/>
        <text x="352" y="148" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Zirconia Crown</text>
        <text x="352" y="246" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Titanium Fixture</text>`;
    } else if (/ortho|brace|aligner/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = mint; accent = teal;
      diagram = `${toothShape(200, 175, 1.35, surface, teal)}${toothShape(300, 170, 1.45, surface, teal)}${toothShape(400, 175, 1.35, surface, teal)}
        <path d="M135 168 Q300 182 465 168" fill="none" stroke="${tealDark}" stroke-width="3.5"/>
        <rect x="190" y="160" width="20" height="16" rx="3" fill="${saffron}"/><rect x="290" y="162" width="20" height="16" rx="3" fill="${saffron}"/><rect x="390" y="160" width="20" height="16" rx="3" fill="${saffron}"/>`;
    } else if (/hygiene|brush|floss/.test(lowCat + lowTitle)) {
      bgTop = okSoft; bgBot = enamel; accent = okDark;
      diagram = `${toothShape(260, 180, 1.75, surface, okDark)}
        <rect x="315" y="142" width="160" height="16" rx="8" fill="${teal}" transform="rotate(-12 395 150)"/>
        <path d="M322 146 L326 124 M334 143 L338 121 M346 140 L350 118 M358 138 L362 116" stroke="${okColor}" stroke-width="4" stroke-linecap="round"/>
        <path d="M170 112 L175 128 L190 132 L175 136 L170 152 L165 136 L150 132 L165 128 Z" fill="${saffron}"/>`;
    } else if (/periodont|gum|scal/.test(lowCat + lowTitle)) {
      bgTop = okSoft; bgBot = mintSoft; accent = tealDark;
      diagram = `${toothShape(230, 168, 1.45, surface, teal)}${toothShape(370, 168, 1.45, surface, teal)}
        <path d="M120 202 Q175 178 230 200 Q300 172 370 200 Q425 178 480 202 L480 286 L120 286 Z" fill="${dangerSoft}" stroke="${danger}" stroke-width="2" stroke-opacity="0.45"/>
        <path d="M150 120 Q168 108 186 120 M144 134 Q168 118 192 134" fill="none" stroke="${teal}" stroke-width="2.5" stroke-linecap="round"/>`;
    } else if (/surg|extract|emerg/.test(lowCat + lowTitle)) {
      bgTop = dangerSoft; bgBot = enamel; accent = danger;
      diagram = `<circle cx="300" cy="182" r="88" fill="${surface}" stroke="${danger}" stroke-opacity="0.35" stroke-width="2.5"/>
        <rect x="284" y="132" width="32" height="100" rx="8" fill="${danger}"/><rect x="250" y="166" width="100" height="32" rx="8" fill="${danger}"/>`;
    } else if (/prostho|crown|bridge|denture/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = enamel; accent = tealDark;
      diagram = `${toothShape(195, 184, 1.35, enamel, inkSec)}${toothShape(300, 180, 1.45, surface, teal)}${toothShape(405, 184, 1.35, enamel, inkSec)}
        <path d="M168 138 C168 112 222 112 222 138 L244 138 C254 112 346 112 356 138 L378 138 C378 112 432 112 432 138 L428 164 L172 164 Z" fill="${mint}" stroke="${tealDark}" stroke-width="2.5"/>`;
    } else if (/pediatric|child|sealant/.test(lowCat + lowTitle)) {
      bgTop = saffronSoft; bgBot = mintSoft; accent = saffronInk;
      diagram = `${toothShape(300, 182, 1.9, surface, teal)}
        <path d="M254 130 Q278 148 300 132 Q322 148 346 130" fill="none" stroke="${saffron}" stroke-width="7" stroke-linecap="round"/>
        <circle cx="176" cy="116" r="14" fill="${okSoft}" stroke="${okColor}" stroke-width="2"/>
        <path d="M170 116 L175 121 L184 111" fill="none" stroke="${okDark}" stroke-width="2.5" stroke-linecap="round"/>`;
    } else if (/cosmetic|whiten/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = saffronSoft; accent = teal;
      diagram = `${toothShape(220, 182, 1.35, surface, teal)}${toothShape(300, 176, 1.5, surface, teal)}${toothShape(380, 182, 1.35, surface, teal)}
        <path d="M165 110 L170 124 L184 129 L170 134 L165 148 L160 134 L146 129 L160 124 Z" fill="${saffron}"/>
        <path d="M435 104 L439 115 L450 119 L439 123 L435 134 L431 123 L420 119 L431 115 Z" fill="${teal}"/>`;
    } else {
      bgTop = mintSoft; bgBot = enamel; accent = teal;
      diagram = `<path d="M300 84 L388 118 V186 C388 238 348 276 300 296 C252 276 212 238 212 186 V118 Z" fill="${surface}" stroke="${teal}" stroke-width="3"/>
        ${toothShape(300, 184, 1.4, mintSoft, tealDark)}`;
    }
    const safeCat = esc(cleanCat.slice(0, 28).toUpperCase());
    return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360" role="img" aria-label="${esc(cleanTitle)} illustration">
  <defs><linearGradient id="guideBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBot}"/></linearGradient></defs>
  <rect width="600" height="360" rx="12" fill="url(#guideBg)"/>
  <circle cx="520" cy="60" r="90" fill="${accent}" fill-opacity="0.06"/><circle cx="70" cy="300" r="105" fill="${accent}" fill-opacity="0.05"/>
  ${diagram}
  <rect x="24" y="22" width="186" height="28" rx="14" fill="${surface}" stroke="${accent}" stroke-opacity="0.28"/>
  <text x="40" y="40" fill="${accent}" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="0.6">${safeCat}</text>
</svg>`;
  }

  let pal = { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft };
  let motif = `${toothShape(495, 145, 1.85, onAccent, mint)}<circle cx="515" cy="270" r="88" fill="${onAccent}" fill-opacity="0.06"/>`;
  let subline = 'Warm wishes for bright, healthy smiles';

  if (/diwali|akshay/.test(lowCat + lowTitle)) {
    pal = { bg: saffronInk, accent: tealDark, pillBg: saffronSoft, pillInk: saffronInk, soft: saffronSoft };
    motif = `<ellipse cx="485" cy="186" rx="64" ry="22" fill="${saffron}" fill-opacity="0.88"/><path d="M485 110 C504 134 504 162 485 170 C466 162 466 134 485 110 Z" fill="${saffronSoft}"/><circle cx="485" cy="145" r="54" fill="${saffron}" fill-opacity="0.16"/><circle cx="535" cy="70" r="4" fill="${saffronSoft}"/><circle cx="435" cy="82" r="3" fill="${saffronSoft}"/>`;
    subline = 'Wishing your family brightness, health & happiness';
  } else if (/christmas/.test(lowCat + lowTitle)) {
    pal = { bg: okDark, accent: tealDark, pillBg: okSoft, pillInk: okDark, soft: mintSoft };
    motif = `<polygon points="490,74 445,152 535,152" fill="${onAccent}" fill-opacity="0.18"/><polygon points="490,118 430,210 550,210" fill="${onAccent}" fill-opacity="0.22"/><rect x="478" y="210" width="24" height="32" rx="4" fill="${saffron}" fill-opacity="0.65"/><circle cx="490" cy="60" r="10" fill="${saffron}"/>`;
    subline = 'Season’s greetings & joyful smiles';
  } else if (/independence|republic/.test(lowCat + lowTitle)) {
    pal = { bg: ink, accent: tealDark, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<rect x="420" y="54" width="144" height="24" rx="12" fill="${saffron}" fill-opacity="0.82"/><rect x="420" y="86" width="144" height="24" rx="12" fill="${onAccent}" fill-opacity="0.92"/><rect x="420" y="118" width="144" height="24" rx="12" fill="${okColor}" fill-opacity="0.88"/><circle cx="492" cy="98" r="9" fill="none" stroke="${tealDark}" stroke-width="2"/>`;
    subline = 'Celebrating community wellness across India';
  } else if (/eid/.test(lowCat + lowTitle)) {
    pal = { bg: tealDark, accent: ink, pillBg: mint, pillInk: tealDark, soft: mintSoft };
    motif = `<path d="M510 66 A54 54 0 1 0 510 174 A42 42 0 1 1 510 66 Z" fill="${saffronSoft}"/><polygon points="528,104 532,116 544,116 534,123 538,135 528,128 518,135 522,123 512,116 524,116" fill="${saffron}"/>`;
    subline = 'Peace, prosperity & warm clinic greetings';
  } else if (/pongal|uttarayan|onam|ugadi/.test(lowCat + lowTitle)) {
    pal = { bg: teal, accent: okDark, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<circle cx="492" cy="112" r="38" fill="${saffron}" fill-opacity="0.85"/><path d="M440 182 Q492 228 544 182 L532 232 H452 Z" fill="${onAccent}" fill-opacity="0.22"/><path d="M446 182 H538" stroke="${saffronSoft}" stroke-width="4" stroke-linecap="round"/>`;
    subline = 'Harvest blessings, good health & bright smiles';
  } else if (/holi/.test(lowCat + lowTitle)) {
    pal = { bg: inkSec, accent: tealDark, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<circle cx="465" cy="108" r="44" fill="${saffron}" fill-opacity="0.55"/><circle cx="525" cy="136" r="48" fill="${okColor}" fill-opacity="0.48"/><circle cx="485" cy="176" r="42" fill="${danger}" fill-opacity="0.45"/><circle cx="535" cy="84" r="24" fill="${mint}" fill-opacity="0.5"/>`;
    subline = 'Celebrate with vibrant colors & radiant smiles';
  } else if (/environment/.test(lowCat + lowTitle)) {
    pal = { bg: okDark, accent: okColor, pillBg: okSoft, pillInk: okDark, soft: okSoft };
    motif = `<path d="M445 190 C445 110 535 76 548 74 C554 152 512 206 445 190 Z" fill="${okSoft}" fill-opacity="0.3"/><path d="M445 190 Q495 135 538 86" fill="none" stroke="${onAccent}" stroke-width="3" stroke-linecap="round"/>`;
    subline = 'Clean surroundings & sustainable clinic care';
  } else if (/health/.test(lowCat + lowTitle)) {
    pal = { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft };
    motif = `<path d="M416 146 H456 L472 112 L494 182 L512 134 L526 146 H564" fill="none" stroke="${saffronSoft}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="490" cy="146" r="66" fill="none" stroke="${onAccent}" stroke-opacity="0.2" stroke-width="2"/>`;
    subline = 'Oral health is the gateway to whole-body wellness';
  } else if (/dental|dentist/.test(lowCat + lowTitle)) {
    pal = { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft };
    motif = `${toothShape(492, 146, 1.75, onAccent, mint)}<path d="M440 84 L444 96 L456 100 L444 104 L440 116 L436 104 L424 100 L436 96 Z" fill="${saffronSoft}"/>`;
    subline = 'Preventive checkups & modern restorative dentistry';
  } else if (/new year/.test(lowCat + lowTitle)) {
    pal = { bg: ink, accent: teal, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<g stroke="${saffron}" stroke-width="3" stroke-linecap="round"><line x1="492" y1="74" x2="492" y2="196"/><line x1="431" y1="135" x2="553" y2="135"/><line x1="449" y1="92" x2="535" y2="178"/><line x1="535" y1="92" x2="449" y2="178"/></g><circle cx="492" cy="135" r="14" fill="${saffronSoft}"/>`;
    subline = 'Wishing you a healthy & joyful year ahead';
  } else {
    pal = { bg: tealDark, accent: teal, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<circle cx="495" cy="136" r="68" fill="none" stroke="${saffronSoft}" stroke-opacity="0.28" stroke-width="3" stroke-dasharray="8 6"/><circle cx="495" cy="136" r="44" fill="${onAccent}" fill-opacity="0.12"/><circle cx="495" cy="136" r="18" fill="${saffron}" fill-opacity="0.5"/>`;
    subline = 'Warm festival wishes from our dental team';
  }

  const words = cleanTitle.split(/\s+/).filter(Boolean);
  const titleLines = [];
  let line = '';
  for (const w of words) {
    if (!line) { line = w; }
    else if ((line + ' ' + w).length <= 24 && titleLines.length < 1) { line += ' ' + w; }
    else if (titleLines.length === 0) { titleLines.push(line); line = w; }
    else if ((line + ' ' + w).length <= 24) { line += ' ' + w; }
    else { line += '…'; break; }
  }
  if (line) titleLines.push(line);
  const titleFontSize = titleLines.length > 1 ? 26 : (cleanTitle.length > 20 ? 27 : 31);
  const titleY = titleLines.length > 1 ? 130 : 148;
  const subY = titleLines.length > 1 ? 204 : 190;
  const titleTspans = titleLines.map((ln, idx) => `<tspan x="36" dy="${idx === 0 ? 0 : 34}">${esc(ln)}</tspan>`).join('');
  const safeTitleAttr = esc(cleanTitle);
  const safeCat = esc(cleanCat.slice(0, 28).toUpperCase());

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360" role="img" aria-label="${safeTitleAttr}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${pal.bg}"/>
      <stop offset="100%" stop-color="${pal.accent}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="360" rx="16" fill="url(#g)"/>
  ${motif}
  <rect x="36" y="34" width="224" height="30" rx="15" fill="${pal.pillBg}"/>
  <text x="52" y="54" fill="${pal.pillInk}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" letter-spacing="0.8">${safeCat}</text>
  <text x="36" y="${titleY}" fill="${onAccent}" font-family="system-ui, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="700">${titleTspans}</text>
  <text x="36" y="${subY}" fill="${pal.soft}" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="500">${esc(subline)}</text>
  <line x1="36" y1="264" x2="564" y2="264" stroke="${onAccent}" stroke-opacity="0.25" stroke-width="1"/>
  <text x="36" y="298" fill="${onAccent}" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="600">${esc(clinicTitle)}</text>
  <text x="36" y="324" fill="${onAccent}" fill-opacity="0.92" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="500">${esc(branchSub)}</text>
</svg>`;
}

const PATIENT_CONNECT_PRESETS = [
  {
    id: 'recall-en',
    lang: 'en',
    title: '6-Month Checkup Recall',
    fontFamily: 'var(--ui-font)',
    text: 'Hello {Patient Name}, it is time for your 6-month dental checkup at {Clinic Name}.'
  },
  {
    id: 'appt-en',
    lang: 'en',
    title: 'Appointment Reminder',
    fontFamily: 'var(--ui-font)',
    text: 'Dear {Patient Name}, your dental visit at {Clinic Name} is confirmed. Please reply to reschedule.'
  },
  {
    id: 'camp-en',
    lang: 'en',
    title: 'Preventive Scaling Notice',
    fontFamily: 'var(--ui-font)',
    text: 'Dear {Patient Name}, preventive oral screening slots are open at {Clinic Name} this week.'
  },
  {
    id: 'care-en',
    lang: 'en',
    title: 'Post-Op Care Follow-Up',
    fontFamily: 'var(--ui-font)',
    text: 'Hello {Patient Name}, please contact {Clinic Name} if you experience any discomfort after your dental procedure.'
  }
];

function createMiscViews(ctx) {
  const {
    state,
    resolvePatientId,
    findPatient,
    buildNoPatientSelectedHtml
  } = ctx;

function buildPatientCommunicationFragment(patientId) {
  const isAll = !patientId || String(patientId).toLowerCase() === 'all';
  const pid = isAll ? '' : resolvePatientId(patientId);
  const p = pid ? findPatient(pid) : null;
  if (!isAll && !p) {
    return '<div class="text-muted small py-3 text-center">No patient selected for SMS logs.</div>';
  }
  const filtered = state.communicationsList.filter(
    (c) => isAll || (p && (c.patientId === p.id || (p.mobile && String(c.recipient || '').includes(p.mobile))))
  );
  const rows = filtered.map((c) => `<tr><td class="ui-tabular-nums" data-label="Date">${esc(c.date)}</td><td data-label="Type"><span class="badge badge-info">${esc(c.type)}</span></td><td data-label="Recipient">${esc(c.recipient)}</td><td data-label="Message">${esc(c.message)}</td><td data-label="Status"><span class="badge badge-success">${esc(c.status)}</span></td></tr>`).join('')
    || '<tr><td colspan="5" data-label="Communication" class="text-center text-muted">No messages logged yet.</td></tr>';
  return `<div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards" id="commLogsTable"><thead><tr><th>Date</th><th>Type</th><th>Recipient</th><th>Message</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function buildPatientCommunicationHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) {
    return `<div id="patientCommContainer"><h1 class="h4 mb-3">Patient Communication</h1>${buildNoPatientSelectedHtml('patient communication')}</div>`;
  }
  return `<div id="patientCommContainer">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">
      <h1 class="h4 m-0">Patient Communication — ${esc(p.fullName)} (<span class="ui-tabular-nums">${esc(p.mobile)}</span>)</h1>
      <a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" class="btn btn-sm btn-outline-secondary">Back to Patient</a>
    </div>
    <div class="ui-alert ui-alert-info mb-3">
      <strong>SMS &amp; WhatsApp SMS Integration — Coming Soon:</strong> Live external SMS and WhatsApp dispatch will activate once the clinic messaging API key is connected. Messages submitted below are saved in your patient communication log.
    </div>
    <form class="mb-4" hx-post="/patient/sendcommunication" hx-swap="none" data-ui-reset="1" data-ui-refresh-get="/patientconnect/smshistorydetail?patientid=${encodeURIComponent(p.id)}" data-ui-refresh-target="#commLogsWrap" data-ui-toast="Communication note saved (SMS/WhatsApp delivery coming soon)">
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="name" value="${esc(p.fullName)}">
      <input type="hidden" name="mobile" value="${esc(p.mobile)}">
      <div class="form-row align-items-center">
        <div class="col-md-3 mb-2 mb-md-0">
          <label for="commChannelSelect" class="sr-only">Channel</label>
          <select id="commChannelSelect" name="type" class="form-control">
            <option value="SMS">SMS (Coming Soon)</option>
            <option value="WhatsApp SMS">WhatsApp SMS (Coming Soon)</option>
            <option value="Internal Note">Internal Communication Log</option>
          </select>
        </div>
        <div class="col-md-9">
          <div class="input-group">
            <label for="commMessageInput" class="sr-only">Reminder message</label>
            <input id="commMessageInput" name="message" class="form-control" placeholder="Type reminder note..." required>
            <div class="input-group-append"><button class="btn btn-primary" type="submit">Log Message</button></div>
          </div>
        </div>
      </div>
    </form>
    <div id="commLogsWrap">${buildPatientCommunicationFragment(p.id)}</div>
  </div>`;
}

function buildVideosListHtml(searchQuery = '') {
  const q = String(searchQuery || '').trim().toLowerCase();
  const list = (state.videos || []).filter((v) => !q || v.title.toLowerCase().includes(q) || v.category.toLowerCase().includes(q) || (v.summary || '').toLowerCase().includes(q));
  if (!list.length) {
    return `<div class="col-12"><div class="card p-4 text-center text-muted">No patient education topics matched "${esc(searchQuery)}".</div></div>`;
  }
  return list.map((v) => {
    const hasLink = Boolean(v.embedUrl && String(v.embedUrl).trim());
    return `<div class="col-lg-4 col-md-6 col-12 mb-3">
      <div class="card h-100 p-3 d-flex flex-column justify-content-between" data-video-id="${esc(v.id)}">
        <div>
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="badge ui-chip ui-chip-mint">${esc(v.category)}</span>
            ${hasLink && v.duration ? `<span class="small text-muted ui-tabular-nums">${esc(v.duration)}</span>` : ''}
          </div>
          <h3 class="h6 mb-2 ui-text-ink ui-fw-600">${esc(v.title)}</h3>
          <p class="small text-muted mb-3">${esc(v.summary || '')}</p>
        </div>
        <div class="d-flex justify-content-between align-items-center pt-2 border-top">
          <span class="small ${hasLink ? 'ui-text-ok' : 'ui-text-secondary'}">${hasLink ? 'Embed link ready' : 'Clinic education guide'}</span>
          <button type="button" class="btn btn-xs btn-outline-danger" hx-post="/home/videos/delete" hx-vals='${esc(JSON.stringify({ id: v.id }))}' hx-target="#youtubevideo" hx-swap="innerHTML" data-ui-toast="Topic removed">Remove</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function filterAudiencePatients(params = {}) {
  const genderRaw = String(params.gender ?? params.Gender ?? 'all').trim().toLowerCase();
  const locRaw = String(params.locationId ?? params.ClinicLocation ?? params.location ?? 'all').trim().toLowerCase();
  const dateRaw = String(params.dateWindow ?? params.dateRange ?? params.pcDateRange ?? 'all').trim().toLowerCase();
  const groupRaw = String(params.patientGroup ?? params.groupId ?? params.group ?? 'all').trim();
  const condRaw = String(params.medicalCondition ?? params.conditionId ?? params.condition ?? 'all').trim();
  const hasMin = params.ageMin !== undefined && params.ageMin !== null && String(params.ageMin).trim() !== '';
  const hasMax = params.ageMax !== undefined && params.ageMax !== null && String(params.ageMax).trim() !== '';
  const ageMin = hasMin ? Math.max(0, Number(params.ageMin) || 0) : 0;
  const ageMax = hasMax ? Math.min(120, Number(params.ageMax) || 120) : 120;
  const ageFilterActive = (hasMin && ageMin > 0) || (hasMax && ageMax < 120);

  let cutoffDays = null;
  if (dateRaw === '1' || dateRaw === '30' || dateRaw === '30d' || dateRaw === '1m') cutoffDays = 30;
  else if (dateRaw === '3' || dateRaw === '90' || dateRaw === '90d' || dateRaw === '3m') cutoffDays = 90;
  else if (dateRaw === '12' || dateRaw === '365' || dateRaw === '365d' || dateRaw === '12m' || dateRaw === '1y') cutoffDays = 365;
  const nowMs = Date.now();

  let latestApptByPatient = null;
  if (cutoffDays !== null) {
    latestApptByPatient = new Map();
    for (const a of state.appointments || []) {
      if (String(a.status || '').toLowerCase() === 'cancelled') continue;
      const ms = parsePatientActivityDateMs(a.date);
      if (!ms) continue;
      const key = String(a.patientId);
      const prev = latestApptByPatient.get(key) || 0;
      if (ms > prev) latestApptByPatient.set(key, ms);
    }
  }

  const grpMatch = groupRaw && !['all', 'n/a'].includes(groupRaw.toLowerCase())
    ? (state.groupsList || []).find((g) => String(g.id) === groupRaw || g.name.toLowerCase() === groupRaw.toLowerCase())
    : null;
  const grpTargets = groupRaw && !['all', 'n/a'].includes(groupRaw.toLowerCase())
    ? [groupRaw.toLowerCase(), grpMatch && grpMatch.name.toLowerCase(), grpMatch && String(grpMatch.id)].filter(Boolean)
    : [];

  const condMatch = condRaw && !['all', 'n/a'].includes(condRaw.toLowerCase())
    ? (state.medicalConditionsMaster || []).find((m) => String(m.id) === condRaw || m.name.toLowerCase() === condRaw.toLowerCase())
    : null;
  const condTargets = condRaw && !['all', 'n/a'].includes(condRaw.toLowerCase())
    ? [condRaw.toLowerCase(), condMatch && condMatch.name.toLowerCase(), condMatch && String(condMatch.id)].filter(Boolean)
    : [];

  let skippedNoPhone = 0;
  const matched = state.patients.filter((p) => {
    if (p.active === false) return false;
    if (genderRaw === 'none') return false;
    if (['1', 'male', 'm'].includes(genderRaw) && String(p.gender) !== '1') return false;
    if (['2', 'female', 'f'].includes(genderRaw) && String(p.gender) !== '2') return false;
    if (locRaw && !['all', 'n/a'].includes(locRaw)) {
      const pLocName = String(p.locationName || '').toLowerCase();
      if (String(p.locationId || '').toLowerCase() !== locRaw && !pLocName.includes(locRaw)) return false;
    }
    if (ageFilterActive) {
      const age = computePatientAgeYears(p);
      if (age === null || age < ageMin || age > ageMax) return false;
    }
    if (grpTargets.length) {
      const pg = String(p.patientGroup || p.groupId || p.group || '').toLowerCase();
      if (!grpTargets.includes(pg)) return false;
    }
    if (condTargets.length) {
      const conds = state.patientConditions[p.id] || [];
      const hist = String(p.medicalHistory || '').toLowerCase();
      const hit = conds.some((c) => condTargets.includes(String(c.id || '').toLowerCase()) || condTargets.includes(String(c.name || '').toLowerCase()))
        || condTargets.some((t) => hist.includes(t));
      if (!hit) return false;
    }
    if (cutoffDays !== null) {
      const baseMs = parsePatientActivityDateMs(p.lastVisitDate || p.addedDate) || 0;
      const apptMs = latestApptByPatient.get(String(p.id)) || 0;
      const latestMs = Math.max(baseMs, apptMs);
      if (!latestMs || (nowMs - latestMs) > cutoffDays * 86400000) return false;
    }
    if (String(p.mobile || '').replace(/\D/g, '').length < 7) {
      skippedNoPhone += 1;
      return false;
    }
    return true;
  });

  return {
    patients: matched,
    skippedNoPhone,
    filters: {
      gender: genderRaw || 'all',
      locationId: locRaw || 'all',
      dateWindow: cutoffDays ? `${cutoffDays}d` : 'all',
      ageMin,
      ageMax,
      patientGroup: groupRaw || 'all',
      medicalCondition: condRaw || 'all'
    }
  };
}

  return {
    buildPatientCommunicationFragment,
    buildPatientCommunicationHtml,
    buildVideosListHtml,
    filterAudiencePatients
  };
}

module.exports = {
  SOCIAL_POSTERS,
  PATIENT_CONNECT_PRESETS,
  buildSocialCardsHtml,
  generateSocialImageSvg,
  createMiscViews
};
