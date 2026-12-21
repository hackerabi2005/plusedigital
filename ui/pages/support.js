(function () {

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      function renderTickets(tickets) {
        var list = Array.isArray(tickets) ? tickets : [];
        document.getElementById('ticketCountBadge').textContent = list.length + (list.length === 1 ? ' entry' : ' entries');
        var emptyEl = document.getElementById('ticketEmptyState');
        var wrapEl = document.getElementById('ticketTableWrap');
        var tbody = document.getElementById('ticketHistoryBody');
        if (!list.length) {
          emptyEl.style.display = 'flex';
          wrapEl.style.display = 'none';
          tbody.innerHTML = '';
          return;
        }
        emptyEl.style.display = 'none';
        wrapEl.style.display = 'block';
        tbody.innerHTML = list.map(function (t) {
          return '<tr>' +
            '<td data-label="Date" class="tabular-nums">' + esc(t.date) + '</td>' +
            '<td data-label="Staff">' + esc(t.name) + '</td>' +
            '<td data-label="Subject"><strong>' + esc(t.subject) + '</strong></td>' +
            '<td data-label="Details">' + esc(t.message) + '</td>' +
            '<td data-label="Status"><span class="ui-status ui-status-confirmed">' + esc(t.status === 'Logged Locally' ? 'Cloud Synced' : (t.status || 'Cloud Synced')) + '</span></td>' +
            '</tr>';
        }).join('');
      }

      var sessionTickets = [];

      function hydrate() {
        var countsEl = document.getElementById('diagCountsText');
        Promise.all([
          fetch('/api/dashboard/summary?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            }),
          fetch('/api/videos?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            })
        ])
          .then(function (pair) {
            var sum = pair[0] || {};
            var vidPayload = pair[1] || {};
            var k = sum.kpis || {};
            var pCount = Number(k.activePatients || 0);
            var aCount = Number(k.todayAppointments || 0);
            var lCount = Number(sum.overdueLabCount || 0);
            var vCount = Array.isArray(vidPayload.videos) ? vidPayload.videos.length : 0;
            if (countsEl) {
              countsEl.textContent =
                pCount + (pCount === 1 ? ' patient' : ' patients') + ' \u00B7 ' +
                aCount + (aCount === 1 ? ' today appt' : ' today appts') + ' \u00B7 ' +
                lCount + (lCount === 1 ? ' overdue lab' : ' overdue labs') + ' \u00B7 ' +
                vCount + (vCount === 1 ? ' education topic' : ' education topics');
            }
            if (sum.doctor && Array.isArray(sum.doctor.locations) && sum.doctor.locations.length) {
              var brEl = document.getElementById('diagBranchesText');
              if (brEl) brEl.textContent = sum.doctor.locations.map(function (loc) { return loc.name || loc; }).filter(Boolean).join(', ');
            }
            renderTickets(sessionTickets);
          })
          .catch(function (err) {
            if (countsEl && /checking/i.test(countsEl.textContent || '')) {
              countsEl.textContent = 'Unable to load clinic summary right now.';
            }
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load clinic summary.', 'error');
          });
      }

      document.getElementById('supportLogForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var subEl = document.getElementById('supportSubject');
        var msgEl = document.getElementById('supportMessage');
        var fb = document.getElementById('supportFeedback');
        var subject = subEl.value.trim();
        var message = msgEl.value.trim();
        subEl.classList.remove('is-invalid');
        msgEl.classList.remove('is-invalid');
        if (!subject || !message) {
          if (!subject) subEl.classList.add('is-invalid');
          if (!message) msgEl.classList.add('is-invalid');
          fb.className = 'ui-alert ui-alert-error mb-3';
          fb.setAttribute('role', 'alert');
          fb.textContent = !subject && !message
            ? 'Please enter both a Subject and Details before saving.'
            : (!subject ? 'Please enter a Subject for this clinic log entry.' : 'Please enter Details describing the note or issue.');
          fb.style.display = 'block';
          (!subject ? subEl : msgEl).focus();
          return;
        }
        fb.style.display = 'none';
        fb.setAttribute('role', 'status');
        fetch('/home/submitsupport', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            name: document.getElementById('supportName').value.trim(),
            email: document.getElementById('supportEmail').value.trim(),
            subject: subject,
            message: message
          })
        })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (res && res.ok) {
              if (res.ticket) sessionTickets.unshift(res.ticket);
              document.getElementById('supportSubject').value = '';
              document.getElementById('supportMessage').value = '';
              var fb = document.getElementById('supportFeedback');
              fb.className = 'ui-alert ui-alert-success mb-3';
              fb.textContent = 'Note saved to your isolated clinic log under ID ' + res.ticket.id + '.';
              fb.style.display = 'block';
              renderTickets(sessionTickets);
              if (window.uiNotify) window.uiNotify('Clinic note saved', 'success');
            } else {
              fb.className = 'ui-alert ui-alert-error mb-3';
              fb.textContent = (res && res.error) || 'Could not save clinic note.';
              fb.style.display = 'block';
            }
          })
          .catch(function (err) {
            fb.className = 'ui-alert ui-alert-error mb-3';
            fb.textContent = (err && err.message) || 'Could not save clinic note.';
            fb.style.display = 'block';
          });
      });

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { hydrate(); });
      else hydrate();
    })();
