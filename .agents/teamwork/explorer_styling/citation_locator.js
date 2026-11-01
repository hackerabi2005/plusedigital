const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '../../..');

function findLines(filePath, regexes) {
  const full = path.join(repoRoot, filePath);
  if (!fs.existsSync(full)) return console.log('File not found:', filePath);
  const lines = fs.readFileSync(full, 'utf8').split('\n');
  regexes.forEach(({ re, desc }) => {
    let found = false;
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        console.log(`[${desc}] ${filePath}:${i + 1} -> ${lines[i].trim().substring(0, 80)}`);
        found = true;
        break;
      }
    }
    if (!found) console.log(`[${desc}] ${filePath}: not found`);
  });
}

findLines('server.js', [
  { re: /GLOBAL_LAYOUT_FIX/, desc: 'GLOBAL_LAYOUT_FIX declaration' },
  { re: /function sendHtml/, desc: 'sendHtml implementation' },
  { re: /output\.replace\('<\/head>'/, desc: 'GLOBAL_LAYOUT_FIX injection in sendHtml' },
  { re: /padding-top: 75px !important;/, desc: 'Universal header padding hack' },
  { re: /z-index: 1040 !important;/, desc: 'Header z-index override' }
]);

findLines('cleaned-pages/account_login.html', [
  { re: /Site_min\.css/, desc: 'Site_min.css link' },
  { re: /<style/, desc: 'First <style> block' },
  { re: /style=/, desc: 'First inline style' },
  { re: /login_home\.css/, desc: 'login_home.css link' }
]);

findLines('cleaned-pages/appointment_list.html', [
  { re: /safariDesignSetting/, desc: 'Layout master style start' },
  { re: /btnAdvace-search/, desc: 'Header search style start' },
  { re: /desktop-search-custom-style/, desc: 'Desktop search bar style ID' },
  { re: /small_btn/, desc: 'Page-specific table styles' },
  { re: /id="contentPadding"/, desc: 'Hardcoded padding wrapper' },
  { re: /swal2/, desc: 'Embedded SweetAlert2 styles' }
]);

findLines('cleaned-pages/calendar.html', [
  { re: /fullcalendar\.css/, desc: 'FullCalendar stylesheet' },
  { re: /<div class="content-wrapper/, desc: 'Main content wrapper' },
  { re: /#calendar/, desc: 'Calendar DOM root' }
]);

findLines('cleaned-pages/dental_consultation.html', [
  { re: /dental\/normal/, desc: 'Odontogram tooth SVG image' },
  { re: /<div class="content-wrapper/, desc: 'Consultation content wrapper' },
  { re: /#odontogram|tooth/, desc: 'Tooth charting container' }
]);

findLines('cleaned-pages/patient_detail.html', [
  { re: /pd_personalDetail|personalDetail/, desc: 'Personal detail container/partial' },
  { re: /<div class="content-wrapper/, desc: 'Patient detail wrapper' }
]);

findLines('cleaned-pages/videos.html', [
  { re: /video_thumb\.svg/, desc: 'Video thumbnail SVG' },
  { re: /<div class="content-wrapper/, desc: 'Videos content wrapper' }
]);

findLines('cleaned-partials/lab_divlab.html', [
  { re: /<style/, desc: 'Lab divlab style tag' },
  { re: /style=/, desc: 'Lab divlab inline style' }
]);

findLines('cleaned-partials/appointment_timings.html', [
  { re: /<style/, desc: 'Appointment timings style tag' },
  { re: /style=/, desc: 'Appointment timings inline style' }
]);

findLines('captured-public-assets/Content/assets/local-fonts.css', [
  { re: /font-family: 'Roboto'/, desc: 'Roboto font-face declaration' },
  { re: /font-family: 'Material Icons'/, desc: 'Material Icons font-face declaration' }
]);

findLines('captured-public-assets/Content/Site_min.css', [
  { re: /\.header\s*\{/, desc: 'Site_min.css header class' },
  { re: /\.sidebar\s*\{/, desc: 'Site_min.css sidebar class' },
  { re: /skin-black/, desc: 'Skin black theme reference' }
]);
