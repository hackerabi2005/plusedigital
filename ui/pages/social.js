(function () {

      var POSTERS = [
        { group: 'Festivals', category: 'Dussehra', title: 'Dussehra' },
        { group: 'Health Days', category: 'Independence Day', title: 'Happy Independence Day' },
        { group: 'Festivals', category: 'Christmas', title: 'Christmas' },
        { group: 'Health Days', category: 'Republic Day', title: 'Republic Day' },
        { group: 'Festivals', category: 'Holi', title: 'Holi' },
        { group: 'Festivals', category: 'Shivratri', title: 'Shivratri' },
        { group: 'Health Days', category: 'World Environment Day', title: 'World Environment Day' },
        { group: 'Festivals', category: 'Ganesh Chaturthi', title: 'Ganesh Chaturthi' },
        { group: 'Festivals', category: 'Akshay Tritiya', title: 'Akshay Tritiya' },
        { group: 'Festivals', category: 'Eid Mubarak', title: 'Eid Mubarak' },
        { group: 'Festivals', category: 'Pongal', title: 'Pongal' },
        { group: 'Festivals', category: 'Janmashtami', title: 'Janmashtami' },
        { group: 'Festivals', category: 'Uttarayan', title: 'Uttarayan' },
        { group: 'Festivals', category: 'Ugadi', title: 'Ugadi' },
        { group: 'Festivals', category: 'Navratri', title: 'Navratri' },
        { group: 'Festivals', category: 'Onam', title: 'Onam' },
        { group: 'Health Days', category: 'World Health Day', title: 'World Health Day' },
        { group: 'Health Days', category: "Dentist's Day", title: "Happy Dentist's Day" },
        { group: 'Festivals', category: 'New Year', title: 'Happy New Year' },
        { group: 'Dental Tips', category: 'Dental', title: 'Clean Dental Tips' },
        { group: 'Festivals', category: 'Diwali', title: 'Happy Diwali' },
        { group: 'Dental Tips', category: 'Dental', title: 'Modern Dental Care' },
        { group: 'Dental Tips', category: 'Dental', title: 'Simple Dental Health' }
      ];

      var activeCategory = 'All';
      var searchQuery = '';
      var pillsEl = document.getElementById('socialCategoryPills');
      var gridEl = document.getElementById('socialPosterGrid');
      var emptyEl = document.getElementById('socialEmptyState');
      var countEl = document.getElementById('socialCountBadge');
      var searchEl = document.getElementById('socialSearchInput');

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      function posterUrl(p) {
        var doc = window.__DENTAGRAM_DOCTOR__ || {};
        var tid = doc.userId || doc.loginId || 'dg';
        var brandKey = (doc.clinicName || '') + '|' + (Array.isArray(doc.locations) ? doc.locations.map(function (l) { return l.name; }).join(',') : '');
        return '/social/image?title=' + encodeURIComponent(p.title) + '&category=' + encodeURIComponent(p.category) + '&t=' + encodeURIComponent(tid) + '&v=' + encodeURIComponent(brandKey || 'dg3');
      }

      function buildCaption(p) {
        var doc = window.__DENTAGRAM_DOCTOR__ || {};
        var clinic = doc.clinicName || 'Dentagram Dental Clinic';
        var branches = Array.isArray(doc.locations) && doc.locations.length
          ? ' (' + doc.locations.map(function (l) { return l.name; }).filter(Boolean).join(' & ') + ')'
          : '';
        return p.title + ' — Warm wishes from ' + clinic + branches + '. Book your preventive dental check-up today!';
      }

      var GROUP_TABS = ['All', 'Festivals', 'Health Days', 'Dental Tips'];

      function renderPills() {
        pillsEl.innerHTML = GROUP_TABS.map(function (grp) {
          var pressed = grp === activeCategory ? 'true' : 'false';
          return '<button type="button" class="social-pill" data-cat="' + esc(grp) + '" aria-pressed="' + pressed + '">' + esc(grp) + '</button>';
        }).join('');
      }

      function renderGrid() {
        var q = searchQuery.trim();
        var catFiltered = activeCategory === 'All'
          ? POSTERS
          : POSTERS.filter(function (p) { return p.group === activeCategory; });

        var filtered = catFiltered;
        if (q) {
          if (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function') {
            filtered = window.pulseWasm.filterRecords(catFiltered, {
              query: q,
              getText: function (p) {
                return [p.title, p.category, p.group].filter(Boolean).join(' ');
              }
            }).items;
          } else {
            var ql = q.toLowerCase();
            filtered = catFiltered.filter(function (p) {
              return p.title.toLowerCase().indexOf(ql) >= 0 || p.category.toLowerCase().indexOf(ql) >= 0 || p.group.toLowerCase().indexOf(ql) >= 0;
            });
          }
        }

        countEl.textContent = filtered.length + (filtered.length === 1 ? ' poster' : ' posters');

        if (!filtered.length) {
          gridEl.innerHTML = '';
          emptyEl.style.display = 'flex';
          return;
        }

        emptyEl.style.display = 'none';
        gridEl.innerHTML = filtered.map(function (p, idx) {
          var url = posterUrl(p);
          var slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clinic-poster';
          var caption = buildCaption(p);
          var loadingAttr = idx >= 4 ? 'loading="lazy"' : 'loading="eager"';
          return '<div class="col-xl-3 col-lg-4 col-md-6 col-12 mb-3">' +
            '<article class="card poster-card">' +
              '<div class="poster-img-wrap ui-loading-skeleton">' +
                '<img class="js-poster-img" src="' + esc(url) + '" alt="' + esc(p.title) + ' clinic poster" width="600" height="360" ' + loadingAttr + ' decoding="async">' +
              '</div>' +
              '<div class="poster-body">' +
                '<h2 class="h6 m-0" style="font-weight:600;color:var(--ui-ink);">' + esc(p.title) + '</h2>' +
                '<div class="d-flex flex-nowrap" style="gap:6px;">' +
                  '<button type="button" class="btn btn-sm btn-primary flex-grow-1 px-2 js-download-png" style="white-space:nowrap;" data-url="' + esc(url) + '" data-slug="' + esc(slug) + '" title="Download 1080×1080 PNG"><i class="fas fa-image mr-1" aria-hidden="true"></i>PNG</button>' +
                  '<a href="' + esc(url) + '" download="' + esc(slug) + '.svg" class="btn btn-sm btn-outline-secondary px-2" style="white-space:nowrap;" title="Download vector SVG"><i class="fas fa-download mr-1" aria-hidden="true"></i>SVG</a>' +
                  '<button type="button" class="btn btn-sm btn-outline-secondary px-2 js-copy-caption" style="white-space:nowrap;" data-caption="' + esc(caption) + '" title="Copy social caption"><i class="fas fa-copy mr-1" aria-hidden="true"></i>Copy</button>' +
                '</div>' +
              '</div>' +
            '</article>' +
          '</div>';
        }).join('');

        gridEl.querySelectorAll('img.js-poster-img').forEach(function (img) {
          var wrap = img.closest('.poster-img-wrap');
          var markLoaded = function () {
            if (wrap) {
              wrap.classList.remove('ui-loading-skeleton');
              wrap.classList.add('is-loaded');
            }
          };
          var markBroken = function () {
            markLoaded();
            if (!wrap || wrap.querySelector('.js-poster-fallback')) return;
            img.style.display = 'none';
            var fb = document.createElement('div');
            fb.className = 'js-poster-fallback d-flex flex-column align-items-center justify-content-center text-muted small p-3 text-center';
            fb.style.cssText = 'position:absolute;inset:0;background:var(--ui-mint-soft,#F0F7F6);';
            fb.innerHTML = '<i class="far fa-image mb-1" style="font-size:20px;" aria-hidden="true"></i><span>Preview unavailable</span>';
            wrap.appendChild(fb);
          };
          if (img.complete) {
            if (img.naturalWidth === 0) markBroken();
            else markLoaded();
          } else {
            img.addEventListener('load', markLoaded, { once: true });
            img.addEventListener('error', markBroken, { once: true });
          }
        });
      }

      pillsEl.addEventListener('click', function (e) {
        var btn = e.target.closest('.social-pill');
        if (!btn) return;
        activeCategory = btn.getAttribute('data-cat') || 'All';
        renderPills();
        renderGrid();
      });

      function downloadPosterAsPng(url, slug, btnEl) {
        if (btnEl) btnEl.disabled = true;
        fetch(url, { credentials: 'same-origin' })
          .then(function (r) { if (!r.ok) throw new Error('Could not fetch poster'); return r.text(); })
          .then(function (svgText) {
            return new Promise(function (resolve, reject) {
              var blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
              var objUrl = URL.createObjectURL(blob);
              var img = new Image();
              img.onload = function () {
                try {
                  var canvas = document.createElement('canvas');
                  canvas.width = 1080;
                  canvas.height = 1080;
                  var ctx = canvas.getContext('2d');
                  ctx.fillStyle = '#FFFFFF';
                  ctx.fillRect(0, 0, 1080, 1080);
                  var scale = Math.min(1080 / (img.naturalWidth || 600), 1080 / (img.naturalHeight || 360));
                  var dw = (img.naturalWidth || 600) * scale;
                  var dh = (img.naturalHeight || 360) * scale;
                  ctx.drawImage(img, (1080 - dw) / 2, (1080 - dh) / 2, dw, dh);
                  URL.revokeObjectURL(objUrl);
                  var pngUrl = canvas.toDataURL('image/png');
                  var a = document.createElement('a');
                  a.href = pngUrl;
                  a.download = (slug || 'clinic-poster') + '.png';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  resolve();
                } catch (err) {
                  URL.revokeObjectURL(objUrl);
                  reject(err);
                }
              };
              img.onerror = function () { URL.revokeObjectURL(objUrl); reject(new Error('PNG render failed')); };
              img.src = objUrl;
            });
          })
          .then(function () {
            if (window.uiNotify) window.uiNotify('High-res PNG (1080×1080) downloaded', 'success');
          })
          .catch(function () {
            if (window.uiNotify) window.uiNotify('Could not export PNG — try downloading SVG.', 'error');
          })
          .finally(function () {
            if (btnEl) btnEl.disabled = false;
          });
      }

      gridEl.addEventListener('click', function (e) {
        var pngBtn = e.target.closest('.js-download-png');
        if (pngBtn) {
          downloadPosterAsPng(pngBtn.getAttribute('data-url'), pngBtn.getAttribute('data-slug'), pngBtn);
          return;
        }
        var btn = e.target.closest('.js-copy-caption');
        if (!btn) return;
        var text = btn.getAttribute('data-caption') || '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            if (window.uiNotify) window.uiNotify('Caption copied to clipboard');
          }).catch(function () {
            if (window.uiNotify) window.uiNotify('Caption ready to paste');
          });
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          var copiedOk = false;
          try { copiedOk = Boolean(document.execCommand('copy')); } catch (err) { console.warn('Copy command failed', err); }
          document.body.removeChild(ta);
          if (window.uiNotify) window.uiNotify(copiedOk ? 'Caption copied to clipboard' : 'Could not copy automatically. Please copy manually.', copiedOk ? 'success' : 'error');
        }
      });

      searchEl.addEventListener('input', function () {
        searchQuery = searchEl.value || '';
        renderGrid();
      });

      document.getElementById('socialResetBtn').addEventListener('click', function () {
        activeCategory = 'All';
        searchQuery = '';
        searchEl.value = '';
        renderPills();
        renderGrid();
      });

      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        fetch('/api/doctor/me', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (res) {
            if (res && res.ok && res.doctor) {
              window.__DENTAGRAM_DOCTOR__ = res.doctor;
              renderGrid();
            }
          }).catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not refresh clinic poster details.', 'error');
          });
      });

      renderPills();
      renderGrid();
    })();
