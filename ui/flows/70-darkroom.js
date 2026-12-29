/* ui/flows/70-darkroom.js — R2 clinical file uploader & Dental Darkroom X-Ray/OPG/PDF lightbox viewer */

import {
  escHtml,
  formatDisplayDateShort,
  formatFriendlyError,
  parseJsonResponse,
  recordUiWarning,
  showToast,
  uiSwapHtml
} from './00-core.js';
import { notifyDataChanged } from './10-sync.js';
import { resolveChartPatientId } from './30-patients.js';
import { openConfirmModal } from './80-shell.js';

/* ==========================================================================
   15. R2 CLINICAL FILE UPLOADER, DENTAL DARKROOM VIEWER & DELEGATION
   ========================================================================== */
var R2_MAX_BYTES = 20 * 1024 * 1024;
var R2_MAX_THUMB_BYTES = 512 * 1024;
var R2_ALLOWED_MIMES = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'application/pdf': 'PDF'
};
var R2_EXT_TO_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf'
};
var R2_BLOCKED_EXT_RE = /\.(svg|svgz|html?|xhtml|xml|m?js|cjs|jsx|ts|tsx|php|phtml|asp|aspx|jsp|exe|dll|bat|cmd|sh|ps1|msi|vbs)$/i;

export function formatFileSize(bytes) {
  var n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return Math.round(n) + ' B';
  if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}

function normalizeUploadMime(file) {
  if (!file) return '';
  var name = String(file.name || '').trim();
  if (R2_BLOCKED_EXT_RE.test(name)) return '';
  var rawType = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (rawType === 'image/jpg') rawType = 'image/jpeg';
  if (rawType) {
    if (/(svg|html|xml|javascript|ecmascript|script|x-msdownload|x-sh)/i.test(rawType)) return '';
    if (R2_ALLOWED_MIMES[rawType]) return rawType;
    if (rawType !== 'application/octet-stream') return '';
  }
  var m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  var ext = m ? m[1] : '';
  return R2_EXT_TO_MIME[ext] || '';
}

export function validateUploadFile(file) {
  if (!file) {
    return { ok: false, error: 'Please select or drop a PNG, JPEG, WebP, or PDF file.' };
  }
  var mime = normalizeUploadMime(file);
  if (!mime) {
    return {
      ok: false,
      error: 'Unsupported file format. Only PNG, JPEG, WebP images and PDF documents are allowed (SVG, HTML, and unknown files are blocked).'
    };
  }
  var size = Number(file.size || 0);
  if (size <= 0) {
    return { ok: false, error: 'The selected file is empty (0 bytes).' };
  }
  if (size > R2_MAX_BYTES) {
    return {
      ok: false,
      error: 'File is too large (' + formatFileSize(size) + '). Maximum allowed size is 20 MB.'
    };
  }
  return { ok: true, mime: mime, label: R2_ALLOWED_MIMES[mime] };
}

var D1_SAFE_IMAGE_BYTES = 950 * 1024;

function compressImageForStorageIfNeeded(file, mime) {
  if (!file || !mime || mime === 'application/pdf') return Promise.resolve(file);
  if (Number(file.size || 0) <= D1_SAFE_IMAGE_BYTES) return Promise.resolve(file);
  if (typeof document === 'undefined' || typeof window.URL === 'undefined' || typeof window.URL.createObjectURL !== 'function') {
    return Promise.resolve(file);
  }
  return new Promise(function (resolve) {
    var done = false;
    var objectUrl = '';
    var finish = function (outFile) {
      if (done) return;
      done = true;
      if (objectUrl) {
        try { window.URL.revokeObjectURL(objectUrl); } catch (_e) { recordUiWarning('nonfatal', _e); }
      }
      resolve(outFile || file);
    };
    var timer = setTimeout(function () { finish(file); }, 6000);
    try {
      objectUrl = window.URL.createObjectURL(file);
      var img = new window.Image();
      img.onload = function () {
        try {
          var natW = img.naturalWidth || img.width || 0;
          var natH = img.naturalHeight || img.height || 0;
          if (!natW || !natH) { clearTimeout(timer); finish(file); return; }
          var maxDim = 1600;
          var scale = Math.min(1, maxDim / Math.max(natW, natH));
          var w = Math.max(1, Math.round(natW * scale));
          var h = Math.max(1, Math.round(natH * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          if (!ctx || typeof canvas.toBlob !== 'function') { clearTimeout(timer); finish(file); return; }
          ctx.drawImage(img, 0, 0, w, h);
          var qualities = [0.84, 0.72, 0.58, 0.45];
          var idx = 0;
          function tryNext() {
            if (idx >= qualities.length) { clearTimeout(timer); finish(file); return; }
            var q = qualities[idx++];
            canvas.toBlob(function (blob) {
              if (blob && blob.size > 0 && (blob.size <= D1_SAFE_IMAGE_BYTES || idx >= qualities.length)) {
                var baseName = String(file.name || 'xray').replace(/\.[^.]+$/, '');
                var outName = baseName + '.jpg';
                var wrapped = typeof window.File === 'function'
                  ? new window.File([blob], outName, { type: 'image/jpeg' })
                  : blob;
                if (!wrapped.name) wrapped.name = outName;
                clearTimeout(timer);
                finish(wrapped);
              } else {
                tryNext();
              }
            }, 'image/jpeg', q);
          }
          tryNext();
        } catch (_err) {
          clearTimeout(timer);
          finish(file);
        }
      };
      img.onerror = function () { clearTimeout(timer); finish(file); };
      img.src = objectUrl;
    } catch (_outer) {
      clearTimeout(timer);
      finish(file);
    }
  });
}

export function generateImageThumbnail(file, mime) {
  if (!file || !mime || mime === 'application/pdf') return Promise.resolve(null);
  if (typeof document === 'undefined' || typeof window.URL === 'undefined' || typeof window.URL.createObjectURL !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(function (resolve) {
    var done = false;
    var objectUrl = '';
    var finish = function (blob) {
      if (done) return;
      done = true;
      if (objectUrl) {
        try { window.URL.revokeObjectURL(objectUrl); } catch (_e) { recordUiWarning('nonfatal', _e); }
      }
      resolve(blob && blob.size > 0 && blob.size <= R2_MAX_THUMB_BYTES ? blob : null);
    };
    var timer = setTimeout(function () { finish(null); }, 4000);
    try {
      objectUrl = window.URL.createObjectURL(file);
      var img = new window.Image();
      img.onload = function () {
        try {
          var natW = img.naturalWidth || img.width || 0;
          var natH = img.naturalHeight || img.height || 0;
          if (!natW || !natH) {
            clearTimeout(timer);
            finish(null);
            return;
          }
          var maxW = 320;
          var maxH = 480;
          var scale = Math.min(1, maxW / natW, maxH / natH);
          var w = Math.max(1, Math.round(natW * scale));
          var h = Math.max(1, Math.round(natH * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          if (!ctx || typeof canvas.toBlob !== 'function') {
            clearTimeout(timer);
            finish(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(function (webpBlob) {
            if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0 && webpBlob.size <= R2_MAX_THUMB_BYTES) {
              clearTimeout(timer);
              finish(webpBlob);
              return;
            }
            try {
              canvas.toBlob(function (jpegBlob) {
                clearTimeout(timer);
                finish(jpegBlob);
              }, 'image/jpeg', 0.82);
            } catch (_e2) {
              clearTimeout(timer);
              finish(null);
            }
          }, 'image/webp', 0.82);
        } catch (_err) {
          clearTimeout(timer);
          finish(null);
        }
      };
      img.onerror = function () {
        clearTimeout(timer);
        finish(null);
      };
      img.src = objectUrl;
    } catch (_outer) {
      clearTimeout(timer);
      finish(null);
    }
  });
}

function updateR2QuotaPills(data) {
  if (!data || typeof data !== 'object') return;
  var rawUsed = data.usedBytes;
  var rawQuota = data.quotaBytes;
  var hasUsed = rawUsed !== null && rawUsed !== undefined && rawUsed !== '' && Number.isFinite(Number(rawUsed));
  var hasQuota = rawQuota !== null && rawQuota !== undefined && rawQuota !== '' && Number.isFinite(Number(rawQuota));
  if (!hasUsed && !hasQuota) return;
  var usedText = hasUsed ? formatFileSize(Number(rawUsed)) : '';
  var quotaText = hasQuota ? formatFileSize(Number(rawQuota)) : '';
  document.querySelectorAll('[data-r2-quota-pill]').forEach(function (pill) {
    if (hasUsed && hasQuota) {
      pill.textContent = 'Storage: ' + usedText + ' / ' + quotaText;
    } else if (hasUsed) {
      var cur = String(pill.textContent || '');
      var slashIdx = cur.indexOf('/');
      var suffix = slashIdx !== -1 ? cur.slice(slashIdx).trim() : '/ 250 MB';
      pill.textContent = 'Storage: ' + usedText + ' ' + suffix;
    }
  });
}

function renderGalleryCardHtml(f, fallbackPatientId) {
  var rawId = String(f.id || '');
  var rawPid = String(f.patientId || fallbackPatientId || resolveChartPatientId() || '');
  var id = escHtml(rawId);
  var pidEsc = escHtml(rawPid);
  var title = escHtml(f.title || f.fileName || 'Clinical File');
  var fileName = escHtml(f.fileName || '');
  var cat = escHtml(f.category || (f.mimeType === 'application/pdf' ? 'PDF' : 'X-Ray'));
  var tooth = escHtml(f.tooth || '');
  var mime = escHtml(f.mimeType || '');
  var contentUrl = escHtml(f.contentUrl || (rawId ? ('/api/files/' + encodeURIComponent(rawId) + '/content') : ''));
  var thumbUrl = escHtml(f.thumbUrl || f.contentUrl || '');
  var downloadUrl = escHtml(f.downloadUrl || (contentUrl ? (contentUrl + '?download=1') : ''));
  var date = escHtml(formatDisplayDateShort(f.date || ''));
  var notes = escHtml(f.notes || '');
  var sizeBytes = Number(f.sizeBytes || 0);
  var isPdf = /pdf/i.test(mime) || /\.pdf$/i.test(fileName);
  var hasBinary = f.hasBinary !== false && Boolean(contentUrl);
  var dataAttrs =
    ' data-file-id="' + id + '"' +
    ' data-content-url="' + contentUrl + '"' +
    ' data-thumb-url="' + thumbUrl + '"' +
    ' data-download-url="' + downloadUrl + '"' +
    ' data-title="' + title + '"' +
    ' data-file-name="' + fileName + '"' +
    ' data-category="' + cat + '"' +
    ' data-tooth="' + tooth + '"' +
    ' data-mime-type="' + mime + '"' +
    ' data-size-bytes="' + escHtml(String(sizeBytes)) + '"' +
    ' data-date="' + date + '"' +
    ' data-notes="' + notes + '"';

  var thumbInner = !hasBinary
    ? '<div class="ui-xray-thumb-placeholder"><i class="far fa-file-alt" aria-hidden="true"></i><span>Reference Only</span></div>'
    : (isPdf
      ? '<div class="ui-xray-thumb-placeholder ui-xray-thumb-pdf"><i class="far fa-file-pdf" aria-hidden="true"></i><span>PDF Document</span></div>'
      : '<img src="' + thumbUrl + '" alt="' + title + '" loading="lazy">');

  return '<article class="ui-xray-card" data-patient-id="' + pidEsc + '"' + dataAttrs + '>' +
    '<button type="button" class="ui-xray-thumb-box js-xray-open"' + dataAttrs + ' aria-label="View ' + title + '">' +
      thumbInner +
      '<span class="ui-xray-modality">' + cat + '</span>' +
      (tooth ? '<span class="ui-xray-tooth-badge tabular-nums">#' + tooth + '</span>' : '') +
    '</button>' +
    '<div class="ui-xray-card-body">' +
      '<div class="ui-xray-card-title">' + title + '</div>' +
      '<div class="ui-xray-card-meta tabular-nums">' +
        (date ? '<span>' + date + '</span>' : '') +
        (sizeBytes > 0 ? '<span>' + escHtml(formatFileSize(sizeBytes)) + '</span>' : '') +
      '</div>' +
      (notes ? '<div class="ui-xray-card-notes">' + notes + '</div>' : '') +
      '<div class="ui-xray-card-actions">' +
        (hasBinary ? '<button type="button" class="btn btn-xs btn-outline-primary js-xray-open"' + dataAttrs + '>View</button>' : '') +
        (downloadUrl ? '<a href="' + downloadUrl + '" class="btn btn-xs btn-outline-secondary" download>Download</a>' : '') +
        '<button type="button" class="btn btn-xs btn-outline-danger js-file-delete" data-ui-self-confirm="1" data-file-id="' + id + '" data-patient-id="' + pidEsc + '" data-file-title="' + title + '">Delete</button>' +
      '</div>' +
    '</div>' +
  '</article>';
}

function updateGalleryContainers(rootScope, items, patientId) {
  if (!Array.isArray(items)) return;
  var galleries = [];
  if (rootScope && rootScope.querySelectorAll) {
    rootScope.querySelectorAll('[data-r2-gallery]').forEach(function (g) { galleries.push(g); });
  }
  if (!galleries.length && patientId) {
    document.querySelectorAll('[data-r2-gallery][data-patient-id="' + String(patientId).replace(/"/g, '') + '"]').forEach(function (g) {
      galleries.push(g);
    });
  }
  galleries.forEach(function (gallery) {
    var galPid = patientId || gallery.getAttribute('data-patient-id') || '';
    if (!items.length) {
      uiSwapHtml(gallery, '<div class="ui-empty-state py-4"><p class="ui-empty-state-title mb-1">No files uploaded yet</p><p class="ui-empty-state-desc mb-0">Upload IOPA X-rays, OPGs, intraoral photos, or PDF lab reports above.</p></div>');
    } else {
      uiSwapHtml(gallery, items.map(function (item) {
        return renderGalleryCardHtml(item, galPid);
      }).join(''));
    }
  });
}

function buildUploaderErrorMsg(status, data) {
  if (data && data.error) return String(data.error);
  if (status === 401) return 'Your session has expired. Please sign in again and retry.';
  if (status === 413) return 'File exceeds the 20 MB limit or your clinic storage quota.';
  if (status === 415) return 'Unsupported or unsafe file type. Only PNG, JPEG, WebP, and PDF files are allowed.';
  if (status === 503) return 'Clinic file storage is temporarily unavailable. Please try again shortly.';
  if (status >= 500) return 'Server error (HTTP ' + status + '). Please try again.';
  return status ? ('Upload failed (HTTP ' + status + ').') : 'Network error or offline — upload failed. Your entered details were preserved.';
}

export function initUploaderContainer(container) {
  if (!container || container.nodeType !== 1 || container.dataset.r2UploaderBound === '1') return;
  container.dataset.r2UploaderBound = '1';

  var form = container.matches('form')
    ? container
    : (container.querySelector('form[data-r2-uploader-form], form') || container.closest('form'));
  var dropzone = container.querySelector('.ui-dropzone, [data-r2-dropzone]');
  var fileInput = container.querySelector('input[type="file"]') || (form && form.querySelector('input[type="file"]'));
  var browseBtn = container.querySelector('[data-r2-browse], .ui-dropzone-browse');
  var selectedEl = container.querySelector('[data-r2-selected], .ui-dropzone-selected');
  var progressWrap = container.querySelector('.ui-upload-progress');
  var progressBar = progressWrap ? progressWrap.querySelector('.ui-upload-progress-bar') : null;
  var statusEl = container.querySelector('[data-r2-status], .ui-upload-status');
  var errorEl = container.querySelector('[data-r2-error]');
  var feedbackEl = (form && form.querySelector('.ui-clinical-feedback')) || container.querySelector('.ui-clinical-feedback');

  if (fileInput && fileInput.hasAttribute('required')) {
    fileInput.dataset.r2Required = '1';
    fileInput.removeAttribute('required');
  }

  if (form && form.hasAttribute('onsubmit')) {
    form.removeAttribute('onsubmit');
  }

  if (!progressWrap) {
    progressWrap = document.createElement('div');
    progressWrap.className = 'ui-upload-progress';
    progressWrap.setAttribute('role', 'progressbar');
    progressWrap.setAttribute('aria-valuemin', '0');
    progressWrap.setAttribute('aria-valuemax', '100');
    progressWrap.setAttribute('aria-valuenow', '0');
    progressWrap.style.display = 'none';
    progressBar = document.createElement('div');
    progressBar.className = 'ui-upload-progress-bar';
    progressWrap.appendChild(progressBar);
    (dropzone && dropzone.parentNode ? dropzone.parentNode : container).appendChild(progressWrap);
  }

  if (!statusEl) {
    statusEl = document.createElement('div');
    statusEl.className = 'ui-upload-status';
    statusEl.setAttribute('data-r2-status', '1');
    statusEl.setAttribute('aria-live', 'polite');
    (progressWrap.parentNode || container).insertBefore(statusEl, progressWrap.nextSibling);
  } else if (!statusEl.getAttribute('aria-live')) {
    statusEl.setAttribute('aria-live', 'polite');
  }

  if (!errorEl) {
    errorEl = document.createElement('div');
    errorEl.className = 'ui-error-banner mt-2';
    errorEl.setAttribute('data-r2-error', '1');
    errorEl.setAttribute('role', 'alert');
    errorEl.style.display = 'none';
    (statusEl.parentNode || container).insertBefore(errorEl, statusEl.nextSibling);
  }

  var stagedFile = null;
  var uploading = false;
  var dragDepth = 0;

  function setError(msg) {
    if (errorEl) {
      if (msg) {
        errorEl.textContent = msg;
        errorEl.style.display = 'flex';
      } else {
        errorEl.textContent = '';
        errorEl.style.display = 'none';
      }
    }
    if (msg) {
      setStatus('');
    }
    if (feedbackEl && msg) {
      feedbackEl.className = 'ui-clinical-feedback';
      feedbackEl.textContent = '';
    }
  }

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg || '';
  }

  function setProgress(pct, active) {
    var clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    if (progressWrap) {
      progressWrap.classList.toggle('d-none', !active);
      progressWrap.style.display = active ? 'block' : 'none';
      progressWrap.setAttribute('aria-valuenow', String(clamped));
    }
    if (progressBar) {
      progressBar.style.width = clamped + '%';
    }
  }

  function renderSelectedFileInfo(file, meta) {
    if (!selectedEl) return;
    if (!file) {
      uiSwapHtml(selectedEl, '');
      selectedEl.classList.add('d-none');
      selectedEl.style.display = 'none';
      return;
    }
    selectedEl.classList.remove('d-none');
    selectedEl.style.display = 'flex';
    uiSwapHtml(selectedEl, 
      '<span class="ui-badge ui-badge-teal">' + escHtml(meta.label) + '</span>' +
      '<span class="ui-dropzone-file-name">' + escHtml(file.name) + '</span>' +
      '<span class="ui-dropzone-file-size tabular-nums">' + escHtml(formatFileSize(file.size)) + '</span>' +
      '<button type="button" class="btn btn-xs btn-outline-secondary ui-dropzone-clear" aria-label="Clear selected file">&times;</button>');
    var clearBtn = selectedEl.querySelector('.ui-dropzone-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        clearStagedFile();
      });
    }
  }

  function clearStagedFile() {
    stagedFile = null;
    if (fileInput) {
      try { fileInput.value = ''; } catch (_e) { recordUiWarning('nonfatal', _e); }
    }
    renderSelectedFileInfo(null);
    setStatus('');
    setProgress(0, false);
  }

  function stageSelectedFile(file) {
    setError('');
    var check = validateUploadFile(file);
    if (!check.ok) {
      stagedFile = null;
      if (fileInput) {
        try { fileInput.value = ''; } catch (_e) { recordUiWarning('nonfatal', _e); }
      }
      renderSelectedFileInfo(null);
      setProgress(0, false);
      setError(check.error);
      return false;
    }
    stagedFile = file;
    renderSelectedFileInfo(file, check);
    setStatus('Ready to upload: ' + file.name + ' (' + formatFileSize(file.size) + ').');
    if (form) {
      var titleInput = form.querySelector('input[name="title"], #fileTitle');
      if (titleInput && !String(titleInput.value || '').trim()) {
        titleInput.value = String(file.name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      }
    }
    return true;
  }

  if (dropzone) {
    if (!dropzone.hasAttribute('tabindex') && dropzone.tagName !== 'BUTTON') {
      dropzone.setAttribute('tabindex', '0');
    }
    if (!dropzone.getAttribute('role') && dropzone.tagName !== 'BUTTON' && dropzone.tagName !== 'LABEL') {
      dropzone.setAttribute('role', 'button');
    }
    if (!dropzone.getAttribute('aria-label')) {
      dropzone.setAttribute('aria-label', 'Upload radiograph or PDF. Press Enter or Space to browse files, or drag and drop here.');
    }

    dropzone.addEventListener('click', function (ev) {
      if (uploading) return;
      if (ev.target && ev.target.closest && ev.target.closest('.ui-dropzone-clear')) return;
      if (fileInput && ev.target === fileInput) return;
      if (ev.target && ev.target.closest && ev.target.closest('label[for]')) return;
      if (fileInput) fileInput.click();
    });

    dropzone.addEventListener('keydown', function (ev) {
      if (uploading) return;
      if (ev.key === 'Enter' || ev.key === ' ') {
        if (ev.target && ev.target.closest && ev.target.closest('.ui-dropzone-clear')) return;
        ev.preventDefault();
        if (fileInput) fileInput.click();
      }
    });

    dropzone.addEventListener('dragenter', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      dragDepth += 1;
      dropzone.classList.add('is-dragover');
    });

    dropzone.addEventListener('dragover', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
      dropzone.classList.add('is-dragover');
    });

    dropzone.addEventListener('dragleave', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 || (ev.relatedTarget && !dropzone.contains(ev.relatedTarget))) {
        dragDepth = 0;
        dropzone.classList.remove('is-dragover');
      }
    });

    dropzone.addEventListener('drop', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      dragDepth = 0;
      dropzone.classList.remove('is-dragover');
      if (uploading) return;
      var dt = ev.dataTransfer;
      var file = dt && dt.files && dt.files[0];
      if (!file) return;
      if (fileInput && typeof window.DataTransfer === 'function') {
        try {
          var syncDt = new window.DataTransfer();
          syncDt.items.add(file);
          fileInput.files = syncDt.files;
        } catch (_e) { recordUiWarning('nonfatal', _e); }
      }
      stageSelectedFile(file);
    });
  }

  if (browseBtn && !dropzone) {
    browseBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      if (!uploading && fileInput) fileInput.click();
    });
  }

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (f) stageSelectedFile(f);
    });
  }

  function getFieldVal(names, fallback) {
    for (var i = 0; i < names.length; i++) {
      var nm = names[i];
      var el = form ? form.querySelector('[name="' + nm + '"]') : container.querySelector('[name="' + nm + '"]');
      if (el && el.value !== undefined) return String(el.value).trim();
    }
    return fallback !== undefined ? String(fallback) : '';
  }

  function handleUploadSubmit(ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    if (uploading) return false;
    setError('');
    if (feedbackEl) {
      feedbackEl.className = 'ui-clinical-feedback';
      feedbackEl.textContent = '';
    }

    var file = stagedFile || (fileInput && fileInput.files && fileInput.files[0]) || null;
    var patientId = getFieldVal(['patientId', 'patientID'], container.getAttribute('data-patient-id') || resolveChartPatientId());
    var kind = getFieldVal(['kind'], container.getAttribute('data-kind') || 'file') || 'file';
    var title = getFieldVal(['title'], '');
    var category = getFieldVal(['category'], '');
    var tooth = getFieldVal(['tooth'], '');
    var notes = getFieldVal(['notes'], '');
    var legacyFileName = getFieldVal(['fileName'], '');

    // Legacy metadata-only reference fallback if no binary file selected but legacy fileName text was provided
    if (!file && legacyFileName && (!fileInput || !fileInput.hasAttribute('required'))) {
      var fallbackAction = (form && form.getAttribute('action')) || '/patient/addpatientfile';
      var sbRef = form ? form.querySelector('button[type="submit"]') : null;
      if (sbRef) { sbRef.disabled = true; sbRef.setAttribute('aria-busy', 'true'); }
      uploading = true;
      window.fetch(fallbackAction, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({
          patientId: patientId,
          kind: kind,
          title: title || legacyFileName,
          fileName: legacyFileName,
          category: category,
          tooth: tooth,
          notes: notes
        })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
      }).then(function (res) {
        if (!res.ok || (res.data && res.data.ok === false)) {
          throw new Error(buildUploaderErrorMsg(res.status, res.data));
        }
        var msg = (res.data && res.data.message) || 'Reference entry saved.';
        if (feedbackEl) {
          feedbackEl.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
          feedbackEl.textContent = msg;
        } else {
          showToast(msg, 'success');
        }
        if (form) {
          try { form.dispatchEvent(new CustomEvent('ui:clinical-saved', { bubbles: true, detail: { actionUrl: fallbackAction, message: msg, data: res.data } })); } catch (_e) { recordUiWarning('nonfatal', _e); }
        }
        document.dispatchEvent(new CustomEvent('dentagram:files-updated', { detail: { patientId: patientId, file: res.data && res.data.file, items: res.data && res.data.items, action: 'upload' } }));
        notifyDataChanged('patient');
      }).catch(function (err) {
        var emsg = formatFriendlyError(err, 'Could not save reference entry.');
        setError(emsg);
        showToast(emsg, 'error');
      }).finally(function () {
        uploading = false;
        if (sbRef && document.contains(sbRef)) { sbRef.disabled = false; sbRef.removeAttribute('aria-busy'); }
      });
      return false;
    }

    var check = validateUploadFile(file);
    if (!check.ok) {
      setError(check.error);
      if (dropzone) try { dropzone.focus(); } catch (_e) { recordUiWarning('nonfatal', _e); }
      return false;
    }

    var uploadUrl = container.getAttribute('data-upload-url') ||
      (form && (form.getAttribute('data-upload-url') || form.getAttribute('action'))) ||
      (patientId ? ('/api/patients/' + encodeURIComponent(patientId) + '/files') : '/patient/addpatientfile');

    var submitBtn = (form && form.querySelector('button[type="submit"]')) || container.querySelector('[data-r2-submit], button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
    }
    uploading = true;
    if (dropzone) dropzone.classList.add('is-disabled');
    setProgress(4, true);
    setStatus('Preparing upload…');

    Promise.all([
      compressImageForStorageIfNeeded(file, check.mime),
      generateImageThumbnail(file, check.mime)
    ]).then(function (pair) {
      var uploadFile = pair[0] || file;
      var thumbBlob = pair[1] || null;
      var fd = new window.FormData();
      fd.append('file', uploadFile, uploadFile.name || file.name);
      if (thumbBlob) {
        var thumbExt = thumbBlob.type === 'image/webp' ? 'webp' : 'jpg';
        fd.append('thumb', thumbBlob, 'thumb.' + thumbExt);
      }
      fd.append('title', title || String(file.name || '').replace(/\.[^.]+$/, ''));
      fd.append('category', category);
      fd.append('tooth', tooth);
      fd.append('notes', notes);
      fd.append('kind', kind);
      if (patientId) fd.append('patientId', patientId);

      var xhr = new window.XMLHttpRequest();
      xhr.open('POST', uploadUrl, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json');

      xhr.upload.onprogress = function (pEv) {
        if (pEv && pEv.lengthComputable && pEv.total > 0) {
          var pct = Math.min(99, Math.max(5, Math.round((pEv.loaded / pEv.total) * 100)));
          setProgress(pct, true);
          setStatus('Uploading… ' + pct + '%');
        } else {
          setStatus('Uploading file…');
        }
      };

      xhr.onload = function () {
        uploading = false;
        if (dropzone) dropzone.classList.remove('is-disabled');
        if (submitBtn && document.contains(submitBtn)) {
          submitBtn.disabled = false;
          submitBtn.removeAttribute('aria-busy');
        }

        var data = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch (_e) { recordUiWarning('nonfatal', _e); }

        if (xhr.status >= 200 && xhr.status < 300 && (!data || data.ok !== false)) {
          setProgress(100, true);
          var okMsg = (data && data.message) || 'File uploaded successfully.';
          setStatus('Upload complete.');
          if (feedbackEl) {
            feedbackEl.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
            feedbackEl.textContent = okMsg;
          } else {
            showToast(okMsg, 'success');
          }
          stagedFile = null;
          if (fileInput) { try { fileInput.value = ''; } catch (_e) { recordUiWarning('nonfatal', _e); } }
          renderSelectedFileInfo(null);
          if (form) {
            ['title', 'tooth', 'notes'].forEach(function (nm) {
              var inp = form.querySelector('[name="' + nm + '"]');
              if (inp) inp.value = '';
            });
          }
          if (data) updateR2QuotaPills(data);
          if (data && Array.isArray(data.items)) {
            updateGalleryContainers(container.closest('.ui-clinical-modal-panel, .card, main') || document, data.items, patientId);
          }
          if (form) {
            try {
              form.dispatchEvent(new CustomEvent('ui:clinical-saved', {
                bubbles: true,
                detail: { actionUrl: uploadUrl, message: okMsg, data: data }
              }));
            } catch (_e) { recordUiWarning('nonfatal', _e); }
          }
          try {
            document.dispatchEvent(new CustomEvent('dentagram:files-updated', {
              detail: { patientId: patientId, file: data && data.file, items: data && data.items, action: 'upload' }
            }));
          } catch (_e) { recordUiWarning('nonfatal', _e); }
          notifyDataChanged('patient');
          setTimeout(function () { if (!uploading) setProgress(0, false); }, 1200);
        } else {
          setProgress(0, false);
          var errMsg = buildUploaderErrorMsg(xhr.status, data);
          setError(errMsg);
          showToast(errMsg, 'error');
        }
      };

      xhr.onerror = xhr.onabort = xhr.ontimeout = function () {
        uploading = false;
        if (dropzone) dropzone.classList.remove('is-disabled');
        if (submitBtn && document.contains(submitBtn)) {
          submitBtn.disabled = false;
          submitBtn.removeAttribute('aria-busy');
        }
        setProgress(0, false);
        var netMsg = (typeof navigator !== 'undefined' && navigator.onLine === false)
          ? 'You are offline — upload could not complete. Your entered metadata was preserved.'
          : 'Network error during upload. Your entered metadata was preserved.';
        setError(netMsg);
        showToast(netMsg, 'error');
      };

      xhr.send(fd);
    });

    return false;
  }

  if (form) {
    form.addEventListener('submit', handleUploadSubmit, true);
  } else {
    var standaloneSubmit = container.querySelector('[data-r2-submit], button[type="submit"]');
    if (standaloneSubmit) {
      standaloneSubmit.addEventListener('click', handleUploadSubmit);
    }
  }
}

export function initAllUploaders(root) {
  var scope = root && root.querySelectorAll ? root : document;
  if (scope.matches && scope.matches('[data-r2-uploader]')) {
    initUploaderContainer(scope);
  }
  scope.querySelectorAll('[data-r2-uploader]').forEach(initUploaderContainer);
}

/* Dental Darkroom X-Ray / OPG / PDF Lightbox Viewer */
var xrayViewerState = {
  items: [],
  index: 0,
  zoom: 1,
  fitZoom: 1,
  naturalWidth: 0,
  naturalHeight: 0,
  panX: 0,
  panY: 0,
  rotation: 0,
  flipH: false,
  invert: false,
  brightness: 100,
  contrast: 100,
  dragging: false,
  dragStartX: 0,
  dragStartY: 0,
  panStartX: 0,
  panStartY: 0,
  activePointerId: null
};
var xrayCompareState = {
  active: false,
  mode: 'side-by-side',
  beforeId: '',
  afterId: '',
  sliderPct: 50,
  zoom: 1,
  panX: 0,
  panY: 0,
  dragMode: '',
  dragStartX: 0,
  dragStartY: 0,
  panStartX: 0,
  panStartY: 0,
  activePointerId: null,
  imageCache: new Map(),
  resizeObserver: null
};
var MAX_XRAY_ANNOTATIONS = 100;
var xrayAnnotState = {
  active: false,
  tool: 'arrow',
  color: 'red',
  lineWidth: 3,
  fileId: '',
  items: [],
  undoStack: [],
  dirty: false,
  saving: false,
  drawing: false,
  currentPoints: [],
  activePointerId: null,
  cache: new Map()
};
export var xrayLightboxEl = null;

function resolveAnnotColor(colorName, tokens) {
  if (colorName === 'amber') return tokens.amber;
  if (colorName === 'teal') return tokens.accentBright;
  if (colorName === 'sky') return tokens.sky;
  if (colorName === 'white') return tokens.ink;
  return tokens.red;
}

function getAnnotCanvas() {
  if (!xrayLightboxEl) return null;
  return xrayLightboxEl.querySelector('[data-lb-annot-canvas]');
}

function stagePointToNormalized(sx, sy, stageW, stageH) {
  var natW = xrayViewerState.naturalWidth || 0;
  var natH = xrayViewerState.naturalHeight || 0;
  if (!natW || !natH) return null;
  var zoom = Math.max(0.05, xrayViewerState.zoom || 1);
  var fx = (sx - (stageW / 2 + xrayViewerState.panX)) / zoom;
  var fy = (sy - (stageH / 2 + xrayViewerState.panY)) / zoom;
  var rx = xrayViewerState.flipH ? -fx : fx;
  var ry = fy;
  var rad = (xrayViewerState.rotation * Math.PI) / 180;
  var cos = Math.cos(rad);
  var sin = Math.sin(rad);
  var ix = rx * cos + ry * sin;
  var iy = -rx * sin + ry * cos;
  var nx = Math.max(0, Math.min(1, ix / natW + 0.5));
  var ny = Math.max(0, Math.min(1, iy / natH + 0.5));
  return {
    x: Math.round(nx * 10000) / 10000,
    y: Math.round(ny * 10000) / 10000
  };
}

function normalizedToStagePoint(nx, ny, stageW, stageH) {
  var natW = xrayViewerState.naturalWidth || 0;
  var natH = xrayViewerState.naturalHeight || 0;
  var ix = (nx - 0.5) * natW;
  var iy = (ny - 0.5) * natH;
  var rad = (xrayViewerState.rotation * Math.PI) / 180;
  var cos = Math.cos(rad);
  var sin = Math.sin(rad);
  var rx = ix * cos - iy * sin;
  var ry = ix * sin + iy * cos;
  var fx = xrayViewerState.flipH ? -rx : rx;
  return {
    x: stageW / 2 + xrayViewerState.panX + fx * xrayViewerState.zoom,
    y: stageH / 2 + xrayViewerState.panY + ry * xrayViewerState.zoom
  };
}

function drawSingleAnnotation(ctx, ann, stageW, stageH, tokens) {
  var pts = ann && ann.points;
  if (!Array.isArray(pts) || pts.length < 4) return;
  var lw = Math.max(1, Math.min(10, Number(ann.lineWidth) || 3));
  ctx.save();
  ctx.strokeStyle = resolveAnnotColor(ann.color, tokens);
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (ann.type === 'freehand') {
    var p0 = normalizedToStagePoint(pts[0], pts[1], stageW, stageH);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    for (var i = 2; i < pts.length; i += 2) {
      var pi = normalizedToStagePoint(pts[i], pts[i + 1], stageW, stageH);
      ctx.lineTo(pi.x, pi.y);
    }
    ctx.stroke();
  } else if (ann.type === 'line') {
    var l1 = normalizedToStagePoint(pts[0], pts[1], stageW, stageH);
    var l2 = normalizedToStagePoint(pts[2], pts[3], stageW, stageH);
    ctx.beginPath();
    ctx.moveTo(l1.x, l1.y);
    ctx.lineTo(l2.x, l2.y);
    ctx.stroke();
  } else if (ann.type === 'arrow') {
    var a1 = normalizedToStagePoint(pts[0], pts[1], stageW, stageH);
    var a2 = normalizedToStagePoint(pts[2], pts[3], stageW, stageH);
    ctx.beginPath();
    ctx.moveTo(a1.x, a1.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.stroke();
    var ang = Math.atan2(a2.y - a1.y, a2.x - a1.x);
    var head = 11 + lw * 2;
    ctx.beginPath();
    ctx.moveTo(a2.x, a2.y);
    ctx.lineTo(a2.x - head * Math.cos(ang - Math.PI / 6), a2.y - head * Math.sin(ang - Math.PI / 6));
    ctx.moveTo(a2.x, a2.y);
    ctx.lineTo(a2.x - head * Math.cos(ang + Math.PI / 6), a2.y - head * Math.sin(ang + Math.PI / 6));
    ctx.stroke();
  } else if (ann.type === 'circle') {
    var cx = (pts[0] + pts[2]) / 2;
    var cy = (pts[1] + pts[3]) / 2;
    var rx = Math.abs(pts[2] - pts[0]) / 2;
    var ry = Math.abs(pts[3] - pts[1]) / 2;
    var steps = 48;
    ctx.beginPath();
    for (var s = 0; s <= steps; s++) {
      var theta = (s / steps) * Math.PI * 2;
      var ep = normalizedToStagePoint(cx + rx * Math.cos(theta), cy + ry * Math.sin(theta), stageW, stageH);
      if (s === 0) ctx.moveTo(ep.x, ep.y);
      else ctx.lineTo(ep.x, ep.y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function renderAnnotCanvas() {
  if (!xrayLightboxEl) return;
  var canvas = getAnnotCanvas();
  var stage = xrayLightboxEl.querySelector('[data-lb-stage]');
  if (!canvas || !stage) return;
  var hasShapes = xrayAnnotState.items.length > 0 || xrayAnnotState.currentPoints.length >= 4;
  var showCanvas = !xrayCompareState.active && xrayViewerState.naturalWidth > 0 && (xrayAnnotState.active || hasShapes);
  canvas.classList.toggle('ui-d-none', !showCanvas);
  canvas.classList.toggle('is-drawing', xrayAnnotState.active);
  if (!showCanvas) return;

  var stageW = Math.max(1, Math.round(stage.clientWidth || 0));
  var stageH = Math.max(1, Math.round(stage.clientHeight || 0));
  if (stageW <= 1 || stageH <= 1) return;
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var bufW = Math.round(stageW * dpr);
  var bufH = Math.round(stageH * dpr);
  if (canvas.width !== bufW || canvas.height !== bufH) {
    canvas.width = bufW;
    canvas.height = bufH;
  }
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, stageW, stageH);
  var tokens = readDarkroomTokens(xrayLightboxEl);
  for (var i = 0; i < xrayAnnotState.items.length; i++) {
    drawSingleAnnotation(ctx, xrayAnnotState.items[i], stageW, stageH, tokens);
  }
  if (xrayAnnotState.currentPoints.length >= 4) {
    drawSingleAnnotation(ctx, {
      id: 'temp',
      type: xrayAnnotState.tool,
      color: xrayAnnotState.color,
      lineWidth: xrayAnnotState.lineWidth,
      points: xrayAnnotState.currentPoints
    }, stageW, stageH, tokens);
  }
}

function syncAnnotUi() {
  if (!xrayLightboxEl) return;
  var cur = xrayViewerState.items[xrayViewerState.index];
  var canAnnot = Boolean(cur && !isPdfItem(cur) && cur.contentUrl && cur.id && !xrayCompareState.active);
  var btn = xrayLightboxEl.querySelector('[data-lb-action="annotate"]');
  var bar = xrayLightboxEl.querySelector('[data-lb-annot-controls]');
  var stage = xrayLightboxEl.querySelector('[data-lb-stage]');
  if (btn) {
    btn.classList.toggle('ui-d-none', !canAnnot);
    btn.classList.toggle('is-active', canAnnot && xrayAnnotState.active);
    btn.setAttribute('aria-pressed', (canAnnot && xrayAnnotState.active) ? 'true' : 'false');
    btn.textContent = (canAnnot && xrayAnnotState.active) ? 'Done Annotating' : 'Annotate';
  }
  if (!canAnnot && xrayAnnotState.active) xrayAnnotState.active = false;
  if (bar) bar.classList.toggle('ui-d-none', !xrayAnnotState.active || !canAnnot);
  if (stage) stage.classList.toggle('is-annotating', xrayAnnotState.active && canAnnot);

  xrayLightboxEl.querySelectorAll('[data-annot-tool]').forEach(function (tBtn) {
    var on = tBtn.getAttribute('data-annot-tool') === xrayAnnotState.tool;
    tBtn.classList.toggle('is-active', on);
    tBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  xrayLightboxEl.querySelectorAll('[data-annot-color]').forEach(function (cBtn) {
    var on = cBtn.getAttribute('data-annot-color') === xrayAnnotState.color;
    cBtn.classList.toggle('is-active', on);
    cBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  var countEl = xrayLightboxEl.querySelector('[data-annot-count]');
  if (countEl) countEl.textContent = xrayAnnotState.items.length + ' / ' + MAX_XRAY_ANNOTATIONS;
  var dirtyEl = xrayLightboxEl.querySelector('[data-annot-dirty]');
  if (dirtyEl) dirtyEl.classList.toggle('ui-d-none', !xrayAnnotState.dirty);
  var undoBtn = xrayLightboxEl.querySelector('[data-annot-action="undo"]');
  if (undoBtn) undoBtn.disabled = xrayAnnotState.undoStack.length === 0 || xrayAnnotState.saving;
  var clearBtn = xrayLightboxEl.querySelector('[data-annot-action="clear"]');
  if (clearBtn) clearBtn.disabled = xrayAnnotState.items.length === 0 || xrayAnnotState.saving;
  var saveBtn = xrayLightboxEl.querySelector('[data-annot-action="save"]');
  if (saveBtn) saveBtn.disabled = !xrayAnnotState.dirty || xrayAnnotState.saving || !xrayAnnotState.fileId;
}

function loadAnnotationsForItem(item) {
  var fid = (item && item.id && !isPdfItem(item) && item.contentUrl) ? String(item.id) : '';
  xrayAnnotState.fileId = fid;
  xrayAnnotState.undoStack = [];
  xrayAnnotState.currentPoints = [];
  xrayAnnotState.drawing = false;
  xrayAnnotState.dirty = false;
  if (!fid) {
    xrayAnnotState.items = [];
    syncAnnotUi();
    renderAnnotCanvas();
    return;
  }
  if (xrayAnnotState.cache.has(fid)) {
    xrayAnnotState.items = xrayAnnotState.cache.get(fid).slice();
    syncAnnotUi();
    renderAnnotCanvas();
    return;
  }
  xrayAnnotState.items = [];
  syncAnnotUi();
  renderAnnotCanvas();
  window.fetch('/patient/getannotations?fileId=' + encodeURIComponent(fid), {
    credentials: 'same-origin',
    cache: 'no-store'
  }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || d.ok === false || !Array.isArray(d.annotations)) return;
    xrayAnnotState.cache.set(fid, d.annotations.slice());
    if (xrayAnnotState.fileId === fid && !xrayAnnotState.dirty) {
      xrayAnnotState.items = d.annotations.slice();
      syncAnnotUi();
      renderAnnotCanvas();
    }
  }).catch(function (err) {
    recordUiWarning('nonfatal', err);
  });
}

function undoLastAnnotation() {
  if (!xrayAnnotState.undoStack.length) return;
  xrayAnnotState.items = xrayAnnotState.undoStack.pop();
  xrayAnnotState.dirty = true;
  syncAnnotUi();
  renderAnnotCanvas();
  announceViewerState('Undid last annotation.');
}

function saveCurrentAnnotations() {
  var fid = xrayAnnotState.fileId;
  if (!fid || xrayAnnotState.saving) return;
  xrayAnnotState.saving = true;
  syncAnnotUi();
  window.fetch('/patient/saveannotations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ fileId: fid, annotations: xrayAnnotState.items })
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
  }).then(function (wrap) {
    if (!wrap.ok || !wrap.data || wrap.data.ok === false) {
      throw new Error((wrap.data && wrap.data.error) || 'Could not save annotations.');
    }
    var saved = Array.isArray(wrap.data.annotations) ? wrap.data.annotations : xrayAnnotState.items.slice();
    xrayAnnotState.cache.set(fid, saved.slice());
    if (xrayAnnotState.fileId === fid) {
      xrayAnnotState.items = saved.slice();
      xrayAnnotState.dirty = false;
    }
    showToast('Annotations saved.', 'success');
    announceViewerState('Annotations saved.');
  }).catch(function (err) {
    showToast(formatFriendlyError(err, 'Could not save annotations.'), 'error');
  }).finally(function () {
    xrayAnnotState.saving = false;
    syncAnnotUi();
    renderAnnotCanvas();
  });
}

function readDarkroomTokens(el) {
  var cs = window.getComputedStyle(el || document.documentElement);
  var pick = function (name, fallback) {
    return String(cs.getPropertyValue(name) || '').trim() || fallback;
  };
  return {
    bg: pick('--ui-dark-bg', 'black'),
    surface: pick('--ui-dark-surface', 'black'),
    surface2: pick('--ui-dark-surface-2', 'black'),
    elevated: pick('--ui-dark-elevated', 'black'),
    border: pick('--ui-dark-btn-hover', 'gray'),
    accent: pick('--ui-dark-accent-border', 'white'),
    accentBright: pick('--ui-dark-accent', 'white'),
    ink: pick('--ui-dark-ink', 'white'),
    muted: pick('--ui-dark-ink-subtle', 'lightgray'),
    teal: pick('--ui-teal', 'teal'),
    red: pick('--ui-dark-danger-border', 'red'),
    amber: pick('--ui-saffron', 'orange'),
    sky: pick('--ui-dental-abrasion', 'deepskyblue'),
    font: pick('--ui-font-sans', 'sans-serif')
  };
}

function getCompareImageItems() {
  return xrayViewerState.items.filter(function (it) {
    return it && !isPdfItem(it) && Boolean(it.contentUrl);
  });
}

function getCompareItemKey(item, idx) {
  if (!item) return String(idx || 0);
  return String(item.id || item.contentUrl || idx || 0);
}

function findCompareItem(key) {
  var imgs = getCompareImageItems();
  for (var i = 0; i < imgs.length; i++) {
    if (getCompareItemKey(imgs[i], i) === String(key)) return imgs[i];
  }
  return null;
}

function loadCompareImage(item, onReady) {
  if (!item || !item.contentUrl) return null;
  var url = item.contentUrl;
  var cached = xrayCompareState.imageCache.get(url);
  if (cached) {
    if (cached.status === 'ready') return cached;
    if (cached.status === 'loading' && onReady) cached.listeners.push(onReady);
    return cached;
  }
  var entry = { status: 'loading', img: new window.Image(), listeners: onReady ? [onReady] : [] };
  xrayCompareState.imageCache.set(url, entry);
  entry.img.onload = function () {
    entry.status = 'ready';
    var ls = entry.listeners.slice();
    entry.listeners = [];
    ls.forEach(function (fn) { fn(); });
  };
  entry.img.onerror = function () {
    entry.status = 'error';
    var ls = entry.listeners.slice();
    entry.listeners = [];
    ls.forEach(function (fn) { fn(); });
  };
  entry.img.src = url;
  return entry;
}

function drawCanvasBadge(ctx, text, x, y, maxW, tokens, alignRight) {
  ctx.save();
  ctx.font = '600 12px ' + tokens.font;
  var display = String(text || '');
  while (display.length > 6 && ctx.measureText(display).width > Math.max(40, maxW - 18)) {
    display = display.slice(0, -4) + '...';
  }
  var tw = ctx.measureText(display).width;
  var bw = Math.min(maxW, Math.ceil(tw + 16));
  var bh = 24;
  var bx = alignRight ? (x - bw) : x;
  ctx.fillStyle = tokens.surface;
  ctx.globalAlpha = 0.86;
  ctx.beginPath();
  ctx.rect(bx, y, bw, bh);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = tokens.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, y + 0.5, bw - 1, bh - 1);
  ctx.fillStyle = tokens.ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(display, bx + 8, y + bh / 2);
  ctx.restore();
}

function drawFittedImageInRect(ctx, img, rectX, rectY, rectW, rectH, zoom, panX, panY) {
  var natW = img.naturalWidth || 0;
  var natH = img.naturalHeight || 0;
  if (!natW || !natH || rectW <= 0 || rectH <= 0) return;
  var baseScale = Math.min((rectW * 0.94) / natW, (rectH * 0.94) / natH);
  var scale = baseScale * zoom;
  var drawW = natW * scale;
  var drawH = natH * scale;
  var dx = rectX + (rectW - drawW) / 2 + panX;
  var dy = rectY + (rectH - drawH) / 2 + panY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function clampComparePan(cssW, cssH) {
  var paneW = xrayCompareState.mode === 'side-by-side' ? cssW / 2 : cssW;
  var maxX = Math.max(80, paneW * xrayCompareState.zoom * 0.75);
  var maxY = Math.max(80, cssH * xrayCompareState.zoom * 0.75);
  xrayCompareState.panX = Math.max(-maxX, Math.min(maxX, xrayCompareState.panX));
  xrayCompareState.panY = Math.max(-maxY, Math.min(maxY, xrayCompareState.panY));
}

function renderCompareCanvas() {
  if (!xrayLightboxEl || !xrayCompareState.active) return;
  var wrap = xrayLightboxEl.querySelector('[data-lb-compare-wrap]');
  var canvas = xrayLightboxEl.querySelector('[data-lb-compare-canvas]');
  if (!wrap || !canvas) return;
  var rect = wrap.getBoundingClientRect();
  var cssW = Math.max(1, Math.round(rect.width || wrap.clientWidth || 0));
  var cssH = Math.max(1, Math.round(rect.height || wrap.clientHeight || 0));
  if (cssW <= 1 || cssH <= 1) return;

  var dpr = Math.min(3, window.devicePixelRatio || 1);
  var bufW = Math.round(cssW * dpr);
  var bufH = Math.round(cssH * dpr);
  if (canvas.width !== bufW || canvas.height !== bufH) {
    canvas.width = bufW;
    canvas.height = bufH;
  }
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var tokens = readDarkroomTokens(xrayLightboxEl);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = tokens.bg;
  ctx.fillRect(0, 0, cssW, cssH);

  clampComparePan(cssW, cssH);
  var beforeItem = findCompareItem(xrayCompareState.beforeId);
  var afterItem = findCompareItem(xrayCompareState.afterId);
  var redraw = function () {
    if (xrayCompareState.active) renderCompareCanvas();
  };
  var beforeEntry = beforeItem ? loadCompareImage(beforeItem, redraw) : null;
  var afterEntry = afterItem ? loadCompareImage(afterItem, redraw) : null;
  var beforeImg = beforeEntry && beforeEntry.status === 'ready' ? beforeEntry.img : null;
  var afterImg = afterEntry && afterEntry.status === 'ready' ? afterEntry.img : null;

  var formatLabel = function (prefix, item) {
    if (!item) return prefix;
    var parts = [prefix + ': ' + (item.title || item.fileName || 'Radiograph')];
    if (item.date) parts.push('(' + formatDisplayDateShort(item.date) + ')');
    return parts.join(' ');
  };

  var drawStateMessage = function (rx, ry, rw, rh, entry) {
    var msg = !entry ? 'Select an image' : (entry.status === 'error' ? 'Unable to load image' : 'Loading radiograph...');
    ctx.save();
    ctx.font = '500 13px ' + tokens.font;
    ctx.fillStyle = tokens.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, rx + rw / 2, ry + rh / 2);
    ctx.restore();
  };

  if (xrayCompareState.mode === 'side-by-side') {
    var gap = 2;
    var leftW = Math.floor((cssW - gap) / 2);
    var rightX = leftW + gap;
    var rightW = cssW - rightX;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, leftW, cssH);
    ctx.clip();
    if (beforeImg) drawFittedImageInRect(ctx, beforeImg, 0, 0, leftW, cssH, xrayCompareState.zoom, xrayCompareState.panX, xrayCompareState.panY);
    else drawStateMessage(0, 0, leftW, cssH, beforeEntry);
    drawCanvasBadge(ctx, formatLabel('Before', beforeItem), 10, 10, Math.max(80, leftW - 20), tokens, false);
    ctx.restore();

    ctx.fillStyle = tokens.border;
    ctx.fillRect(leftW, 0, gap, cssH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(rightX, 0, rightW, cssH);
    ctx.clip();
    if (afterImg) drawFittedImageInRect(ctx, afterImg, rightX, 0, rightW, cssH, xrayCompareState.zoom, xrayCompareState.panX, xrayCompareState.panY);
    else drawStateMessage(rightX, 0, rightW, cssH, afterEntry);
    drawCanvasBadge(ctx, formatLabel('After', afterItem), rightX + 10, 10, Math.max(80, rightW - 20), tokens, false);
    ctx.restore();
  } else {
    var splitX = Math.round(cssW * (Math.max(0, Math.min(100, xrayCompareState.sliderPct)) / 100));

    if (afterImg) drawFittedImageInRect(ctx, afterImg, 0, 0, cssW, cssH, xrayCompareState.zoom, xrayCompareState.panX, xrayCompareState.panY);
    else drawStateMessage(0, 0, cssW, cssH, afterEntry);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, cssH);
    ctx.clip();
    ctx.fillStyle = tokens.bg;
    ctx.fillRect(0, 0, splitX, cssH);
    if (beforeImg) drawFittedImageInRect(ctx, beforeImg, 0, 0, cssW, cssH, xrayCompareState.zoom, xrayCompareState.panX, xrayCompareState.panY);
    else drawStateMessage(0, 0, cssW, cssH, beforeEntry);
    ctx.restore();

    drawCanvasBadge(ctx, formatLabel('Before', beforeItem), 10, 10, Math.max(80, Math.floor(cssW * 0.44)), tokens, false);
    drawCanvasBadge(ctx, formatLabel('After', afterItem), cssW - 10, 10, Math.max(80, Math.floor(cssW * 0.44)), tokens, true);

    ctx.fillStyle = tokens.accentBright;
    ctx.fillRect(splitX - 1, 0, 2, cssH);

    var cy = Math.round(cssH / 2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(splitX, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = tokens.surface2;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = tokens.accentBright;
    ctx.stroke();

    ctx.strokeStyle = tokens.ink;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(splitX - 4, cy - 5);
    ctx.lineTo(splitX - 8, cy);
    ctx.lineTo(splitX - 4, cy + 5);
    ctx.moveTo(splitX + 4, cy - 5);
    ctx.lineTo(splitX + 8, cy);
    ctx.lineTo(splitX + 4, cy + 5);
    ctx.stroke();
    ctx.restore();
  }

  var zoomOut = xrayLightboxEl.querySelector('[data-cmp-zoom-val]');
  if (zoomOut) zoomOut.textContent = Math.round(xrayCompareState.zoom * 100) + '%';
  var sliderEl = xrayLightboxEl.querySelector('[data-cmp-slider]');
  if (sliderEl && Number(sliderEl.value) !== Math.round(xrayCompareState.sliderPct)) {
    sliderEl.value = String(Math.round(xrayCompareState.sliderPct));
  }
}

function populateCompareSelectors() {
  if (!xrayLightboxEl) return;
  var imgs = getCompareImageItems();
  var bSel = xrayLightboxEl.querySelector('[data-cmp-before]');
  var aSel = xrayLightboxEl.querySelector('[data-cmp-after]');
  if (!bSel || !aSel) return;
  if (imgs.length < 2) return;

  var keys = imgs.map(function (it, i) { return getCompareItemKey(it, i); });
  if (keys.indexOf(xrayCompareState.beforeId) === -1 || keys.indexOf(xrayCompareState.afterId) === -1 || xrayCompareState.beforeId === xrayCompareState.afterId) {
    var curItem = xrayViewerState.items[xrayViewerState.index];
    var curKey = curItem ? getCompareItemKey(curItem, xrayViewerState.index) : '';
    var curImgIdx = keys.indexOf(curKey);
    var afterIdx = curImgIdx >= 0 ? curImgIdx : imgs.length - 1;
    var beforeIdx = afterIdx > 0 ? 0 : 1;
    xrayCompareState.beforeId = keys[beforeIdx];
    xrayCompareState.afterId = keys[afterIdx];
  }

  var buildOpts = function (selectedKey) {
    return imgs.map(function (it, i) {
      var k = getCompareItemKey(it, i);
      var lbl = (it.title || it.fileName || ('Image ' + (i + 1)));
      if (it.tooth) lbl += ' (#' + it.tooth + ')';
      if (it.date) lbl += ' · ' + formatDisplayDateShort(it.date);
      return '<option value="' + escHtml(k) + '"' + (k === selectedKey ? ' selected' : '') + '>' + escHtml(lbl) + '</option>';
    }).join('');
  };
  uiSwapHtml(bSel, buildOpts(xrayCompareState.beforeId));
  uiSwapHtml(aSel, buildOpts(xrayCompareState.afterId));
}

function syncCompareUiVisibility() {
  if (!xrayLightboxEl) return;
  var dialog = xrayLightboxEl.querySelector('.ui-xray-lightbox-dialog');
  var cmpBtn = xrayLightboxEl.querySelector('[data-lb-action="compare"]');
  var cmpControls = xrayLightboxEl.querySelector('[data-lb-compare-controls]');
  var cmpWrap = xrayLightboxEl.querySelector('[data-lb-compare-wrap]');
  var stage = xrayLightboxEl.querySelector('[data-lb-stage]');
  var imgControls = xrayLightboxEl.querySelector('[data-lb-image-controls]');
  var notesEl = xrayLightboxEl.querySelector('[data-lb-notes]');
  var pdfBar = xrayLightboxEl.querySelector('[data-lb-pdf-bar]');
  var sliderWrap = xrayLightboxEl.querySelector('[data-cmp-slider-wrap]');
  var sbsBtn = xrayLightboxEl.querySelector('[data-cmp-mode="side-by-side"]');
  var sldBtn = xrayLightboxEl.querySelector('[data-cmp-mode="slider"]');

  var canCompare = getCompareImageItems().length >= 2;
  if (cmpBtn) {
    cmpBtn.classList.toggle('ui-d-none', !canCompare);
    cmpBtn.classList.toggle('is-active', xrayCompareState.active && canCompare);
    cmpBtn.setAttribute('aria-pressed', (xrayCompareState.active && canCompare) ? 'true' : 'false');
    cmpBtn.textContent = (xrayCompareState.active && canCompare) ? 'Exit Compare' : 'Compare';
  }
  if (!canCompare && xrayCompareState.active) {
    xrayCompareState.active = false;
  }
  var on = xrayCompareState.active;
  if (dialog) dialog.classList.toggle('is-compare-mode', on);
  if (cmpControls) cmpControls.classList.toggle('ui-d-none', !on);
  if (cmpWrap) cmpWrap.classList.toggle('ui-d-none', !on);
  if (stage) stage.classList.toggle('ui-d-none', on);
  if (on) {
    if (imgControls) imgControls.classList.add('ui-d-none');
    if (pdfBar) pdfBar.classList.add('ui-d-none');
    if (notesEl) notesEl.classList.add('ui-d-none');
  } else if (imgControls) {
    var curSingle = xrayViewerState.items[xrayViewerState.index];
    var showSingleCtrls = Boolean(curSingle && !isPdfItem(curSingle) && curSingle.contentUrl);
    imgControls.classList.toggle('ui-d-none', !showSingleCtrls);
  }
  if (sliderWrap) sliderWrap.classList.toggle('ui-d-none', xrayCompareState.mode !== 'slider');
  if (sbsBtn) {
    sbsBtn.classList.toggle('is-active', xrayCompareState.mode === 'side-by-side');
    sbsBtn.setAttribute('aria-pressed', xrayCompareState.mode === 'side-by-side' ? 'true' : 'false');
  }
  if (sldBtn) {
    sldBtn.classList.toggle('is-active', xrayCompareState.mode === 'slider');
    sldBtn.setAttribute('aria-pressed', xrayCompareState.mode === 'slider' ? 'true' : 'false');
  }
}

function setCompareActive(nextActive) {
  if (nextActive && getCompareImageItems().length < 2) return;
  if (nextActive) xrayAnnotState.active = false;
  xrayCompareState.active = Boolean(nextActive);
  if (xrayCompareState.active) {
    xrayCompareState.zoom = 1;
    xrayCompareState.panX = 0;
    xrayCompareState.panY = 0;
    xrayCompareState.sliderPct = 50;
    populateCompareSelectors();
  }
  syncCompareUiVisibility();
  syncAnnotUi();
  renderAnnotCanvas();
  if (xrayCompareState.active) {
    renderCompareCanvas();
    announceViewerState('Before and after compare mode opened.');
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(renderCompareCanvas);
    }
  } else {
    renderViewerCurrentItem();
    announceViewerState('Exited compare mode.');
  }
}

function setCompareZoom(nextZoom) {
  xrayCompareState.zoom = Math.max(0.5, Math.min(5.0, Math.round(Number(nextZoom || 1) * 100) / 100));
  if (xrayCompareState.zoom <= 1) {
    xrayCompareState.panX = 0;
    xrayCompareState.panY = 0;
  }
  renderCompareCanvas();
  announceViewerState('Compare zoom ' + Math.round(xrayCompareState.zoom * 100) + '%.');
}

function isPdfItem(item) {
  if (!item) return false;
  var mime = String(item.mimeType || '').toLowerCase();
  var fn = String(item.fileName || item.contentUrl || '').toLowerCase();
  return mime === 'application/pdf' || /\.pdf(\?|$)/i.test(fn);
}

function ensureXrayLightbox() {
  if (xrayLightboxEl && document.contains(xrayLightboxEl)) return xrayLightboxEl;
  var existing = document.getElementById('uiXrayLightbox');
  if (existing) {
    xrayLightboxEl = existing;
    return xrayLightboxEl;
  }

  var lb = document.createElement('div');
  lb.id = 'uiXrayLightbox';
  lb.className = 'ui-modal-backdrop ui-xray-lightbox';
  lb.setAttribute('data-ui-modal', 'closed');
  lb.setAttribute('aria-hidden', 'true');
  uiSwapHtml(lb, 
    '<div class="ui-xray-lightbox-dialog" role="dialog" aria-modal="true" aria-labelledby="uiXrayLightboxTitle">' +
      '<header class="ui-xray-toolbar">' +
        '<div class="ui-xray-toolbar-info">' +
          '<h2 id="uiXrayLightboxTitle" class="ui-xray-lb-title">Radiograph Viewer</h2>' +
          '<div class="ui-xray-lb-badges">' +
            '<span class="ui-xray-lb-cat" data-lb-cat></span>' +
            '<span class="ui-xray-lb-tooth tabular-nums" data-lb-tooth></span>' +
            '<span class="ui-xray-lb-meta tabular-nums" data-lb-meta></span>' +
            '<span class="ui-xray-lb-counter tabular-nums" data-lb-counter></span>' +
          '</div>' +
        '</div>' +
        '<div class="ui-xray-toolbar-nav">' +
          '<button type="button" class="ui-xray-btn ui-d-none" data-lb-action="annotate" aria-pressed="false" title="Draw non-destructive vector annotations on radiograph" aria-label="Annotate radiograph">Annotate</button>' +
          '<button type="button" class="ui-xray-btn ui-d-none" data-lb-action="compare" aria-pressed="false" title="Compare two radiographs side-by-side or with split slider" aria-label="Compare two radiographs">Compare</button>' +
          '<button type="button" class="ui-xray-btn" data-lb-action="prev" title="Previous radiograph (Left arrow)" aria-label="Previous radiograph (Left arrow)">&lsaquo; Prev</button>' +
          '<button type="button" class="ui-xray-btn" data-lb-action="next" title="Next radiograph (Right arrow)" aria-label="Next radiograph (Right arrow)">Next &rsaquo;</button>' +
          '<a class="ui-xray-btn" data-lb-open-tab href="#" target="_blank" rel="noopener noreferrer">Open in New Tab</a>' +
          '<a class="ui-xray-btn" data-lb-download href="#" download>Download</a>' +
          '<button type="button" class="ui-xray-btn ui-xray-btn-close" data-ui-modal-close title="Close radiograph viewer (Esc)" aria-label="Close radiograph viewer">&times; Close</button>' +
        '</div>' +
        '<div class="ui-xray-controls" data-lb-image-controls>' +
          '<div class="ui-xray-ctrl-group">' +
            '<button type="button" class="ui-xray-btn" data-lb-action="zoom-out" title="Zoom out (-)" aria-label="Zoom out (-)">-</button>' +
            '<span class="ui-xray-zoom-readout tabular-nums" data-lb-zoom-val>100%</span>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="zoom-fit" title="Fit image to screen" aria-label="Fit image to screen">Fit</button>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="zoom-native" title="1:1 native pixel resolution (1)" aria-label="1:1 native pixel resolution (1)">1:1</button>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="zoom-in" title="Zoom in (+)" aria-label="Zoom in (+)">+</button>' +
          '</div>' +
          '<div class="ui-xray-ctrl-group">' +
            '<button type="button" class="ui-xray-btn" data-lb-action="rotate" title="Rotate 90 degrees clockwise (R)" aria-label="Rotate 90 degrees clockwise (R)">Rotate 90&deg;</button>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="flip-h" aria-pressed="false" title="Flip horizontally (H)" aria-label="Flip radiograph horizontally (H)">Flip</button>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="invert" aria-pressed="false" title="Invert radiograph grayscale (I)" aria-label="Invert radiograph grayscale (I)">Invert</button>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="reset" title="Reset view (0)" aria-label="Reset view (0)">Reset</button>' +
            '<button type="button" class="ui-xray-btn ui-xray-mobile-adjust-btn" data-lb-action="toggle-adjustments" aria-expanded="false" aria-controls="uiXraySliders" title="Toggle brightness and contrast sliders" aria-label="Toggle brightness and contrast adjustments">Adjust</button>' +
          '</div>' +
          '<div id="uiXraySliders" class="ui-xray-ctrl-group ui-xray-sliders">' +
            '<label class="ui-xray-slider-label" for="uiXrayBrightness"><span>Brightness</span><input id="uiXrayBrightness" type="range" min="50" max="200" step="5" value="100" data-lb-brightness><span class="tabular-nums" data-lb-brightness-val>100%</span></label>' +
            '<label class="ui-xray-slider-label" for="uiXrayContrast"><span>Contrast</span><input id="uiXrayContrast" type="range" min="50" max="250" step="5" value="100" data-lb-contrast><span class="tabular-nums" data-lb-contrast-val>100%</span></label>' +
          '</div>' +
        '</div>' +
        '<div class="ui-xray-controls ui-xray-annot-controls ui-d-none" data-lb-annot-controls>' +
          '<div class="ui-xray-ctrl-group">' +
            '<button type="button" class="ui-xray-btn is-active" data-annot-tool="arrow" aria-pressed="true"><i class="fas fa-long-arrow-alt-right" aria-hidden="true"></i> Arrow</button>' +
            '<button type="button" class="ui-xray-btn" data-annot-tool="circle" aria-pressed="false"><i class="far fa-circle" aria-hidden="true"></i> Circle</button>' +
            '<button type="button" class="ui-xray-btn" data-annot-tool="line" aria-pressed="false"><i class="fas fa-minus" aria-hidden="true"></i> Line</button>' +
            '<button type="button" class="ui-xray-btn" data-annot-tool="freehand" aria-pressed="false"><i class="fas fa-pencil-alt" aria-hidden="true"></i> Freehand</button>' +
          '</div>' +
          '<div class="ui-xray-ctrl-group" role="group" aria-label="Annotation color">' +
            '<button type="button" class="ui-annot-swatch ui-annot-swatch--red is-active" data-annot-color="red" aria-pressed="true" aria-label="Red marker"></button>' +
            '<button type="button" class="ui-annot-swatch ui-annot-swatch--amber" data-annot-color="amber" aria-pressed="false" aria-label="Amber marker"></button>' +
            '<button type="button" class="ui-annot-swatch ui-annot-swatch--teal" data-annot-color="teal" aria-pressed="false" aria-label="Teal marker"></button>' +
            '<button type="button" class="ui-annot-swatch ui-annot-swatch--sky" data-annot-color="sky" aria-pressed="false" aria-label="Blue marker"></button>' +
            '<button type="button" class="ui-annot-swatch ui-annot-swatch--white" data-annot-color="white" aria-pressed="false" aria-label="White marker"></button>' +
          '</div>' +
          '<div class="ui-xray-ctrl-group">' +
            '<span class="ui-xray-annot-meta tabular-nums" data-annot-count>0 / 100</span>' +
            '<span class="ui-xray-annot-dirty ui-d-none" data-annot-dirty>Unsaved</span>' +
            '<button type="button" class="ui-xray-btn" data-annot-action="undo" disabled><i class="fas fa-undo" aria-hidden="true"></i> Undo</button>' +
            '<button type="button" class="ui-xray-btn" data-annot-action="clear" disabled><i class="fas fa-eraser" aria-hidden="true"></i> Clear</button>' +
            '<button type="button" class="ui-xray-btn ui-xray-btn-accent" data-annot-action="save" disabled><i class="fas fa-save" aria-hidden="true"></i> Save</button>' +
          '</div>' +
        '</div>' +
        '<div class="ui-xray-controls ui-xray-compare-controls ui-d-none" data-lb-compare-controls>' +
          '<div class="ui-xray-ctrl-group">' +
            '<button type="button" class="ui-xray-btn is-active" data-cmp-mode="side-by-side" aria-pressed="true"><i class="fas fa-columns" aria-hidden="true"></i> Side-by-Side</button>' +
            '<button type="button" class="ui-xray-btn" data-cmp-mode="slider" aria-pressed="false"><i class="fas fa-exchange-alt" aria-hidden="true"></i> Split Slider</button>' +
          '</div>' +
          '<div class="ui-xray-ctrl-group ui-xray-cmp-pickers">' +
            '<label class="ui-xray-cmp-label" for="uiXrayCmpBefore"><span>Before</span><select id="uiXrayCmpBefore" class="ui-xray-cmp-select" data-cmp-before></select></label>' +
            '<button type="button" class="ui-xray-btn" data-cmp-action="swap" title="Swap before and after images" aria-label="Swap before and after images"><i class="fas fa-exchange-alt" aria-hidden="true"></i></button>' +
            '<label class="ui-xray-cmp-label" for="uiXrayCmpAfter"><span>After</span><select id="uiXrayCmpAfter" class="ui-xray-cmp-select" data-cmp-after></select></label>' +
          '</div>' +
          '<div class="ui-xray-ctrl-group">' +
            '<button type="button" class="ui-xray-btn" data-cmp-action="zoom-out" aria-label="Zoom out comparison">-</button>' +
            '<span class="ui-xray-zoom-readout tabular-nums" data-cmp-zoom-val>100%</span>' +
            '<button type="button" class="ui-xray-btn" data-cmp-action="zoom-fit" aria-label="Fit comparison to screen">Fit</button>' +
            '<button type="button" class="ui-xray-btn" data-cmp-action="zoom-in" aria-label="Zoom in comparison">+</button>' +
          '</div>' +
          '<div class="ui-xray-ctrl-group ui-d-none" data-cmp-slider-wrap>' +
            '<label class="ui-xray-slider-label" for="uiXrayCmpSlider"><span>Split</span><input id="uiXrayCmpSlider" type="range" min="0" max="100" step="1" value="50" data-cmp-slider aria-label="Before and after split position"></label>' +
          '</div>' +
        '</div>' +
      '</header>' +
      '<div class="ui-xray-pdf-bar ui-d-none" data-lb-pdf-bar>' +
        '<span class="ui-xray-pdf-hint">Clinical PDF preview</span>' +
        '<div class="ui-xray-pdf-bar-actions ui-d-none">' +
          '<a class="ui-xray-btn ui-xray-btn-accent" data-lb-pdf-newtab href="#" target="_blank" rel="noopener noreferrer">Open in New Tab</a>' +
          '<a class="ui-xray-btn" data-lb-pdf-download href="#" download>Download PDF</a>' +
        '</div>' +
      '</div>' +
      '<div class="ui-xray-stage" data-lb-stage></div>' +
      '<div class="ui-xray-compare-wrap ui-d-none" data-lb-compare-wrap><canvas class="ui-xray-compare-canvas" data-lb-compare-canvas role="img" aria-label="Before and after radiograph comparison canvas"></canvas></div>' +
      '<div class="ui-xray-notes-bar ui-d-none" data-lb-notes></div>' +
      '<div class="ui-xray-strip" data-lb-strip role="navigation" aria-label="Radiograph gallery thumbnails"></div>' +
      '<div class="sr-only" aria-live="polite" data-lb-live></div>' +
    '</div>');

  document.body.appendChild(lb);
  xrayLightboxEl = lb;

  var stage = lb.querySelector('[data-lb-stage]');
  var brightnessEl = lb.querySelector('[data-lb-brightness]');
  var contrastEl = lb.querySelector('[data-lb-contrast]');

  lb.addEventListener('click', function (e) {
    var cmpModeBtn = e.target && e.target.closest ? e.target.closest('[data-cmp-mode]') : null;
    if (cmpModeBtn) {
      xrayCompareState.mode = cmpModeBtn.getAttribute('data-cmp-mode') === 'slider' ? 'slider' : 'side-by-side';
      syncCompareUiVisibility();
      renderCompareCanvas();
      announceViewerState(xrayCompareState.mode === 'slider' ? 'Split slider comparison.' : 'Side-by-side comparison.');
      return;
    }

    var cmpActBtn = e.target && e.target.closest ? e.target.closest('[data-cmp-action]') : null;
    if (cmpActBtn) {
      var cAct = cmpActBtn.getAttribute('data-cmp-action');
      if (cAct === 'swap') {
        var tmp = xrayCompareState.beforeId;
        xrayCompareState.beforeId = xrayCompareState.afterId;
        xrayCompareState.afterId = tmp;
        populateCompareSelectors();
        renderCompareCanvas();
        announceViewerState('Swapped before and after images.');
      } else if (cAct === 'zoom-in') {
        setCompareZoom(xrayCompareState.zoom + 0.25);
      } else if (cAct === 'zoom-out') {
        setCompareZoom(xrayCompareState.zoom - 0.25);
      } else if (cAct === 'zoom-fit') {
        xrayCompareState.panX = 0;
        xrayCompareState.panY = 0;
        setCompareZoom(1);
      }
      return;
    }

    var annotToolBtn = e.target && e.target.closest ? e.target.closest('[data-annot-tool]') : null;
    if (annotToolBtn) {
      xrayAnnotState.tool = annotToolBtn.getAttribute('data-annot-tool') || 'arrow';
      syncAnnotUi();
      return;
    }

    var annotColorBtn = e.target && e.target.closest ? e.target.closest('[data-annot-color]') : null;
    if (annotColorBtn) {
      xrayAnnotState.color = annotColorBtn.getAttribute('data-annot-color') || 'red';
      syncAnnotUi();
      return;
    }

    var annotActBtn = e.target && e.target.closest ? e.target.closest('[data-annot-action]') : null;
    if (annotActBtn) {
      var aAct = annotActBtn.getAttribute('data-annot-action');
      if (aAct === 'undo') undoLastAnnotation();
      else if (aAct === 'clear') {
        if (!xrayAnnotState.items.length) return;
        xrayAnnotState.undoStack.push(xrayAnnotState.items.slice());
        if (xrayAnnotState.undoStack.length > 20) xrayAnnotState.undoStack.shift();
        xrayAnnotState.items = [];
        xrayAnnotState.dirty = true;
        syncAnnotUi();
        renderAnnotCanvas();
        announceViewerState('Cleared annotations.');
      } else if (aAct === 'save') {
        saveCurrentAnnotations();
      }
      return;
    }

    var actBtn = e.target && e.target.closest ? e.target.closest('[data-lb-action]') : null;
    if (actBtn) {
      var act = actBtn.getAttribute('data-lb-action');
      if (act === 'annotate') {
        if (xrayCompareState.active) setCompareActive(false);
        xrayAnnotState.active = !xrayAnnotState.active;
        syncAnnotUi();
        renderAnnotCanvas();
        announceViewerState(xrayAnnotState.active ? 'Annotation mode enabled. Drag on image to mark.' : 'Annotation mode exited.');
      }
      else if (act === 'compare') {
        if (!xrayCompareState.active && xrayAnnotState.dirty && !window.confirm('Discard unsaved X-ray annotations and open Compare?')) return;
        setCompareActive(!xrayCompareState.active);
      }
      else if (act === 'prev') {
        if (xrayAnnotState.dirty && !window.confirm('Discard unsaved X-ray annotations?')) return;
        if (xrayCompareState.active) setCompareActive(false);
        viewerStep(-1);
      }
      else if (act === 'next') {
        if (xrayAnnotState.dirty && !window.confirm('Discard unsaved X-ray annotations?')) return;
        if (xrayCompareState.active) setCompareActive(false);
        viewerStep(1);
      }
      else if (act === 'zoom-in') viewerSetZoom(xrayViewerState.zoom + (xrayViewerState.zoom < 1 ? 0.15 : 0.25));
      else if (act === 'zoom-out') viewerSetZoom(xrayViewerState.zoom - (xrayViewerState.zoom <= 1 ? 0.15 : 0.25));
      else if (act === 'zoom-fit') {
        xrayViewerState.fitZoom = computeViewerFitZoom();
        xrayViewerState.zoom = xrayViewerState.fitZoom;
        xrayViewerState.panX = 0;
        xrayViewerState.panY = 0;
        applyViewerTransform();
        announceViewerState('Fit to screen (' + Math.round(xrayViewerState.zoom * 100) + '%).');
      } else if (act === 'zoom-native') {
        xrayViewerState.zoom = 1;
        xrayViewerState.panX = 0;
        xrayViewerState.panY = 0;
        applyViewerTransform();
        announceViewerState('Native 1:1 pixel resolution (100%).');
      } else if (act === 'rotate') { xrayViewerState.rotation = (xrayViewerState.rotation + 90) % 360; applyViewerTransform(); announceViewerState('Rotated ' + xrayViewerState.rotation + ' degrees.'); }
      else if (act === 'flip-h') { xrayViewerState.flipH = !xrayViewerState.flipH; applyViewerTransform(); announceViewerState('Horizontal flip ' + (xrayViewerState.flipH ? 'on' : 'off') + '.'); }
      else if (act === 'invert') { xrayViewerState.invert = !xrayViewerState.invert; applyViewerTransform(); announceViewerState('Grayscale invert ' + (xrayViewerState.invert ? 'on' : 'off') + '.'); }
      else if (act === 'reset') viewerResetTransforms();
      else if (act === 'toggle-adjustments') {
        var slidersEl = lb.querySelector('#uiXraySliders');
        var nextOpen = slidersEl ? !slidersEl.classList.contains('is-open') : false;
        if (slidersEl) slidersEl.classList.toggle('is-open', nextOpen);
        actBtn.classList.toggle('is-active', nextOpen);
        actBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        announceViewerState('Image adjustments ' + (nextOpen ? 'shown' : 'hidden') + '.');
      }
      return;
    }

    var stripBtn = e.target && e.target.closest ? e.target.closest('[data-lb-index]') : null;
    if (stripBtn) {
      var idx = parseInt(stripBtn.getAttribute('data-lb-index') || '0', 10);
      if (Number.isFinite(idx) && idx >= 0 && idx < xrayViewerState.items.length) {
        if (idx !== xrayViewerState.index && xrayAnnotState.dirty && !window.confirm('Discard unsaved X-ray annotations?')) return;
        if (xrayCompareState.active) xrayCompareState.active = false;
        xrayViewerState.index = idx;
        viewerResetTransforms(true);
        renderViewerCurrentItem();
      }
    }
  });

  var cmpBeforeSel = lb.querySelector('[data-cmp-before]');
  var cmpAfterSel = lb.querySelector('[data-cmp-after]');
  var cmpSliderEl = lb.querySelector('[data-cmp-slider]');
  var cmpCanvas = lb.querySelector('[data-lb-compare-canvas]');
  var cmpWrap = lb.querySelector('[data-lb-compare-wrap]');

  if (cmpBeforeSel) {
    cmpBeforeSel.addEventListener('change', function () {
      xrayCompareState.beforeId = cmpBeforeSel.value;
      renderCompareCanvas();
    });
  }
  if (cmpAfterSel) {
    cmpAfterSel.addEventListener('change', function () {
      xrayCompareState.afterId = cmpAfterSel.value;
      renderCompareCanvas();
    });
  }
  if (cmpSliderEl) {
    cmpSliderEl.addEventListener('input', function () {
      xrayCompareState.sliderPct = Math.max(0, Math.min(100, Number(cmpSliderEl.value) || 0));
      renderCompareCanvas();
    });
  }
  if (cmpCanvas) {
    cmpCanvas.addEventListener('wheel', function (e) {
      if (!xrayCompareState.active) return;
      e.preventDefault();
      setCompareZoom(xrayCompareState.zoom + (e.deltaY < 0 ? 0.2 : -0.2));
    }, { passive: false });
    cmpCanvas.addEventListener('dblclick', function () {
      if (!xrayCompareState.active) return;
      if (Math.abs(xrayCompareState.zoom - 1) < 0.05) {
        setCompareZoom(2);
      } else {
        xrayCompareState.panX = 0;
        xrayCompareState.panY = 0;
        setCompareZoom(1);
      }
    });
    cmpCanvas.addEventListener('pointerdown', function (e) {
      if (!xrayCompareState.active) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      var rect = cmpCanvas.getBoundingClientRect();
      var lx = e.clientX - rect.left;
      var splitX = rect.width * (xrayCompareState.sliderPct / 100);
      var nearDivider = xrayCompareState.mode === 'slider' && Math.abs(lx - splitX) <= 28;
      xrayCompareState.activePointerId = e.pointerId;
      if (xrayCompareState.mode === 'slider' && (nearDivider || xrayCompareState.zoom <= 1.02)) {
        xrayCompareState.dragMode = 'slider';
        xrayCompareState.sliderPct = Math.max(0, Math.min(100, (lx / Math.max(1, rect.width)) * 100));
        renderCompareCanvas();
      } else {
        xrayCompareState.dragMode = 'pan';
        xrayCompareState.dragStartX = e.clientX;
        xrayCompareState.dragStartY = e.clientY;
        xrayCompareState.panStartX = xrayCompareState.panX;
        xrayCompareState.panStartY = xrayCompareState.panY;
        cmpCanvas.classList.add('is-panning');
      }
      try { cmpCanvas.setPointerCapture(e.pointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
    });
    cmpCanvas.addEventListener('pointermove', function (e) {
      if (!xrayCompareState.dragMode) return;
      if (xrayCompareState.activePointerId !== null && e.pointerId !== xrayCompareState.activePointerId) return;
      if (xrayCompareState.dragMode === 'slider') {
        var rect = cmpCanvas.getBoundingClientRect();
        xrayCompareState.sliderPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
        renderCompareCanvas();
      } else if (xrayCompareState.dragMode === 'pan') {
        xrayCompareState.panX = xrayCompareState.panStartX + (e.clientX - xrayCompareState.dragStartX);
        xrayCompareState.panY = xrayCompareState.panStartY + (e.clientY - xrayCompareState.dragStartY);
        renderCompareCanvas();
      }
    });
    var endCmpDrag = function () {
      if (!xrayCompareState.dragMode) return;
      xrayCompareState.dragMode = '';
      cmpCanvas.classList.remove('is-panning');
      if (xrayCompareState.activePointerId !== null) {
        try { cmpCanvas.releasePointerCapture(xrayCompareState.activePointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
        xrayCompareState.activePointerId = null;
      }
    };
    cmpCanvas.addEventListener('pointerup', endCmpDrag);
    cmpCanvas.addEventListener('pointercancel', endCmpDrag);
  }
  if (cmpWrap && typeof window.ResizeObserver === 'function') {
    xrayCompareState.resizeObserver = new window.ResizeObserver(function () {
      if (xrayCompareState.active) renderCompareCanvas();
    });
    xrayCompareState.resizeObserver.observe(cmpWrap);
  }

  if (brightnessEl) {
    brightnessEl.addEventListener('input', function () {
      xrayViewerState.brightness = Math.max(50, Math.min(200, Number(brightnessEl.value) || 100));
      applyViewerTransform();
    });
  }
  if (contrastEl) {
    contrastEl.addEventListener('input', function () {
      xrayViewerState.contrast = Math.max(50, Math.min(250, Number(contrastEl.value) || 100));
      applyViewerTransform();
    });
  }

  if (stage) {
    stage.addEventListener('wheel', function (e) {
      var cur = xrayViewerState.items[xrayViewerState.index];
      if (!cur || isPdfItem(cur) || !cur.contentUrl) return;
      e.preventDefault();
      var delta = e.deltaY < 0 ? 0.2 : -0.2;
      viewerSetZoom(xrayViewerState.zoom + delta);
    }, { passive: false });

    stage.addEventListener('dblclick', function () {
      if (xrayAnnotState.active) return;
      var cur = xrayViewerState.items[xrayViewerState.index];
      if (!cur || isPdfItem(cur) || !cur.contentUrl) return;
      var fitZ = computeViewerFitZoom();
      if (Math.abs(xrayViewerState.zoom - fitZ) < 0.08) {
        viewerSetZoom(fitZ < 0.92 ? 1 : 2);
      } else {
        xrayViewerState.fitZoom = fitZ;
        xrayViewerState.zoom = fitZ;
        xrayViewerState.panX = 0;
        xrayViewerState.panY = 0;
        applyViewerTransform();
      }
    });

    stage.addEventListener('pointerdown', function (e) {
      var cur = xrayViewerState.items[xrayViewerState.index];
      if (!cur || isPdfItem(cur) || !cur.contentUrl) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (xrayAnnotState.active && xrayViewerState.naturalWidth > 0) {
        if (xrayAnnotState.items.length >= MAX_XRAY_ANNOTATIONS) {
          showToast('Maximum ' + MAX_XRAY_ANNOTATIONS + ' annotations reached for this radiograph.', 'error');
          return;
        }
        var rect = stage.getBoundingClientRect();
        var np = stagePointToNormalized(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
        if (!np) return;
        xrayAnnotState.drawing = true;
        xrayAnnotState.activePointerId = e.pointerId;
        xrayAnnotState.currentPoints = [np.x, np.y, np.x, np.y];
        try { stage.setPointerCapture(e.pointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
        renderAnnotCanvas();
        return;
      }
      xrayViewerState.dragging = true;
      xrayViewerState.activePointerId = e.pointerId;
      xrayViewerState.dragStartX = e.clientX;
      xrayViewerState.dragStartY = e.clientY;
      xrayViewerState.panStartX = xrayViewerState.panX;
      xrayViewerState.panStartY = xrayViewerState.panY;
      stage.classList.add('is-panning');
      try { stage.setPointerCapture(e.pointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
    });

    stage.addEventListener('pointermove', function (e) {
      if (xrayAnnotState.drawing) {
        if (xrayAnnotState.activePointerId !== null && e.pointerId !== xrayAnnotState.activePointerId) return;
        var rectA = stage.getBoundingClientRect();
        var npA = stagePointToNormalized(e.clientX - rectA.left, e.clientY - rectA.top, rectA.width, rectA.height);
        if (!npA) return;
        var cp = xrayAnnotState.currentPoints;
        if (xrayAnnotState.tool === 'freehand') {
          var lx = cp[cp.length - 2];
          var ly = cp[cp.length - 1];
          var dist = Math.hypot(npA.x - lx, npA.y - ly);
          if (dist >= 0.004 && cp.length < 798) {
            cp.push(npA.x, npA.y);
            renderAnnotCanvas();
          }
        } else {
          xrayAnnotState.currentPoints = [cp[0], cp[1], npA.x, npA.y];
          renderAnnotCanvas();
        }
        return;
      }
      if (!xrayViewerState.dragging) return;
      if (xrayViewerState.activePointerId !== null && e.pointerId !== xrayViewerState.activePointerId) return;
      xrayViewerState.panX = xrayViewerState.panStartX + (e.clientX - xrayViewerState.dragStartX);
      xrayViewerState.panY = xrayViewerState.panStartY + (e.clientY - xrayViewerState.dragStartY);
      applyViewerTransform();
    });

    var endPan = function (e) {
      if (xrayAnnotState.drawing) {
        if (xrayAnnotState.activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== xrayAnnotState.activePointerId) return;
        xrayAnnotState.drawing = false;
        var pts = xrayAnnotState.currentPoints.slice();
        xrayAnnotState.currentPoints = [];
        if (xrayAnnotState.activePointerId !== null) {
          try { stage.releasePointerCapture(xrayAnnotState.activePointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
          xrayAnnotState.activePointerId = null;
        }
        var enoughSpan = false;
        if (pts.length >= 4) {
          if (xrayAnnotState.tool === 'freehand') {
            enoughSpan = pts.length >= 6 || Math.hypot(pts[2] - pts[0], pts[3] - pts[1]) > 0.003;
          } else {
            enoughSpan = Math.hypot(pts[2] - pts[0], pts[3] - pts[1]) > 0.004;
          }
        }
        if (enoughSpan) {
          xrayAnnotState.undoStack.push(xrayAnnotState.items.slice());
          if (xrayAnnotState.undoStack.length > 20) xrayAnnotState.undoStack.shift();
          xrayAnnotState.items.push({
            id: 'a_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
            type: xrayAnnotState.tool,
            color: xrayAnnotState.color,
            lineWidth: xrayAnnotState.lineWidth,
            points: pts
          });
          xrayAnnotState.dirty = true;
          syncAnnotUi();
        }
        renderAnnotCanvas();
        return;
      }
      if (!xrayViewerState.dragging) return;
      xrayViewerState.dragging = false;
      stage.classList.remove('is-panning');
      if (xrayViewerState.activePointerId !== null) {
        try { stage.releasePointerCapture(xrayViewerState.activePointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
        xrayViewerState.activePointerId = null;
      }
    };
    stage.addEventListener('pointerup', endPan);
    stage.addEventListener('pointercancel', endPan);
  }

  document.addEventListener('keydown', function (e) {
    if (!xrayLightboxEl || !xrayLightboxEl.classList.contains('is-open')) return;
    if (xrayLightboxEl.classList.contains('ui-modal-underlay')) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z') && xrayAnnotState.active) {
      e.preventDefault();
      undoLastAnnotation();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var active = document.activeElement;
    var tag = active && active.tagName ? active.tagName.toLowerCase() : '';
    var isRange = tag === 'input' && String(active.type || '').toLowerCase() === 'range';
    if (tag === 'textarea' || tag === 'select' || (tag === 'input' && !isRange)) return;

    var cur = xrayViewerState.items[xrayViewerState.index];
    var imgMode = cur && !isPdfItem(cur) && Boolean(cur.contentUrl);

    if (xrayCompareState.active) {
      if (e.key === '+' || e.key === '=') { e.preventDefault(); setCompareZoom(xrayCompareState.zoom + 0.25); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setCompareZoom(xrayCompareState.zoom - 0.25); }
      else if (e.key === '0') { e.preventDefault(); xrayCompareState.panX = 0; xrayCompareState.panY = 0; setCompareZoom(1); }
      return;
    }

    if (e.key === 'ArrowLeft' && !isRange) {
      if (xrayViewerState.items.length > 1) {
        e.preventDefault();
        viewerStep(-1);
      }
    } else if (e.key === 'ArrowRight' && !isRange) {
      if (xrayViewerState.items.length > 1) {
        e.preventDefault();
        viewerStep(1);
      }
    } else if (imgMode && (e.key === '+' || e.key === '=')) {
      e.preventDefault();
      viewerSetZoom(xrayViewerState.zoom + 0.25);
    } else if (imgMode && (e.key === '-' || e.key === '_')) {
      e.preventDefault();
      viewerSetZoom(xrayViewerState.zoom - 0.25);
    } else if (imgMode && e.key === '1') {
      e.preventDefault();
      xrayViewerState.zoom = 1;
      xrayViewerState.panX = 0;
      xrayViewerState.panY = 0;
      applyViewerTransform();
      announceViewerState('Native 1:1 pixel resolution (100%).');
    } else if (imgMode && e.key === '0') {
      e.preventDefault();
      viewerResetTransforms();
    } else if (imgMode && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      xrayViewerState.rotation = (xrayViewerState.rotation + 90) % 360;
      applyViewerTransform();
      announceViewerState('Rotated ' + xrayViewerState.rotation + ' degrees.');
    } else if (imgMode && (e.key === 'h' || e.key === 'H')) {
      e.preventDefault();
      xrayViewerState.flipH = !xrayViewerState.flipH;
      applyViewerTransform();
      announceViewerState('Horizontal flip ' + (xrayViewerState.flipH ? 'on' : 'off') + '.');
    } else if (imgMode && (e.key === 'i' || e.key === 'I')) {
      e.preventDefault();
      xrayViewerState.invert = !xrayViewerState.invert;
      applyViewerTransform();
      announceViewerState('Grayscale invert ' + (xrayViewerState.invert ? 'on' : 'off') + '.');
    }
  });

  var resizeTimer = 0;
  function handleViewerResize() {
    if (!xrayLightboxEl || !xrayLightboxEl.classList.contains('is-open')) return;
    if (xrayCompareState.active) {
      renderCompareCanvas();
      return;
    }
    var curItem = xrayViewerState.items[xrayViewerState.index];
    if (!curItem || isPdfItem(curItem) || !curItem.contentUrl) return;
    if (!xrayViewerState.naturalWidth || !xrayViewerState.naturalHeight) return;
    var prevFit = xrayViewerState.fitZoom || 1;
    var wasAtFit = Math.abs(xrayViewerState.zoom - prevFit) < 0.02;
    var nextFit = computeViewerFitZoom();
    xrayViewerState.fitZoom = nextFit;
    if (wasAtFit) {
      xrayViewerState.zoom = nextFit;
      xrayViewerState.panX = 0;
      xrayViewerState.panY = 0;
      applyViewerTransform();
    }
  }
  window.addEventListener('resize', function () {
    if (!xrayLightboxEl || !xrayLightboxEl.classList.contains('is-open')) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = 0;
      handleViewerResize();
    }, 100);
  });

  return lb;
}

function announceViewerState(msg) {
  if (!xrayLightboxEl) return;
  var live = xrayLightboxEl.querySelector('[data-lb-live]');
  if (live) live.textContent = msg || '';
}

function computeViewerFitZoom() {
  if (!xrayLightboxEl || !xrayViewerState.naturalWidth || !xrayViewerState.naturalHeight) return 1;
  var stage = xrayLightboxEl.querySelector('[data-lb-stage]');
  if (!stage) return 1;
  var stageW = stage.clientWidth || 0;
  var stageH = stage.clientHeight || 0;
  if (!stageW || !stageH) return 1;
  var swapped = (xrayViewerState.rotation % 180) !== 0;
  var effW = swapped ? xrayViewerState.naturalHeight : xrayViewerState.naturalWidth;
  var effH = swapped ? xrayViewerState.naturalWidth : xrayViewerState.naturalHeight;
  if (!effW || !effH) return 1;
  var ratio = Math.min(1, (stageW * 0.94) / effW, (stageH * 0.94) / effH);
  return Math.max(0.1, Math.round(ratio * 1000) / 1000);
}

function viewerSetZoom(nextZoom) {
  var clamped = Math.max(0.1, Math.min(6.0, Math.round(Number(nextZoom || 1) * 100) / 100));
  xrayViewerState.zoom = clamped;
  applyViewerTransform();
  announceViewerState('Zoom ' + Math.round(clamped * 100) + '%.');
}

export function viewerResetTransforms(silent) {
  xrayViewerState.panX = 0;
  xrayViewerState.panY = 0;
  xrayViewerState.rotation = 0;
  xrayViewerState.flipH = false;
  xrayViewerState.invert = false;
  xrayViewerState.brightness = 100;
  xrayViewerState.contrast = 100;
  xrayViewerState.fitZoom = computeViewerFitZoom();
  xrayViewerState.zoom = xrayViewerState.fitZoom;
  applyViewerTransform();
  if (!silent) announceViewerState('View reset.');
}

export function viewerStep(delta) {
  var len = xrayViewerState.items.length;
  if (len <= 1) return;
  xrayViewerState.index = (xrayViewerState.index + delta + len) % len;
  viewerResetTransforms(true);
  renderViewerCurrentItem();
}

function applyViewerTransform() {
  if (!xrayLightboxEl) return;
  var img = xrayLightboxEl.querySelector('.ui-xray-stage-img');
  if (img) {
    img.style.transform =
      'translate(' + xrayViewerState.panX + 'px, ' + xrayViewerState.panY + 'px) ' +
      'scale(' + xrayViewerState.zoom + ') ' +
      (xrayViewerState.flipH ? 'scaleX(-1) ' : '') +
      'rotate(' + xrayViewerState.rotation + 'deg)';
    img.style.filter =
      'brightness(' + xrayViewerState.brightness + '%) ' +
      'contrast(' + xrayViewerState.contrast + '%)' +
      (xrayViewerState.invert ? ' grayscale(100%) invert(100%)' : '');
  }
  var zoomVal = xrayLightboxEl.querySelector('[data-lb-zoom-val]');
  if (zoomVal) zoomVal.textContent = Math.round(xrayViewerState.zoom * 100) + '%';
  var nativeBtn = xrayLightboxEl.querySelector('[data-lb-action="zoom-native"]');
  if (nativeBtn) {
    var isNativeZoom = Math.abs(xrayViewerState.zoom - 1) < 0.02;
    nativeBtn.classList.toggle('is-active', isNativeZoom);
    nativeBtn.setAttribute('aria-pressed', isNativeZoom ? 'true' : 'false');
  }
  var flipBtn = xrayLightboxEl.querySelector('[data-lb-action="flip-h"]');
  if (flipBtn) {
    flipBtn.setAttribute('aria-pressed', xrayViewerState.flipH ? 'true' : 'false');
    flipBtn.classList.toggle('is-active', xrayViewerState.flipH);
  }
  var invBtn = xrayLightboxEl.querySelector('[data-lb-action="invert"]');
  if (invBtn) {
    invBtn.setAttribute('aria-pressed', xrayViewerState.invert ? 'true' : 'false');
    invBtn.classList.toggle('is-active', xrayViewerState.invert);
  }
  var brEl = xrayLightboxEl.querySelector('[data-lb-brightness]');
  var brVal = xrayLightboxEl.querySelector('[data-lb-brightness-val]');
  if (brEl && Number(brEl.value) !== xrayViewerState.brightness) brEl.value = String(xrayViewerState.brightness);
  if (brVal) brVal.textContent = xrayViewerState.brightness + '%';
  var ctEl = xrayLightboxEl.querySelector('[data-lb-contrast]');
  var ctVal = xrayLightboxEl.querySelector('[data-lb-contrast-val]');
  if (ctEl && Number(ctEl.value) !== xrayViewerState.contrast) ctEl.value = String(xrayViewerState.contrast);
  if (ctVal) ctVal.textContent = xrayViewerState.contrast + '%';
  renderAnnotCanvas();
}

function renderViewerStrip() {
  if (!xrayLightboxEl) return;
  var strip = xrayLightboxEl.querySelector('[data-lb-strip]');
  if (!strip) return;
  var items = xrayViewerState.items;
  if (!items.length) {
    uiSwapHtml(strip, '');
    strip.style.display = 'none';
    return;
  }
  strip.style.display = 'flex';
  uiSwapHtml(strip, items.map(function (it, idx) {
    var active = idx === xrayViewerState.index;
    var pdf = isPdfItem(it);
    var thumb = it.thumbUrl || (!pdf ? it.contentUrl : '');
    var label = escHtml(it.title || it.fileName || ('File ' + (idx + 1)));
    var tooth = it.tooth ? ('<span class="ui-xray-strip-tooth tabular-nums">#' + escHtml(it.tooth) + '</span>') : '';
    var mediaHtml = (thumb && !pdf)
      ? '<img src="' + escHtml(thumb) + '" alt="" class="ui-xray-strip-img">'
      : '<span class="ui-xray-strip-icon" aria-hidden="true">' + (pdf ? 'PDF' : 'REF') + '</span>';
    return '<button type="button" class="ui-xray-strip-item' + (active ? ' is-active' : '') + '" data-lb-index="' + idx + '"' + (active ? ' aria-current="true"' : '') + '>' +
      mediaHtml +
      '<span class="ui-xray-strip-meta"><span class="ui-xray-strip-title">' + label + '</span>' + tooth + '</span>' +
    '</button>';
  }).join(''));
  var activeBtn = strip.querySelector('.ui-xray-strip-item.is-active');
  if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
    try { activeBtn.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (_e) { recordUiWarning('nonfatal', _e); }
  }
}

function renderViewerCurrentItem() {
  var lb = ensureXrayLightbox();
  var item = xrayViewerState.items[xrayViewerState.index];
  if (!item) return;

  var title = item.title || item.fileName || 'Radiograph';
  var titleEl = lb.querySelector('#uiXrayLightboxTitle');
  if (titleEl) titleEl.textContent = title;

  var catEl = lb.querySelector('[data-lb-cat]');
  var pdf = isPdfItem(item);
  var catLabel = item.category || (pdf ? 'PDF' : 'Radiograph');
  if (catEl) {
    catEl.textContent = catLabel;
    catEl.style.display = catLabel ? 'inline-flex' : 'none';
  }

  var toothEl = lb.querySelector('[data-lb-tooth]');
  if (toothEl) {
    toothEl.textContent = item.tooth ? ('Tooth #' + item.tooth) : '';
    toothEl.style.display = item.tooth ? 'inline-flex' : 'none';
  }

  var metaEl = lb.querySelector('[data-lb-meta]');
  if (metaEl) {
    var parts = [];
    if (item.date) parts.push(formatDisplayDateShort(item.date));
    if (Number(item.sizeBytes || 0) > 0) parts.push(formatFileSize(item.sizeBytes));
    metaEl.textContent = parts.join(' \u00B7 ');
    metaEl.style.display = parts.length ? 'inline-flex' : 'none';
  }

  var counterEl = lb.querySelector('[data-lb-counter]');
  if (counterEl) {
    counterEl.textContent = (xrayViewerState.index + 1) + ' / ' + xrayViewerState.items.length;
  }

  var prevBtn = lb.querySelector('[data-lb-action="prev"]');
  var nextBtn = lb.querySelector('[data-lb-action="next"]');
  var multi = xrayViewerState.items.length > 1;
  if (prevBtn) prevBtn.disabled = !multi;
  if (nextBtn) nextBtn.disabled = !multi;

  var contentUrl = item.contentUrl || '';
  var downloadUrl = item.downloadUrl || (contentUrl ? (contentUrl + (contentUrl.indexOf('?') === -1 ? '?download=1' : '&download=1')) : '');

  var openTabEl = lb.querySelector('[data-lb-open-tab]');
  var dlEl = lb.querySelector('[data-lb-download]');
  if (openTabEl) {
    openTabEl.style.display = contentUrl ? 'inline-flex' : 'none';
    if (contentUrl) openTabEl.setAttribute('href', contentUrl);
  }
  if (dlEl) {
    dlEl.style.display = downloadUrl ? 'inline-flex' : 'none';
    if (downloadUrl) dlEl.setAttribute('href', downloadUrl);
  }

  var imgControls = lb.querySelector('[data-lb-image-controls]');
  var pdfBar = lb.querySelector('[data-lb-pdf-bar]');
  var stage = lb.querySelector('[data-lb-stage]');
  var notesEl = lb.querySelector('[data-lb-notes]');

  if (notesEl) {
    if (item.notes) {
      notesEl.textContent = 'Notes: ' + item.notes;
      notesEl.classList.remove('ui-d-none');
    } else {
      notesEl.textContent = '';
      notesEl.classList.add('ui-d-none');
    }
  }

  if (!contentUrl) {
    if (imgControls) imgControls.style.display = 'none';
    if (pdfBar) pdfBar.classList.add('ui-d-none');
    if (stage) {
      uiSwapHtml(stage, '<div class="ui-xray-empty-stage"><strong>Reference Entry Only</strong><p>' +
        escHtml(item.fileName || title) + ' has no binary image or PDF attached.</p></div>');
    }
  } else if (pdf) {
    if (imgControls) imgControls.style.display = 'none';
    if (pdfBar) {
      pdfBar.classList.remove('ui-d-none');
      var pActions = pdfBar.querySelector('.ui-xray-pdf-bar-actions');
      if (pActions) pActions.classList.add('ui-d-none');
      var pNewTab = pdfBar.querySelector('[data-lb-pdf-newtab]');
      var pDl = pdfBar.querySelector('[data-lb-pdf-download]');
      if (pNewTab) pNewTab.setAttribute('href', contentUrl);
      if (pDl) pDl.setAttribute('href', downloadUrl);
    }
    if (stage) {
      uiSwapHtml(stage, '<iframe class="ui-xray-pdf-frame" src="' + escHtml(contentUrl) + '" title="' + escHtml(title) + '"></iframe>');
    }
  } else {
    if (imgControls) imgControls.style.display = 'flex';
    if (pdfBar) pdfBar.classList.add('ui-d-none');
    xrayViewerState.naturalWidth = 0;
    xrayViewerState.naturalHeight = 0;
    xrayViewerState.fitZoom = 1;
    if (stage) {
      uiSwapHtml(stage, 
        '<div class="ui-xray-loading" data-lb-loading>Loading full-resolution radiograph...</div>' +
        '<img class="ui-xray-stage-img" src="' + escHtml(contentUrl) + '" alt="' + escHtml(title) + '" draggable="false" decoding="sync">' +
        '<canvas class="ui-xray-annot-canvas ui-d-none" data-lb-annot-canvas aria-hidden="true"></canvas>');
      var stageImg = stage.querySelector('.ui-xray-stage-img');
      var loadingEl = stage.querySelector('[data-lb-loading]');
      if (stageImg) {
        var handleLoaded = function () {
          if (loadingEl && loadingEl.parentNode) loadingEl.parentNode.removeChild(loadingEl);
          var natW = stageImg.naturalWidth || 0;
          var natH = stageImg.naturalHeight || 0;
          if (natW > 0 && natH > 0) {
            xrayViewerState.naturalWidth = natW;
            xrayViewerState.naturalHeight = natH;
            stageImg.style.width = natW + 'px';
            stageImg.style.height = natH + 'px';
            stageImg.classList.add('is-native');
            var fitZ = computeViewerFitZoom();
            xrayViewerState.fitZoom = fitZ;
            xrayViewerState.zoom = fitZ;
            if (metaEl) {
              var baseParts = [];
              if (item.date) baseParts.push(formatDisplayDateShort(item.date));
              if (Number(item.sizeBytes || 0) > 0) baseParts.push(formatFileSize(item.sizeBytes));
              baseParts.push(natW + ' \u00D7 ' + natH + ' px');
              metaEl.textContent = baseParts.join(' \u00B7 ');
              metaEl.style.display = 'inline-flex';
            }
          }
          applyViewerTransform();
        };
        stageImg.addEventListener('load', handleLoaded);
        stageImg.addEventListener('error', function () {
          if (loadingEl && loadingEl.parentNode) loadingEl.parentNode.removeChild(loadingEl);
          uiSwapHtml(stage, '<div class="ui-xray-empty-stage"><strong>Unable to load image</strong><p>Use Download or Open in New Tab to inspect the file.</p></div>');
        });
        if (stageImg.complete && stageImg.naturalWidth > 0) {
          handleLoaded();
        }
      }
    }
    applyViewerTransform();
  }

  renderViewerStrip();
  syncCompareUiVisibility();
  loadAnnotationsForItem(item);
  announceViewerState(title + (item.tooth ? (', tooth ' + item.tooth) : '') + ', item ' + (xrayViewerState.index + 1) + ' of ' + xrayViewerState.items.length);
}

export function openXrayViewer(items, startId, openerEl) {
  var list = Array.isArray(items) ? items.filter(Boolean) : (items ? [items] : []);
  if (!list.length) return;
  var lb = ensureXrayLightbox();
  var startIdx = 0;
  if (startId !== undefined && startId !== null && String(startId) !== '') {
    var sid = String(startId);
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id || '') === sid) {
        startIdx = i;
        break;
      }
    }
  }
  xrayViewerState.items = list;
  xrayViewerState.index = startIdx;
  xrayCompareState.active = false;
  xrayCompareState.beforeId = '';
  xrayCompareState.afterId = '';
  xrayCompareState.zoom = 1;
  xrayCompareState.panX = 0;
  xrayCompareState.panY = 0;
  xrayCompareState.sliderPct = 50;
  xrayAnnotState.active = false;
  xrayAnnotState.dirty = false;
  xrayAnnotState.currentPoints = [];
  xrayAnnotState.undoStack = [];
  var slidersEl = lb.querySelector('#uiXraySliders');
  var adjustBtn = lb.querySelector('[data-lb-action="toggle-adjustments"]');
  if (slidersEl) slidersEl.classList.remove('is-open');
  if (adjustBtn) {
    adjustBtn.classList.remove('is-active');
    adjustBtn.setAttribute('aria-expanded', 'false');
  }
  viewerResetTransforms(true);

  if (window.uiA11y && typeof window.uiA11y.openModal === 'function') {
    window.uiA11y.openModal(lb, openerEl);
  } else if (typeof window.uiOpenModal === 'function') {
    window.uiOpenModal(lb, openerEl);
  } else {
    lb.setAttribute('data-ui-modal', 'open');
    lb.classList.add('is-open');
    lb.setAttribute('aria-hidden', 'false');
    lb.style.display = 'flex';
  }
  renderViewerCurrentItem();
  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(function () {
      if (xrayViewerState.naturalWidth > 0) {
        var fitZ = computeViewerFitZoom();
        xrayViewerState.fitZoom = fitZ;
        xrayViewerState.zoom = fitZ;
        applyViewerTransform();
      }
    });
  }
}

export function closeXrayViewer() {
  if (!xrayLightboxEl) return;
  if (xrayAnnotState.dirty && !window.confirm('Discard unsaved X-ray annotations and close viewer?')) return;
  xrayAnnotState.dirty = false;
  xrayCompareState.active = false;
  xrayAnnotState.active = false;
  xrayAnnotState.drawing = false;
  xrayAnnotState.currentPoints = [];
  syncCompareUiVisibility();
  syncAnnotUi();
  if (window.uiA11y && typeof window.uiA11y.closeModal === 'function') {
    window.uiA11y.closeModal(xrayLightboxEl);
  } else if (typeof window.uiCloseModal === 'function') {
    window.uiCloseModal(xrayLightboxEl);
  } else {
    xrayLightboxEl.setAttribute('data-ui-modal', 'closed');
    xrayLightboxEl.classList.remove('is-open');
    xrayLightboxEl.setAttribute('aria-hidden', 'true');
    xrayLightboxEl.style.display = 'none';
  }
}

function extractFileItemFromEl(el) {
  if (!el) return null;
  var host = el.closest ? (el.closest('[data-file-id]') || el) : el;
  var getAttr = function (name) {
    return el.getAttribute(name) || (host && host.getAttribute(name)) || '';
  };
  var id = getAttr('data-file-id') || getAttr('data-id');
  var contentUrl = getAttr('data-content-url');
  if (!contentUrl && id && getAttr('data-has-binary') !== '0' && getAttr('data-is-legacy') !== '1') {
    contentUrl = '/api/files/' + encodeURIComponent(id) + '/content';
  }
  var thumbUrl = getAttr('data-thumb-url') || (id && getAttr('data-has-thumb') === '1' ? ('/api/files/' + encodeURIComponent(id) + '/thumb') : contentUrl);
  var downloadUrl = getAttr('data-download-url') || (contentUrl ? (contentUrl + (contentUrl.indexOf('?') === -1 ? '?download=1' : '&download=1')) : '');
  return {
    id: id,
    title: getAttr('data-title') || getAttr('data-file-name') || 'Clinical File',
    fileName: getAttr('data-file-name'),
    category: getAttr('data-category'),
    tooth: getAttr('data-tooth'),
    mimeType: getAttr('data-mime-type'),
    sizeBytes: Number(getAttr('data-size-bytes') || 0) || 0,
    contentUrl: contentUrl,
    thumbUrl: thumbUrl,
    downloadUrl: downloadUrl,
    date: getAttr('data-date'),
    notes: getAttr('data-notes')
  };
}

export function wireXrayAndFileDelegation() {
  initAllUploaders(document);
  document.addEventListener('htmx:afterSwap', function (ev) {
    initAllUploaders((ev && ev.detail && ev.detail.target) || document);
  });
  if (window.MutationObserver && document.body) {
    var r2Raf = 0;
    new window.MutationObserver(function () {
      if (r2Raf) return;
      r2Raf = window.requestAnimationFrame(function () {
        r2Raf = 0;
        if (document.querySelector('[data-r2-uploader]:not([data-r2-uploader-bound="1"])')) {
          initAllUploaders(document);
        }
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener('click', function (e) {
    var openHit = e.target && e.target.closest ? e.target.closest('.js-xray-open, [data-xray-open]') : null;
    if (openHit) {
      e.preventDefault();
      var clickedItem = extractFileItemFromEl(openHit);
      if (!clickedItem) return;

      var galleryScope = openHit.closest('.ui-xray-grid, [data-r2-gallery], .ui-lab-file-picker-grid, .ui-lab-allotted-files, table, #pdActionModalBody');
      var items = [];
      var seenIds = Object.create(null);
      if (galleryScope) {
        galleryScope.querySelectorAll('.js-xray-open, [data-xray-open]').forEach(function (node) {
          var it = extractFileItemFromEl(node);
          if (!it) return;
          var key = it.id ? ('id:' + it.id) : ('url:' + it.contentUrl + ':' + it.title);
          if (seenIds[key]) return;
          seenIds[key] = true;
          items.push(it);
        });
      }
      if (!items.length) items = [clickedItem];
      openXrayViewer(items, clickedItem.id, openHit);
      return;
    }

    var delHit = e.target && e.target.closest ? e.target.closest('.js-file-delete, [data-file-delete]') : null;
    if (delHit) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (delHit.disabled) return;
      var host = delHit.closest ? (delHit.closest('[data-file-id]') || delHit) : delHit;
      var fileId = delHit.getAttribute('data-file-id') || (host && host.getAttribute('data-file-id')) || delHit.getAttribute('data-id') || '';
      if (!fileId) return;
      var fileTitle = delHit.getAttribute('data-file-title') || delHit.getAttribute('data-title') || (host && host.getAttribute('data-title')) || 'this file';
      var deleteUrl = delHit.getAttribute('data-delete-url') || ('/api/files/' + encodeURIComponent(fileId) + '/delete');
      var patientId = delHit.getAttribute('data-patient-id') || (host && host.getAttribute('data-patient-id')) || resolveChartPatientId();

      var runFileDelete = function () {
        delHit.disabled = true;
        delHit.setAttribute('aria-busy', 'true');
        window.fetch(deleteUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ fileId: fileId, id: fileId })
        }).then(function (r) {
          return parseJsonResponse(r, 'Could not delete file.').catch(function () { return {}; }).then(function (d) {
            return { ok: r.ok, status: r.status, data: d };
          });
        }).then(function (res) {
          if (!res.ok || (res.data && res.data.ok === false)) {
            var err = new Error((res.data && res.data.error) || ('Could not delete file (HTTP ' + res.status + ').'));
            err.status = res.status || 400;
            throw err;
          }
          var card = delHit.closest('.ui-xray-card, [data-file-row], tr[data-file-id], .ui-lab-file-chip, tr');
          var parentGallery = card ? card.parentElement : null;
          var modalPanel = delHit.closest('.ui-clinical-modal-panel, #pdActionModalBody');
          if (card && card.parentNode) card.parentNode.removeChild(card);
          if (parentGallery && parentGallery.hasAttribute('data-r2-gallery') && !parentGallery.querySelector('.ui-xray-card')) {
            uiSwapHtml(parentGallery, '<div class="ui-empty-state py-4"><p class="ui-empty-state-title mb-1">No files uploaded yet</p><p class="ui-empty-state-desc mb-0">Upload IOPA X-rays, OPGs, intraoral photos, or PDF lab reports above.</p></div>');
          }
          var msg = (res.data && res.data.message) || 'File deleted.';
          if (res.data) updateR2QuotaPills(res.data);
          showToast(msg, 'success');
          if (modalPanel) {
            var panelForm = modalPanel.querySelector('form');
            if (panelForm) {
              try {
                panelForm.dispatchEvent(new CustomEvent('ui:clinical-saved', { bubbles: true, detail: { actionUrl: deleteUrl, message: msg, data: res.data } }));
              } catch (_e) { recordUiWarning('nonfatal', _e); }
            }
          }
          try {
            document.dispatchEvent(new CustomEvent('dentagram:files-updated', {
              detail: { fileId: fileId, patientId: patientId, items: res.data && res.data.items, action: 'delete' }
            }));
          } catch (_e) { recordUiWarning('nonfatal', _e); }
          notifyDataChanged('patient');
        }).catch(function (err) {
          var emsg = formatFriendlyError(err, 'Could not delete file.');
          showToast(emsg, 'error');
          if (document.contains(delHit)) {
            delHit.disabled = false;
            delHit.removeAttribute('aria-busy');
          }
        });
      };

      openConfirmModal({
        title: 'Delete Clinical File',
        message: 'Permanently delete "' + fileTitle + '"? This removes the file from clinic storage and unlinks it from any lab orders.',
        confirmLabel: 'Delete File',
        cancelLabel: 'Cancel',
        danger: true
      }).then(function (ok) {
        if (ok) runFileDelete();
      });
    }
  }, true);
}

