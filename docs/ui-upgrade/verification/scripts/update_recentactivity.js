const fs = require('fs');
const path = require('path');

const p = path.join(__dirname, 'cleaned-partials', 'home_recentactivity.html');
let c = fs.readFileSync(p, 'utf8');

c = c.replace(/<a\s+class="dashboardCheckin\s+text-center\s*"([^>]*)>/g,
  '<a class="dashboardCheckin text-center" href="javascript:void(0)" role="button" tabindex="0" aria-label="Check In Patient"$1>');

c = c.replace(/<a\s+class="dashboardConsultation\s+text-center\s*"([^>]*)>/g,
  '<a class="dashboardConsultation text-center" href="javascript:void(0)" role="button" tabindex="0" aria-label="Start Dental Consultation"$1>');

c = c.replace(/<a\s+class="dashboardAppointment\s+text-center\s*"([^>]*)>/g,
  '<a class="dashboardAppointment text-center" href="javascript:void(0)" role="button" tabindex="0" aria-label="Book Patient Appointment"$1>');

c = c.replace(/<img([^>]*src="[^"]*checkin\.svg"[^>]*)>/g, '<img$1 alt="Check In">');
c = c.replace(/<img([^>]*src="[^"]*consultation\.svg"[^>]*)>/g, '<img$1 alt="Consultation">');
c = c.replace(/<img([^>]*src="[^"]*calendar\.svg"[^>]*)>/g, '<img$1 alt="Appointment Calendar">');

fs.writeFileSync(p, c, 'utf8');
console.log('Updated home_recentactivity.html successfully.');
