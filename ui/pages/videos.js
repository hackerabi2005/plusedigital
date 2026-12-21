(function () {
      var allVideos = [];
      var activeCategory = 'All';
      var searchQuery = '';
      var activeGuideVideo = null;

      var pillsEl = document.getElementById('videoCategoryPills');
      var gridEl = document.getElementById('youtubevideo');
      var emptyEl = document.getElementById('videoEmptyState');
      var countEl = document.getElementById('videoCountBadge');
      var searchEl = document.getElementById('videoSearchInput');

      var guideModal = document.getElementById('guideModalBackdrop');
      var editModal = document.getElementById('editModalBackdrop');

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      var TALKING_POINTS = {
        'vid-1': [
          'Local anesthesia keeps the tooth completely numb while inflamed pulp tissue is gently removed.',
          'Canals are disinfected, shaped, and sealed to prevent reinfection and preserve your natural root.',
          'A full-coverage crown is recommended afterward to protect the tooth from chewing fractures.'
        ],
        'vid-2': [
          'Angle soft bristles at 45 degrees toward the gumline using short, gentle circular strokes for 2 minutes.',
          'Clean between every tooth once daily with floss or interdental brushes where bristles cannot reach.',
          'Replace toothbrushes every 3 months and use pea-sized fluoridated toothpaste morning and night.'
        ],
        'vid-3': [
          'A medical-grade titanium fixture replaces the missing tooth root without grinding adjacent healthy teeth.',
          'Bone integration takes 8–12 weeks on average before the final zirconia or ceramic crown is attached.',
          'Brush and floss around the implant crown daily and attend 6-month hygiene checks.'
        ],
        'vid-4': [
          'Ultrasonic vibrations lift calcified tartar above and below the gumline without scratching enamel.',
          'Removing bacterial deposits resolves gum bleeding, swelling, and persistent bad breath.',
          'Routine scaling every 6 months helps prevent progressive periodontal bone loss.'
        ],
        'vid-5': [
          'Both braces and clear aligners apply gentle, controlled force to guide teeth into balanced alignment.',
          'Clear aligners must be worn 20–22 hours daily and removed only for meals and brushing.',
          'Consistent retainer wear after active treatment prevents teeth from drifting back.'
        ],
        'vid-6': [
          'Custom crowns encase weakened, cracked, or root-canal-treated teeth to restore full chewing strength.',
          'Zirconia offers high durability for molars, while layered ceramics match front-tooth translucency.',
          'Avoid biting ice or hard shells and floss cleanly around the crown margin each evening.'
        ],
        'vid-7': [
          'Bite firmly on sterile gauze for 45 minutes after extraction to form a stable protective blood clot.',
          'Avoid spitting forcefully, rinsing, smoking, or drinking through straws for the first 24 hours.',
          'Start gentle warm salt-water rinses after 24 hours and eat soft, cool foods for 1–2 days.'
        ],
        'vid-8': [
          'Exposed dentin tubules near worn enamel or receding gums transmit sudden hot, cold, or sweet triggers.',
          'Desensitizing toothpaste, fluoride varnish, or bonded resin seals exposed root surfaces comfortably.',
          'Use gentle brushing pressure and limit acidic beverages to prevent further enamel wear.'
        ],
        'vid-9': [
          'Pit-and-fissure sealants coat deep grooves on newly erupted back molars to block food and bacteria.',
          'Placement is painless, requires no drilling, and takes only a few minutes per tooth.',
          'Combine sealants with 6-month fluoride checks and supervised evening brushing.'
        ],
        'vid-10': [
          'Impacted wisdom teeth trap plaque behind second molars, causing pericoronitis, swelling, or decay.',
          'A radiograph confirms root position relative to jaw nerves before planning comfortable removal.',
          'Early planned removal heals faster and protects neighboring molar bone support.'
        ],
        'vid-11': [
          'Decay is selectively removed while preserving maximum healthy natural tooth structure.',
          'Shade-matched composite resin bonds directly to enamel and hardens immediately under curing light.',
          'You can chew carefully right after numbness wears off, as the restoration is fully set.'
        ],
        'vid-12': [
          'A fixed bridge anchors a lifelike replacement tooth to neighboring teeth across a 1–2 tooth gap.',
          'Closing the gap prevents opposing and adjacent teeth from shifting out of your bite.',
          'Use a floss threader or water flosser daily underneath the bridge pontic to keep gums healthy.'
        ],
        'vid-13': [
          'Deep periodontal pockets harbor bacteria that gradually erode supporting jawbone around roots.',
          'Scaling and root planing smooths root surfaces so inflamed gums can reattach snugly.',
          'Three-to-four-month maintenance cleanings keep pocket depths stable long term.'
        ],
        'vid-14': [
          'Nighttime grinding places heavy lateral forces on enamel, restorations, and jaw joints.',
          'A custom-fitted occlusal night guard cushions teeth and relaxes strained jaw muscles.',
          'Rinse the guard with cool water daily and store it dry in its ventilated case.'
        ],
        'vid-15': [
          'In-office whitening isolates and protects gums before applying clinically controlled whitening gel.',
          'Temporary mild tooth sensitivity settles within 24–48 hours using remineralizing paste.',
          'Limit coffee, tea, and turmeric staining during the first 48 hours for lasting brightness.'
        ],
        'vid-16': [
          'Brush removable dentures daily over a folded towel using a soft denture brush and non-abrasive cleanser.',
          'Remove dentures overnight and soak in plain water or cleansing solution so gum tissues can rest.',
          'Schedule periodic fit checks for relining as jaw ridges naturally remodel over time.'
        ],
        'vid-17': [
          'Elevated blood glucose slows gum healing and increases vulnerability to periodontal infection.',
          'Treating active gum inflammation can in turn support steadier glycemic control.',
          'Share recent HbA1c readings and morning meal/medication timing before surgical visits.'
        ],
        'vid-18': [
          'For an avulsed permanent tooth, hold only by the crown—never touch or scrub the root surface.',
          'Store the tooth in cold milk or inside the patient’s cheek and reach the clinic within 30–60 minutes.',
          'For chipped teeth or pain, bring any fragments and avoid applying aspirin directly to gums.'
        ]
      };

      function extractYoutubeId(rawUrl) {
        try {
          var u = new URL(String(rawUrl || '').trim());
          var h = String(u.hostname || '').toLowerCase();
          if (h === 'youtu.be') return u.pathname.replace(/^\//, '').split('/')[0] || '';
          if (h.indexOf('youtube') >= 0) {
            var vParam = u.searchParams.get('v');
            if (vParam) return vParam;
            var m = u.pathname.match(/\/embed\/([^/?]+)/);
            if (m && m[1]) return m[1];
          }
        } catch (ex) {
          console.warn('Invalid video URL:', rawUrl, ex);
        }
        return '';
      }

      function renderCategoryPosterSvg(v) {
        var cat = String((v && v.category) || 'Dental Care');
        var low = cat.toLowerCase();
        var bg1 = '#0B6466', bg2 = '#138A8D', accent = '#E0F0EE', iconPath = '<path d="M12 3C8.5 3 6 5.6 6 9c0 2.7 1.1 5 2 8.2.5 1.7 1.3 3.8 2.4 3.8.9 0 1.2-2.2 1.6-4.2.4 2 .7 4.2 1.6 4.2 1.1 0 1.9-2.1 2.4-3.8.9-3.2 2-5.5 2-8.2 0-3.4-2.5-6-6-6z"/>';
        if (low.indexOf('endo') >= 0 || low.indexOf('root') >= 0) {
          bg1 = '#1D4E56'; bg2 = '#2A7B88'; accent = '#D8F1F4';
          iconPath = '<path d="M12 3C8.5 3 6 5.6 6 9c0 2.7 1.1 5 2 8.2.5 1.7 1.3 3.8 2.4 3.8.9 0 1.2-2.2 1.6-4.2.4 2 .7 4.2 1.6 4.2 1.1 0 1.9-2.1 2.4-3.8.9-3.2 2-5.5 2-8.2 0-3.4-2.5-6-6-6z"/><path d="M12 7v8M9.5 11h5" stroke="#0B6466" stroke-width="1.6"/>';
        } else if (low.indexOf('ortho') >= 0 || low.indexOf('align') >= 0 || low.indexOf('brace') >= 0) {
          bg1 = '#1F4B6E'; bg2 = '#2E6FA3'; accent = '#DDECF8';
          iconPath = '<rect x="4" y="9" width="16" height="6" rx="3"/><line x1="8" y1="9" x2="8" y2="15"/><line x1="12" y1="9" x2="12" y2="15"/><line x1="16" y1="9" x2="16" y2="15"/>';
        } else if (low.indexOf('surg') >= 0 || low.indexOf('extract') >= 0 || low.indexOf('implant') >= 0 || low.indexOf('emerg') >= 0) {
          bg1 = '#5C3A21'; bg2 = '#8C5832'; accent = '#F8EBDD';
          iconPath = '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>';
        } else if (low.indexOf('perio') >= 0 || low.indexOf('gum') >= 0 || low.indexOf('hygiene') >= 0 || low.indexOf('prevent') >= 0) {
          bg1 = '#14594B'; bg2 = '#1E826E'; accent = '#DCF4EE';
          iconPath = '<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>';
        } else if (low.indexOf('prostho') >= 0 || low.indexOf('crown') >= 0 || low.indexOf('cosmetic') >= 0 || low.indexOf('restor') >= 0) {
          bg1 = '#3B4270'; bg2 = '#5560A3'; accent = '#E4E7F9';
          iconPath = '<path d="M12 2l2.6 5.4L20.5 8l-4.2 4.1 1 5.9L12 15.2 6.7 18l1-5.9L3.5 8l5.9-.6L12 2z"/>';
        }
        var rawTitle = String((v && v.title) || 'Patient Guide').trim();
        var words = rawTitle.split(/\s+/);
        var line1 = '';
        var line2 = '';
        words.forEach(function (w) {
          if (!line2 && (line1 ? (line1.length + 1 + w.length) : w.length) <= 28) {
            line1 = line1 ? (line1 + ' ' + w) : w;
          } else {
            line2 = line2 ? (line2 + ' ' + w) : w;
          }
        });
        if (!line1) line1 = rawTitle.slice(0, 28);
        if (line2.length > 32) line2 = line2.slice(0, 31).trim() + '\u2026';
        var titleAria = esc(rawTitle);
        var catTxt = esc(cat.toUpperCase().slice(0, 24));
        var uid = 'vg_' + String((v && v.id) || '0').replace(/[^a-zA-Z0-9]/g, '');
        var titleTspans = line2
          ? '<tspan x="34" dy="0">' + esc(line1) + '</tspan><tspan x="34" dy="30">' + esc(line2) + '</tspan>'
          : '<tspan x="34" dy="0">' + esc(line1) + '</tspan>';
        var subtitleY = line2 ? 248 : 222;
        return '<svg class="vid-poster-svg" viewBox="0 0 600 338" width="100%" height="100%" role="img" aria-label="' + titleAria + ' category graphic" style="display:block;width:100%;height:100%;">' +
          '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + bg1 + '"/><stop offset="100%" stop-color="' + bg2 + '"/></linearGradient></defs>' +
          '<rect width="600" height="338" fill="url(#' + uid + ')"/>' +
          '<circle cx="510" cy="60" r="110" fill="#ffffff" fill-opacity="0.06"/>' +
          '<circle cx="90" cy="295" r="95" fill="#ffffff" fill-opacity="0.06"/>' +
          '<rect x="34" y="34" width="68" height="68" rx="16" fill="' + accent + '" fill-opacity="0.18"/>' +
          '<g transform="translate(48, 48) scale(1.65)" fill="none" stroke="' + accent + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + iconPath + '</g>' +
          '<text x="34" y="146" fill="' + accent + '" font-family="system-ui,-apple-system,sans-serif" font-size="14" font-weight="700" letter-spacing="1.2">' + catTxt + '</text>' +
          '<text x="34" y="186" fill="#FFFFFF" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="700">' + titleTspans + '</text>' +
          '<text x="34" y="' + subtitleY + '" fill="' + accent + '" fill-opacity="0.88" font-family="system-ui,-apple-system,sans-serif" font-size="15">Dentagram Chairside Visual Guide</text>' +
        '</svg>';
      }

      function renderThumbMediaHtml(v) {
        var ytId = extractYoutubeId(v && v.embedUrl);
        if (ytId) {
          var ytThumb = 'https://i.ytimg.com/vi/' + encodeURIComponent(ytId) + '/hqdefault.jpg';
          return '<img src="' + esc(ytThumb) + '" alt="' + esc(v.title) + ' video thumbnail" width="600" height="338" loading="lazy" data-ui-hide-on-error="1">' +
            '<div style="display:none;width:100%;height:100%;">' + renderCategoryPosterSvg(v) + '</div>';
        }
        return renderCategoryPosterSvg(v);
      }

      function renderPills() {
        var cats = ['All'];
        allVideos.forEach(function (v) {
          var c = v.category || 'Dental Care';
          if (cats.indexOf(c) === -1) cats.push(c);
        });
        if (cats.indexOf(activeCategory) === -1) activeCategory = 'All';
        pillsEl.innerHTML = cats.map(function (c) {
          return '<button type="button" class="vid-pill" data-cat="' + esc(c) + '" aria-pressed="' + (c === activeCategory ? 'true' : 'false') + '">' + esc(c) + '</button>';
        }).join('');
      }

      function renderGrid() {
        var q = searchQuery.trim();
        var catFiltered = activeCategory === 'All'
          ? allVideos
          : allVideos.filter(function (v) { return (v.category || 'Dental Care') === activeCategory; });

        var filtered = catFiltered;
        if (q) {
          if (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function') {
            filtered = window.pulseWasm.filterRecords(catFiltered, {
              query: q,
              getText: function (v) {
                return [v.title, v.category, v.summary].filter(Boolean).join(' ');
              }
            }).items;
          } else {
            var ql = q.toLowerCase();
            filtered = catFiltered.filter(function (v) {
              return (v.title || '').toLowerCase().indexOf(ql) >= 0 ||
                     (v.category || '').toLowerCase().indexOf(ql) >= 0 ||
                     (v.summary || '').toLowerCase().indexOf(ql) >= 0;
            });
          }
        }

        countEl.textContent = filtered.length + (filtered.length === 1 ? ' topic' : ' topics');

        if (!filtered.length) {
          gridEl.innerHTML = '';
          emptyEl.style.display = 'flex';
          return;
        }
        emptyEl.style.display = 'none';
        gridEl.innerHTML = filtered.map(function (v) {
          var hasLink = Boolean(v.embedUrl && String(v.embedUrl).trim());
          var durationBadge = hasLink && v.duration
            ? '<span class="vid-duration" aria-hidden="true">' + esc(v.duration) + '</span>'
            : '';
          var hasYtThumb = Boolean(extractYoutubeId(v && v.embedUrl));
          var cardHeadingHtml = hasYtThumb
            ? '<h2 class="h6 mb-1" style="font-weight:600;color:var(--ui-ink);">' + esc(v.title) + '</h2>'
            : '<h2 class="sr-only">' + esc(v.title) + '</h2>';
          return '<div class="col-xl-4 col-md-6 col-12 mb-3">' +
            '<article class="card vid-card" data-video-id="' + esc(v.id) + '">' +
              '<div class="vid-thumb js-open-guide" data-id="' + esc(v.id) + '">' +
                renderThumbMediaHtml(v) +
                durationBadge +
              '</div>' +
              '<div class="p-3 d-flex flex-column justify-content-between flex-grow-1">' +
                '<div>' +
                  '<div class="d-flex justify-content-between align-items-center mb-2" style="gap:6px;">' +
                    '<span class="badge ui-badge ui-badge-teal">' + esc(v.category || 'Dental Care') + '</span>' +
                    '<span class="small" style="color:' + (hasLink ? '#085E33' : '#475B58') + ';font-weight:600;">' + (hasLink ? 'Hosted Video' : 'Chairside Guide') + '</span>' +
                  '</div>' +
                  cardHeadingHtml +
                  '<p class="small text-muted mb-3">' + esc(v.summary || 'Chairside patient education summary.') + '</p>' +
                '</div>' +
                '<div class="d-flex flex-wrap pt-2 border-top" style="gap:8px;">' +
                  '<button type="button" class="btn btn-sm btn-primary flex-grow-1 js-open-guide" data-id="' + esc(v.id) + '">' + (hasLink ? 'Open &amp; Play' : 'Open Guide') + '</button>' +
                  '<button type="button" class="btn btn-sm btn-outline-secondary js-edit-video" data-id="' + esc(v.id) + '">Edit Link</button>' +
                '</div>' +
              '</div>' +
            '</article>' +
          '</div>';
        }).join('');
      }

      function fetchVideos() {
        fetch('/api/videos', { credentials: 'same-origin' })
          .then(function (r) { return r.json(); })
          .then(function (payload) {
            allVideos = Array.isArray(payload.videos) ? payload.videos : [];
            renderPills();
            renderGrid();
          })
          .catch(function () {
            gridEl.innerHTML = '<div class="col-12"><div class="ui-error-banner">Could not load clinic video catalog.</div></div>';
          });
      }

      function openGuideModal(id, openerEl) {
        var v = allVideos.find(function (x) { return x.id === id; });
        if (!v) return;
        activeGuideVideo = v;
        document.getElementById('guideModalCat').textContent = v.category || 'Dental Care';
        document.getElementById('guideModalTitle').textContent = v.title;
        document.getElementById('guideModalSummary').textContent = v.summary || '';
        var ptsEl = document.getElementById('guideTalkingPointsList');
        if (ptsEl) {
          var pts = TALKING_POINTS[v.id] || [
            'Discuss clinical indications, comfort steps, and expected appointment duration for ' + v.title + '.',
            'Confirm home care hygiene instructions and any follow-up precautions.',
            'Provide a printed treatment summary from Consultation Preview & Print if requested.'
          ];
          ptsEl.innerHTML = pts.map(function (pt) { return '<li>' + esc(pt) + '</li>'; }).join('');
        }
        var mediaArea = document.getElementById('guideMediaArea');
        var hasLink = Boolean(v.embedUrl && String(v.embedUrl).trim());
        if (hasLink) {
          mediaArea.innerHTML =
            '<div class="p-3 rounded border text-center" style="background:var(--ui-surface-subtle,#F2F6F5);">' +
              '<div class="rounded overflow-hidden mb-3" style="max-height:220px;aspect-ratio:16/9;margin:0 auto;">' + renderThumbMediaHtml(v) + '</div>' +
              '<p class="small text-muted mb-2">An external video embed URL is attached. It stays unloaded until you click below.</p>' +
              '<button type="button" id="loadExternalEmbedBtn" class="btn btn-sm btn-primary"><i class="fas fa-play mr-1" aria-hidden="true"></i>Load External Video</button>' +
            '</div>';
          var playBtn = document.getElementById('loadExternalEmbedBtn');
          if (playBtn) {
            playBtn.addEventListener('click', function () {
              var rawUrl = String(v.embedUrl || '').trim();
              if (!isAllowedEmbedUrl(rawUrl)) {
                if (window.uiNotify) window.uiNotify('Only HTTPS YouTube or Vimeo embed URLs are permitted.', 'error');
                return;
              }
              mediaArea.innerHTML = '<iframe class="vid-embed-frame" src="' + esc(rawUrl) + '" title="' + esc(v.title) + '" sandbox="allow-scripts allow-same-origin allow-presentation" allowfullscreen referrerpolicy="no-referrer"></iframe>';
            });
          }
        } else {
          mediaArea.innerHTML =
            '<div class="rounded border overflow-hidden" style="aspect-ratio:16/9;">' + renderCategoryPosterSvg(v) + '</div>';
        }
        if (window.uiOpenModal) {
          window.uiOpenModal(guideModal, openerEl);
        } else {
          guideModal.setAttribute('data-ui-modal', 'open');
          guideModal.classList.add('is-open');
          guideModal.setAttribute('aria-hidden', 'false');
          guideModal.style.display = 'flex';
          document.getElementById('closeGuideModalBtn').focus();
        }
      }

      function closeGuideModal() {
        if (window.uiCloseModal) {
          window.uiCloseModal(guideModal);
        } else {
          guideModal.setAttribute('data-ui-modal', 'closed');
          guideModal.classList.remove('is-open');
          guideModal.setAttribute('aria-hidden', 'true');
          guideModal.style.display = 'none';
        }
        document.getElementById('guideMediaArea').innerHTML = '';
      }

      function openEditModal(video, openerEl) {
        document.getElementById('editModalTitle').textContent = video ? 'Edit Video Topic & Link' : 'Add Patient Education Video Link';
        document.getElementById('editVideoId').value = video ? video.id : '';
        document.getElementById('editVideoTitle').value = video ? video.title : '';
        document.getElementById('editVideoCategory').value = video ? (video.category || 'Preventive') : 'Preventive';
        document.getElementById('editVideoDuration').value = video ? (video.duration || '3:00') : '3:00';
        document.getElementById('editVideoSummary').value = video ? (video.summary || '') : '';
        document.getElementById('editVideoEmbedUrl').value = video ? (video.embedUrl || '') : '';
        var errBox = document.getElementById('editVideoError');
        if (errBox) { errBox.classList.add('d-none'); errBox.textContent = ''; }
        document.getElementById('deleteVideoBtn').style.display = video ? 'inline-block' : 'none';
        if (window.uiOpenModal) {
          window.uiOpenModal(editModal, openerEl);
        } else {
          editModal.setAttribute('data-ui-modal', 'open');
          editModal.classList.add('is-open');
          editModal.setAttribute('aria-hidden', 'false');
          editModal.style.display = 'flex';
        }
        setTimeout(function () {
          var tInp = document.getElementById('editVideoTitle');
          if (tInp && typeof tInp.focus === 'function') tInp.focus();
        }, 30);
      }

      function closeEditModal() {
        if (window.uiCloseModal) {
          window.uiCloseModal(editModal);
        } else {
          editModal.setAttribute('data-ui-modal', 'closed');
          editModal.classList.remove('is-open');
          editModal.setAttribute('aria-hidden', 'true');
          editModal.style.display = 'none';
        }
      }

      guideModal.addEventListener('ui:modal-close', function () {
        document.getElementById('guideMediaArea').innerHTML = '';
      });

      pillsEl.addEventListener('click', function (e) {
        var btn = e.target.closest('.vid-pill');
        if (!btn) return;
        activeCategory = btn.getAttribute('data-cat') || 'All';
        renderPills();
        renderGrid();
      });

      gridEl.addEventListener('click', function (e) {
        var openBtn = e.target.closest('.js-open-guide');
        if (openBtn) { openGuideModal(openBtn.getAttribute('data-id'), openBtn); return; }
        var editBtn = e.target.closest('.js-edit-video');
        if (editBtn) {
          var v = allVideos.find(function (x) { return x.id === editBtn.getAttribute('data-id'); });
          if (v) openEditModal(v, editBtn);
        }
      });

      gridEl.addEventListener('keydown', function (e) {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('js-open-guide')) {
          e.preventDefault();
          openGuideModal(e.target.getAttribute('data-id'), e.target);
        }
      });

      searchEl.addEventListener('input', function () {
        searchQuery = searchEl.value || '';
        renderGrid();
      });

      document.getElementById('videoResetBtn').addEventListener('click', function () {
        activeCategory = 'All';
        searchQuery = '';
        searchEl.value = '';
        renderPills();
        renderGrid();
      });

      document.getElementById('openAddVideoBtn').addEventListener('click', function () { openEditModal(null, this); });
      document.getElementById('videoEmptyAddBtn').addEventListener('click', function () { openEditModal(null, this); });
      document.getElementById('closeGuideModalBtn').addEventListener('click', closeGuideModal);
      document.getElementById('guideDoneBtn').addEventListener('click', closeGuideModal);
      document.getElementById('guideAttachLinkBtn').addEventListener('click', function () {
        var v = activeGuideVideo;
        closeGuideModal();
        if (v) openEditModal(v, this);
      });
      document.getElementById('closeEditModalBtn').addEventListener('click', closeEditModal);
      document.getElementById('cancelEditBtn').addEventListener('click', closeEditModal);

      function isAllowedEmbedUrl(rawUrl) {
        try {
          var u = new URL(String(rawUrl || '').trim());
          var h = String(u.hostname || '').toLowerCase();
          return u.protocol === 'https:' && (
            h === 'youtube.com' || h.endsWith('.youtube.com') ||
            h === 'youtu.be' || h === 'youtube-nocookie.com' || h.endsWith('.youtube-nocookie.com') ||
            h === 'vimeo.com' || h === 'player.vimeo.com'
          );
        } catch (ex) {
          return false;
        }
      }

      document.getElementById('videoEditForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var payload = {
          id: document.getElementById('editVideoId').value.trim(),
          title: document.getElementById('editVideoTitle').value.trim(),
          category: document.getElementById('editVideoCategory').value.trim() || 'Dental Care',
          duration: document.getElementById('editVideoDuration').value.trim() || '3:00',
          summary: document.getElementById('editVideoSummary').value.trim(),
          embedUrl: document.getElementById('editVideoEmbedUrl').value.trim()
        };
        var errBox = document.getElementById('editVideoError');
        var showVidErr = function (msg) {
          if (errBox) { errBox.textContent = msg; errBox.classList.remove('d-none'); }
          if (window.uiNotify) window.uiNotify(msg, 'error');
        };
        if (errBox) { errBox.classList.add('d-none'); errBox.textContent = ''; }
        if (!payload.title) return showVidErr('Please enter a video topic title.');
        if (payload.embedUrl && !isAllowedEmbedUrl(payload.embedUrl)) {
          return showVidErr('Only HTTPS YouTube or Vimeo embed URLs are permitted.');
        }
        fetch('/home/videos/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(payload)
        })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
          })
          .then(function (res) {
            if (!res.ok || (res.data && res.data.ok === false)) {
              var vErr = new Error((res.data && res.data.error) || (res.status >= 500 ? ('Server error (HTTP ' + res.status + '). Please try again.') : 'Could not save education topic.'));
              vErr.status = res.status || 400;
              throw vErr;
            }
            closeEditModal();
            fetchVideos();
            if (window.uiNotify) window.uiNotify('Education topic saved.', 'success');
            if (window.dentagramSync) window.dentagramSync.notify('videos');
          })
          .catch(function (err) {
            var msg = window.uiFormatFriendlyError
              ? window.uiFormatFriendlyError(err, 'Could not save education topic.')
              : ((err && err.message) || 'Could not save education topic.');
            showVidErr(msg);
          });
      });

      document.getElementById('deleteVideoBtn').addEventListener('click', function () {
        var delBtn = this;
        var id = document.getElementById('editVideoId').value.trim();
        var title = (document.getElementById('editVideoTitle') && document.getElementById('editVideoTitle').value.trim()) || 'this education topic';
        if (!id || delBtn.disabled) return;
        var runDelete = function () {
          delBtn.disabled = true;
          fetch('/home/videos/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: id })
          })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
            })
            .then(function (res) {
              if (!res.ok || (res.data && res.data.ok === false)) {
                var dvErr = new Error((res.data && res.data.error) || (res.status >= 500 ? ('Server error (HTTP ' + res.status + '). Please try again.') : 'Could not remove education topic.'));
                dvErr.status = res.status || 400;
                throw dvErr;
              }
              closeEditModal();
              fetchVideos();
              if (window.uiNotify) window.uiNotify('Education topic removed.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('videos');
            })
            .catch(function (err) {
              var msg = window.uiFormatFriendlyError
                ? window.uiFormatFriendlyError(err, 'Could not remove education topic.')
                : ((err && err.message) || 'Could not remove education topic.');
              var errBox = document.getElementById('editVideoError');
              if (errBox) { errBox.textContent = msg; errBox.classList.remove('d-none'); }
              if (window.uiNotify) window.uiNotify(msg, 'error');
            })
            .finally(function () { delBtn.disabled = false; });
        };
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({
            title: 'Delete Video Topic',
            message: 'Remove "' + title + '" from Patient Guides?',
            confirmLabel: 'Delete',
            danger: true
          }).then(function (ok) { if (ok) runDelete(); });
        } else {
          runDelete();
        }
      });

      fetchVideos();
    })();
