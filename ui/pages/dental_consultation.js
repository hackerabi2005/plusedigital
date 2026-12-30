(function () {
    'use strict';

    var currentPatient = null;

    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function swapHtml(el, html) {
      if (!el) return;
      if (typeof window.uiSwapHtml === 'function') {
        window.uiSwapHtml(el, html);
      } else {
        el.innerHTML = html;
        if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(el);
      }
    }
    function getDialCode() {
      var m = document.querySelector('meta[name="clinic-dial-code"]');
      var v = m && m.getAttribute('content') ? String(m.getAttribute('content')).replace(/\D/g, '') : '';
      return v || '91';
    }
    function reportErr(err, fallback) {
      var msg = window.uiFormatFriendlyError
        ? window.uiFormatFriendlyError(err, fallback || 'Something went wrong.')
        : ((err && err.message) || fallback || 'Something went wrong.');
      if (window.uiNotify) window.uiNotify(msg, 'error');
    }

    function todayDDMMYYYY() {
      try {
        var iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        var parts = iso.split('-');
        if (parts.length === 3) return parts[2] + '/' + parts[1] + '/' + parts[0];
      } catch (e) {
        console.warn('IST date format fallback:', e);
      }
      var d = new Date();
      return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }

    function resolvePatientId() {
      var params = new URLSearchParams(window.location.search);
      var fromUrl = (params.get('patientid') || params.get('patientID') || params.get('PatientID') || '').trim();
      if (fromUrl) return fromUrl;
      var inp = document.getElementById('patientID');
      var val = (inp && inp.value || '').trim();
      if (val && !/^0+$/.test(val)) return val;
      return '';
    }

    function isUxV2() {
      if (document.body && document.body.classList.contains('ui-ux-v2')) return true;
      var params = new URLSearchParams(window.location.search);
      var q = params.get('uxv2');
      if (q === '0' || q === 'false') return false;
      if (q === '1' || q === 'true') return true;
      try {
        var ls = window.localStorage && window.localStorage.getItem('dentagram_ux_v2');
        if (ls === '0' || ls === 'false') return false;
      } catch (_e) {}
      if (document.body && document.body.getAttribute('data-ux-v2') === '0') return false;
      return true;
    }

    function promoteFullWidthTabsForUxV2() {
      if (!isUxV2()) return;
      if (document.body) document.body.classList.add('ui-ux-v2');
      var splitEl = document.getElementById('dcSplitLayout');
      var railEl = document.getElementById('dcVisitRail');
      var sec5 = document.getElementById('section5');
      if (splitEl) {
        ['section2', 'section3', 'section4'].forEach(function (sid) {
          var pane = document.getElementById(sid);
          if (!pane) return;
          if (pane.parentElement !== splitEl) {
            pane.classList.remove('active', 'show');
            pane.classList.add('d-none', 'ui-dc-split-full');
            if (sec5 && sec5.parentElement === splitEl) splitEl.insertBefore(pane, sec5);
            else splitEl.appendChild(pane);
          }
        });
        splitEl.classList.add('is-full-mode');
      }
      if (railEl) {
        railEl.classList.add('d-none');
        railEl.inert = true;
        railEl.setAttribute('aria-hidden', 'true');
      }
    }

    function demoteTabsToRailForLegacy() {
      if (isUxV2()) return;
      if (document.body) document.body.classList.remove('ui-ux-v2');
      ['2', '3', '4'].forEach(function (n) {
        var pane = document.getElementById('section' + n);
        var slot = document.getElementById('dcRailSlot' + n);
        var card = document.getElementById('dcRailCard' + n);
        if (!pane || (!slot && !card)) return;
        if (slot && pane.parentElement !== slot) {
          pane.classList.remove('d-none', 'ui-dc-split-full');
          pane.classList.add('active', 'show');
          slot.appendChild(pane);
        } else if (!slot && card && pane.parentElement !== card) {
          pane.classList.remove('d-none', 'ui-dc-split-full');
          pane.classList.add('active', 'show');
          card.appendChild(pane);
        }
      });
    }

    function syncStickyNavForTab(targetSel) {
      var bar = document.getElementById('dcStickySummaryBar');
      var peekSheet = document.getElementById('dcPeekSheet');
      var peekBtn = document.getElementById('dcStickyPeekBtn');
      var nextBtn = document.getElementById('dcStickyNextBtn');
      var billBtn = document.getElementById('dcStickyBillingBtn');
      var compBtn = document.getElementById('dcStickyCompleteBtn');
      var hideBar = targetSel === '#section6' || targetSel === '#section7';
      if (bar) bar.classList.toggle('d-none', hideBar);
      if (hideBar && peekSheet) {
        peekSheet.classList.add('d-none');
        peekSheet.inert = true;
        peekSheet.setAttribute('aria-hidden', 'true');
        if (peekBtn) {
          peekBtn.setAttribute('aria-expanded', 'false');
          peekBtn.classList.remove('is-open');
        }
      }
      if (hideBar) return;
      if (targetSel === '#section1') {
        if (nextBtn) {
          nextBtn.classList.remove('d-none');
          nextBtn.setAttribute('data-next-tab', 'tab2');
          nextBtn.innerHTML = 'Continue to Procedures <i class="fas fa-arrow-right ml-1" aria-hidden="true"></i>';
        }
        if (billBtn) {
          billBtn.classList.remove('d-none', 'btn-primary');
          billBtn.classList.add('btn-outline-secondary');
          billBtn.textContent = 'Billing';
        }
        if (compBtn) compBtn.classList.add('d-none');
      } else if (targetSel === '#section2') {
        if (nextBtn) {
          nextBtn.classList.remove('d-none');
          nextBtn.setAttribute('data-next-tab', 'tab3');
          nextBtn.innerHTML = 'Continue to Prescriptions <i class="fas fa-arrow-right ml-1" aria-hidden="true"></i>';
        }
        if (billBtn) {
          billBtn.classList.remove('d-none', 'btn-primary');
          billBtn.classList.add('btn-outline-secondary');
          billBtn.textContent = 'Billing';
        }
        if (compBtn) compBtn.classList.add('d-none');
      } else if (targetSel === '#section3') {
        if (nextBtn) nextBtn.classList.add('d-none');
        if (billBtn) {
          billBtn.classList.remove('d-none', 'btn-outline-secondary');
          billBtn.classList.add('btn-primary');
          billBtn.innerHTML = 'Continue to Billing <i class="fas fa-arrow-right ml-1" aria-hidden="true"></i>';
        }
        if (compBtn) compBtn.classList.add('d-none');
      } else if (targetSel === '#section4') {
        if (nextBtn) nextBtn.classList.add('d-none');
        if (billBtn) billBtn.classList.add('d-none');
        if (compBtn) compBtn.classList.remove('d-none');
      } else {
        if (nextBtn) nextBtn.classList.add('d-none');
        if (billBtn) {
          billBtn.classList.remove('d-none', 'btn-primary');
          billBtn.classList.add('btn-outline-secondary');
          billBtn.textContent = 'Billing';
        }
        if (compBtn) compBtn.classList.remove('d-none');
      }
    }

    function dcFlushPendingPrescriptionIfDirty() {
      var sec3 = document.getElementById('section3');
      var medEl = document.getElementById('rxMedConsult');
      var form = document.getElementById('uiAddPrescriptionForm_consult');
      if (!sec3 || !medEl || !form) return Promise.resolve('clean');
      var med = String(medEl.value || '').trim();
      if (!med) return Promise.resolve('clean');
      if (typeof window.uiEvaluateRxAllergy === 'function') {
        var hits = window.uiEvaluateRxAllergy(medEl);
        if (Array.isArray(hits) && hits.length > 0) {
          if (typeof window.uiCheckRxFormSubmit === 'function') {
            window.uiCheckRxFormSubmit(form, null);
          } else if (window.uiNotify) {
            window.uiNotify('Allergy caution for "' + med + '" — review before saving.', 'error');
          }
          medEl.focus();
          return Promise.resolve('blocked');
        }
      }
      var curPid = resolvePatientId();
      if (!curPid) return Promise.resolve('clean');
      var doseEl = document.getElementById('rxDoseConsult');
      var durEl = document.getElementById('rxDurConsult');
      var instEl = document.getElementById('rxInstConsult');
      var body = new URLSearchParams({
        patientId: curPid,
        patientID: curPid,
        medicine: med,
        dosage: String((doseEl && doseEl.value) || '').trim() || '1-0-1',
        duration: String((durEl && durEl.value) || '').trim() || '5 Days',
        instruction: String((instEl && instEl.value) || '').trim() || 'After Food'
      });
      return fetch('/dental/addprescription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'HX-Request': 'true'
        },
        credentials: 'same-origin',
        cache: 'no-store',
        body: body.toString()
      }).then(function (r) {
        if (!r.ok) throw new Error('Could not save pending prescription (HTTP ' + r.status + ').');
        return r.text();
      }).then(function (html) {
        if (html) {
          sec3.removeAttribute('data-dc-ssr-fresh');
          swapHtml(sec3, html);
          hydrateRailPane(sec3);
        }
        if (window.dentagramSync) window.dentagramSync.notify('clinical');
        if (window.uiNotify) window.uiNotify('Prescription saved.', 'success');
        return 'saved';
      }).catch(function (err) {
        reportErr(err, 'Could not save pending prescription.');
        return 'error';
      });
    }
    window.dcFlushPendingPrescriptionIfDirty = dcFlushPendingPrescriptionIfDirty;

    function getLayoutMode() {
      if (window.innerWidth >= 1200) return 'desktop';
      if (window.innerWidth >= 768) return 'tablet';
      return 'mobile';
    }

    function isEditableFocusedIn(el) {
      var ae = document.activeElement;
      return Boolean(el && ae && el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
    }

    function setRailDrawerOpen(open) {
      var railEl = document.getElementById('dcVisitRail');
      var backdrop = document.getElementById('dcVisitRailBackdrop');
      var toggleBtn = document.getElementById('dcRailToggleBtn');
      var isOpen = Boolean(open) && getLayoutMode() !== 'desktop';
      if (railEl) {
        if (isOpen) {
          railEl.classList.remove('d-none');
          showAllRailCards();
        }
        railEl.classList.toggle('is-open', isOpen);
        var hideRail = isOpen ? false : (railEl.classList.contains('d-none') || getLayoutMode() !== 'desktop');
        railEl.inert = hideRail;
        railEl.setAttribute('aria-hidden', hideRail ? 'true' : 'false');
      }
      if (backdrop) {
        backdrop.classList.toggle('is-open', isOpen);
        backdrop.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      }
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    function updateVisitRailSummary() {
      var sec2 = document.getElementById('section2');
      var sec3 = document.getElementById('section3');
      var sec4 = document.getElementById('section4');
      var procCount = sec2 ? sec2.querySelectorAll('.js-proc-edit').length : 0;
      var rxCount = sec3 ? sec3.querySelectorAll('.js-rx-delete').length : 0;
      var unbilledCount = sec4 ? sec4.querySelectorAll('.js-unbilled-proc-cb:not(:disabled)').length : 0;

      var procBadge = document.getElementById('dcRailProcCount');
      if (procBadge) procBadge.textContent = String(procCount);
      var rxBadge = document.getElementById('dcRailRxCount');
      if (rxBadge) rxBadge.textContent = String(rxCount);

      var toggleBadge = document.getElementById('dcRailToggleBadge');
      if (toggleBadge) {
        var totalItems = procCount + rxCount;
        toggleBadge.textContent = String(totalItems);
        toggleBadge.classList.toggle('d-none', totalItems === 0);
      }

      var dueText = '';
      if (sec4) {
        var dueBadge = sec4.querySelector('[data-billing-badges] .badge-warning, [data-billing-badges] .badge-secondary');
        if (dueBadge) {
          dueText = String(dueBadge.textContent || '').replace(/^Balance Due:\s*/i, 'Due ').trim();
        }
      }
      var billBadge = document.getElementById('dcRailBillSummary');
      if (billBadge) {
        billBadge.textContent = dueText || (unbilledCount > 0 ? (unbilledCount + ' unbilled') : 'Pending');
      }
      var sumEl = document.getElementById('dcRailSummaryText');
      if (sumEl) {
        var parts = [];
        if (procCount > 0) parts.push(procCount + (procCount === 1 ? ' proc' : ' procs'));
        if (unbilledCount > 0) parts.push(unbilledCount + ' unbilled');
        if (rxCount > 0) parts.push(rxCount + (rxCount === 1 ? ' prescription' : ' prescriptions'));
        if (dueText) parts.push(dueText);
        sumEl.textContent = parts.length ? parts.join(' \u00B7 ') : 'Ready to bill';
      }

      var tabProcBadge = document.getElementById('dcTabProcCount');
      if (tabProcBadge) {
        tabProcBadge.textContent = String(procCount);
        tabProcBadge.classList.toggle('d-none', procCount === 0);
      }
      var tabRxBadge = document.getElementById('dcTabRxCount');
      if (tabRxBadge) {
        tabRxBadge.textContent = String(rxCount);
        tabRxBadge.classList.toggle('d-none', rxCount === 0);
      }
      var tabBillBadge = document.getElementById('dcTabBillBadge');
      if (tabBillBadge) {
        var tabBillTxt = dueText || (unbilledCount > 0 ? (unbilledCount + ' unbilled') : '');
        tabBillBadge.textContent = tabBillTxt;
        tabBillBadge.classList.toggle('d-none', !tabBillTxt);
      }

      var procRows = sec2 ? qsa('tbody tr[data-proc-id]', sec2) : [];
      var procTotal = 0;
      var peekRowsHtml = '';
      procRows.forEach(function (tr) {
        var editBtn = tr.querySelector('.js-proc-edit');
        var tNum = (editBtn && editBtn.getAttribute('data-teeth')) || '';
        var pName = (editBtn && editBtn.getAttribute('data-name')) || '';
        var pCost = Number((editBtn && editBtn.getAttribute('data-cost')) || 0);
        var pDisc = Number((editBtn && editBtn.getAttribute('data-discount')) || 0);
        var net = Math.max(0, pCost - pDisc);
        procTotal += net;
        var netFmt = (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function')
          ? window.dentagramCurrency.formatMoney(net)
          : (((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '\u20B9') + net.toLocaleString('en-IN'));
        peekRowsHtml += '<div class="ui-dc-peek-row"><span><strong>' + (tNum ? ('#' + esc(tNum) + ' ') : '') + '</strong>' + esc(pName) + '</span><strong class="tabular-nums">' + esc(netFmt) + '</strong></div>';
      });
      var fmtMoneyLocal = function (val) {
        var n = Number(val || 0);
        return (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function')
          ? window.dentagramCurrency.formatMoney(n)
          : (((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '\u20B9') + n.toLocaleString('en-IN'));
      };
      var totalFmt = fmtMoneyLocal(procTotal);
      var finPlanEl = document.getElementById('dcFinPlanTotal');
      var finBilledEl = document.getElementById('dcFinBilled');
      var finPaidEl = document.getElementById('dcFinPaid');
      var finPendingEl = document.getElementById('dcFinPending');
      if (finPlanEl) finPlanEl.textContent = fmtMoneyLocal(procTotal);
      if (sec4 && (finBilledEl || finPaidEl || finPendingEl)) {
        var bTotal = 0, bPaid = 0, bDue = 0;
        var badgeHost = sec4.querySelector('[data-billing-badges]');
        var badgeTxt = badgeHost ? String(badgeHost.textContent || '') : '';
        var mB = badgeTxt.match(/(?:Billed|Total)\s*[:\s]*[^\d]*([\d,]+(?:\.\d+)?)/i);
        var mP = badgeTxt.match(/Paid\s*[:\s]*[^\d]*([\d,]+(?:\.\d+)?)/i);
        var mD = badgeTxt.match(/(?:Balance\s*Due|Due|Pending)\s*[:\s]*[^\d]*([\d,]+(?:\.\d+)?)/i);
        if (mB) bTotal = Number(mB[1].replace(/,/g, '')) || 0;
        if (mP) bPaid = Number(mP[1].replace(/,/g, '')) || 0;
        if (mD) bDue = Number(mD[1].replace(/,/g, '')) || 0;
        else if (bTotal > 0) bDue = Math.max(0, bTotal - bPaid);
        if (finBilledEl) finBilledEl.textContent = fmtMoneyLocal(bTotal);
        if (finPaidEl) finPaidEl.textContent = fmtMoneyLocal(bPaid);
        if (finPendingEl) finPendingEl.textContent = fmtMoneyLocal(bDue);
      }
      var stickyTxt = document.getElementById('dcStickySummaryText');
      if (stickyTxt) {
        var sParts = [procCount + (procCount === 1 ? ' procedure' : ' procedures')];
        if (procTotal > 0) sParts.push('Total ' + totalFmt);
        if (dueText) sParts.push(dueText);
        else if (unbilledCount > 0) sParts.push(unbilledCount + ' unbilled');
        stickyTxt.textContent = sParts.join(' \u00B7 ');
      }
      var peekBody = document.getElementById('dcPeekBody');
      if (peekBody) {
        var peekHtml = peekRowsHtml
          ? (peekRowsHtml + '<div class="ui-dc-peek-total"><span>Procedures Subtotal</span><strong class="tabular-nums">' + esc(totalFmt) + '</strong></div>')
          : '<div class="small text-muted py-2">No procedures added yet. Select teeth on the odontogram or open the Procedures tab.</div>';
        swapHtml(peekBody, peekHtml);
      }
    }

    function bindProcedureCatalogAutofill(nameInp, dl, costInp) {
      if (!nameInp || !dl || nameInp.dataset.dcCatalogBound) return;
      nameInp.dataset.dcCatalogBound = '1';
      function syncCostFromCatalog() {
        var cInp = costInp || (nameInp.form ? nameInp.form.querySelector('#procCost') : document.getElementById('procCost'));
        var uSel = nameInp.form ? nameInp.form.querySelector('#procBillingUnit') : document.getElementById('procBillingUnit');
        var hInp = nameInp.form ? nameInp.form.querySelector('#procHsnSac') : document.getElementById('procHsnSac');
        var gInp = nameInp.form ? nameInp.form.querySelector('#procGstRate') : document.getElementById('procGstRate');
        if (!cInp) return;
        var val = String(nameInp.value || '').trim().toLowerCase();
        if (!val) return;
        var match = qsa('option', dl).find(function (o) {
          return String(o.value || '').trim().toLowerCase() === val;
        });
        if (!match) return;
        var rawCost = String(match.getAttribute('data-cost') || '').replace(/[^\d.]/g, '');
        var bUnit = String(match.getAttribute('data-billing-unit') || 'tooth').toLowerCase();
        var hsn = String(match.getAttribute('data-hsn-sac') || '');
        var gst = String(match.getAttribute('data-gst-rate') || '');
        if (uSel && bUnit) uSel.value = bUnit;
        if (hInp && hsn) hInp.value = hsn;
        if (gInp && gst !== '') gInp.value = gst;
        if (cInp.value && cInp.dataset.dcAutoFilled !== '1') return;
        if (rawCost) {
          var tInp = nameInp.form ? nameInp.form.querySelector('#procTooth') : document.getElementById('procTooth');
          var tc = tInp ? String(tInp.value || '').split(/[,\s]+/).filter(Boolean).length : 1;
          var unitNum = Number(rawCost);
          cInp.value = (bUnit === 'tooth' && tc > 1 && Number.isFinite(unitNum))
            ? String(Math.round(unitNum * tc * 100) / 100)
            : rawCost;
          cInp.dataset.dcAutoFilled = '1';
        }
      }
      nameInp.addEventListener('input', syncCostFromCatalog);
      nameInp.addEventListener('change', syncCostFromCatalog);
      var cEl = costInp || (nameInp.form ? nameInp.form.querySelector('#procCost') : document.getElementById('procCost'));
      if (cEl && !cEl.dataset.dcManualBound) {
        cEl.dataset.dcManualBound = '1';
        cEl.addEventListener('input', function () { cEl.dataset.dcAutoFilled = ''; });
      }
    }

    function hydrateProcedureCatalog() {
      var dl = document.getElementById('dcProcCatalog');
      var nameInp = document.getElementById('procName');
      var costInp = document.getElementById('procCost');
      if (!dl || !nameInp) return;
      bindProcedureCatalogAutofill(nameInp, dl, costInp);
      function fill(list) {
        if (!Array.isArray(list) || !list.length) return;
        dl.innerHTML = list.map(function (pr) {
          var costNum = String(pr.cost || '').replace(/[^\d.]/g, '');
          var bUnit = String(pr.billingUnit || pr.billing_unit || 'tooth').toLowerCase();
          var hsn = String(pr.hsnSac || pr.hsn_sac || '999312');
          var gst = pr.gstRate !== undefined && pr.gstRate !== null && pr.gstRate !== '' ? String(pr.gstRate) : '';
          return '<option value="' + esc(pr.name) + '" data-cost="' + esc(costNum) + '" data-billing-unit="' + esc(bUnit) + '" data-hsn-sac="' + esc(hsn) + '" data-gst-rate="' + esc(gst) + '">' + esc(pr.name) + (pr.cost ? ' (' + esc(pr.cost) + ' / ' + esc(bUnit) + ')' : '') + '</option>';
        }).join('');
        bindProcedureCatalogAutofill(nameInp, dl, costInp);
      }
      var pid = resolvePatientId();
      if (!pid) return;
      fetch('/api/patients/' + encodeURIComponent(pid) + '/summary?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load procedure catalog (HTTP ' + r.status + ').');
          return r.json();
        })
        .then(function (d) {
          if (d && Array.isArray(d.proceduresMasterList)) fill(d.proceduresMasterList);
        })
        .catch(function (err) {
          reportErr(err, 'Could not load procedure catalog.');
        });
    }

    function enhanceBillingWithWasm() {
      var sec4 = document.getElementById('section4');
      if (!sec4) return;
      var billForm = sec4.querySelector('form[hx-post="/patient/savebill"]');
      if (billForm) billForm.setAttribute('novalidate', '');
      var rows = qsa('tbody tr[data-cost]', sec4);
      var oldPill = document.getElementById('dcWasmBillingSummary');
      if (oldPill) oldPill.remove();
      if (!rows.length || !window.pulseWasm || typeof window.pulseWasm.batchInvoiceTotals !== 'function') return;

      var items = rows.map(function (tr) {
        var cost = Number(tr.getAttribute('data-cost') || 0) || 0;
        var net = Number(tr.getAttribute('data-total') || cost) || 0;
        return { cost: cost, discount: Math.max(0, cost - net) };
      });
      var sum = window.pulseWasm.batchInvoiceTotals(items);
      var badgeHost = sec4.querySelector('[data-billing-badges]');
      var hdr = badgeHost || sec4.querySelector('.d-flex');
      if (hdr && sum) {
        if (!badgeHost) {
          hdr.classList.add('flex-wrap');
          if (!hdr.style.gap) hdr.style.gap = '8px';
        }
        var pill = document.createElement('span');
        pill.id = 'dcWasmBillingSummary';
        pill.className = 'badge badge-pill badge-info tabular-nums';
        var netFmt = (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function')
          ? window.dentagramCurrency.formatMoney(sum.net || 0)
          : (((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '₹') + Number(sum.net || 0).toLocaleString('en-IN'));
        pill.textContent = sum.count + (sum.count === 1 ? ' item' : ' items') + ' · Net ' + netFmt;
        hdr.appendChild(pill);
      }
    }

    function hydrateConsultationHeader(pid) {
      var cDate = document.getElementById('consultationDate');
      var cId = document.getElementById('consultationID');
      if (cDate && !cDate.value) cDate.value = todayDDMMYYYY();
      if (cId && !cId.value) cId.value = String(Date.now()).slice(-7);

      var chartHref = '/patient/detail?patientid=' + encodeURIComponent(pid);
      var labHref = '/lab?patientId=' + encodeURIComponent(pid);
      var backLink = document.getElementById('dcBackToChart');
      var nameLink = document.getElementById('dcPatientNameLink');
      var labLink = document.getElementById('dcLabOrderLink');
      if (backLink) backLink.href = chartHref;
      if (nameLink) nameLink.href = chartHref;
      if (labLink) labLink.href = labHref;

      Promise.all([
        fetch('/api/patients?q=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : { patients: [] }; }).catch(function () { return { patients: [] }; }),
        fetch('/patient/getmedicalconditionlist?patientID=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
      ]).then(function (pair) {
        var res = pair[0];
        var conds = Array.isArray(pair[1]) ? pair[1] : [];
        var p = ((res && res.patients) || []).find(function (pt) { return String(pt.id) === String(pid); }) || null;
        var resolveP = p
          ? Promise.resolve(p)
          : fetch('/patient/editotherinformation?patientID=' + encodeURIComponent(pid) + '&format=json', { headers: { 'Accept': 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (d) { return (d && d.patient) || null; })
              .catch(function () { return null; });
        return resolveP.then(function (resolvedPatient) {
          p = resolvedPatient;
          if (p) {
            currentPatient = p;
            window.__DC_CURRENT_PATIENT__ = p;
            var av = document.getElementById('dcPatientAvatar');
            if (av) av.textContent = ((p.avatar || (p.firstName || 'P')[0] || 'P')).toUpperCase();
            var fnEl = document.getElementById('PatientFirstName');
            var lnEl = document.getElementById('PatientLastName');
            var fnumEl = document.getElementById('PatientFileNumber');
            var fnText = ((p.title ? String(p.title).trim() + ' ' : '') + String(p.firstName || '').trim()).trim();
            var lnText = String(p.lastName || '').trim();
            if (fnEl && lnEl && fnText && lnText && fnEl.nextSibling === lnEl) {
              fnEl.textContent = fnText + ' ';
              lnEl.textContent = lnText;
            } else {
              if (fnEl) fnEl.textContent = fnText;
              if (lnEl) lnEl.textContent = lnText;
            }
            if (fnumEl) fnumEl.textContent = p.fileNumber ? (' · #' + p.fileNumber) : '';
            var mobEl = document.getElementById('dcHeaderMobile');
            if (mobEl) mobEl.textContent = p.mobile || '--';
            var addedEl = document.getElementById('dcHeaderAdded');
            if (addedEl) {
              var rawAdded = String(p.addedDate || '').trim();
              var dm = rawAdded.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
              if (dm) {
                var mn = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(dm[2], 10) - 1] || dm[2];
                addedEl.textContent = String(parseInt(dm[1], 10)).padStart(2, '0') + ' ' + mn + ' ' + dm[3];
              } else {
                addedEl.textContent = rawAdded || '--';
              }
            }
          }
          var banner = document.getElementById('dcHeaderAllergyBanner');
          function refreshHeaderVitals() {
            fetch('/patient/addpatientvitals1?patientID=' + encodeURIComponent(pid) + '&format=json&_ts=' + Date.now(), {
              headers: { 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store'
            }).then(function (r) { return r.ok ? r.json() : null; }).then(function (vd) {
              var latest = vd && Array.isArray(vd.items) ? vd.items[0] : null;
              var setChip = function (id, label, val, isAlert) {
                var el = document.getElementById(id);
                if (!el) return;
                el.textContent = label + ': ' + (val ? val : '\u2014');
                el.classList.toggle('is-alert', Boolean(isAlert));
                el.classList.toggle('text-muted', !val);
              };
              if (!latest) return;
              var bpStr = String(latest.bp || '');
              var bm = bpStr.match(/^(\d+)\s*\/\s*(\d+)/);
              var bpAlert = Boolean(bm && (Number(bm[1]) > 140 || Number(bm[2]) > 90));
              var rbsNum = Number(String(latest.rbs || '').replace(/[^\d.]/g, ''));
              var rbsAlert = Number.isFinite(rbsNum) && rbsNum > 200;
              setChip('dcVitalBp', 'BP', bpStr ? (bpStr + (bpAlert ? ' !' : '')) : '', bpAlert);
              setChip('dcVitalRbs', 'RBS', latest.rbs ? (latest.rbs + ' mg/dL' + (rbsAlert ? ' !' : '')) : '', rbsAlert);
              setChip('dcVitalSpo2', 'SpO2', latest.spo2 ? (latest.spo2 + '%') : '', false);
              setChip('dcVitalPulse', 'Pulse', latest.pulse ? (latest.pulse + ' bpm') : '', false);
              setChip('dcVitalWeight', 'Wt', latest.weight ? (latest.weight + ' kg') : '', false);
              var rxWs = document.querySelector('.ui-rx-workspace');
              if (rxWs && latest.weight) {
                var wtClean = String(latest.weight).replace(/[^\d.]/g, '');
                rxWs.setAttribute('data-patient-weight', wtClean);
                var pedBtn = rxWs.querySelector('.js-rx-ped-helper');
                if (pedBtn) pedBtn.setAttribute('data-patient-weight', wtClean);
              }
            }).catch(function () {});
          }
          refreshHeaderVitals();
          window.dcRefreshHeaderVitals = refreshHeaderVitals;
          if (banner) {
            var names = [];
            var seen = Object.create(null);
            function pushAlert(raw) {
              var clean = String(raw || '').trim();
              if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
              var key = clean.toLowerCase();
              if (seen[key]) return;
              var base = key.replace(/\s+allergy$/i, '').trim();
              for (var i = 0; i < names.length; i++) {
                if (names[i].toLowerCase().replace(/\s+allergy$/i, '').trim() === base) {
                  if (/\ballergy$/i.test(clean) && !/\ballergy$/i.test(names[i])) {
                    seen[key] = true;
                    names[i] = clean;
                  }
                  return;
                }
              }
              seen[key] = true;
              names.push(clean);
            }
            function addAlertField(val) {
              if (!val) return;
              if (Array.isArray(val)) {
                val.forEach(function (item) {
                  if (item && typeof item === 'object') pushAlert(item.name || item.label || item.title || '');
                  else pushAlert(item);
                });
                return;
              }
              var s = String(val).trim();
              if (!s || /^(none|nil|n\/a|na|no known allergies)$/i.test(s)) return;
              if (s.charAt(0) === '[') {
                try {
                  var parsed = JSON.parse(s);
                  if (Array.isArray(parsed)) {
                    addAlertField(parsed);
                    return;
                  }
                } catch (e) {
                  s = s.replace(/^\[|\]$/g, '').replace(/"/g, '');
                }
              }
              s.split(/[,;\n]+/).forEach(pushAlert);
            }
            conds.forEach(function (c) { if (c && c.name) pushAlert(c.name); });
            [p && p.allergies, p && p.medicalAlerts, p && p.medicalHistory, p && p.medicalConditions].forEach(addAlertField);
            if (!names.length) {
              banner.className = 'ui-alert-pill-clear';
              banner.removeAttribute('data-rx-allergies');
              banner.innerHTML = '<i class="fas fa-shield-alt" aria-hidden="true"></i> No known allergies';
            } else {
              var hasCrit = conds.some(function (c) { return /high|critical|severe/i.test(String(c.alertLevel || '')); })
                || names.some(function (n) { return /penicillin|warfarin|anticoagulant|bleeding|anaphyl/i.test(String(n)); });
              banner.className = hasCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high';
              banner.setAttribute('data-rx-allergies', JSON.stringify(names));
              banner.innerHTML = '<i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ' + esc(names.join(', '));
            }
          }
        });
      });
    }

    var dcActiveDialogReload = null;
    var dcModalDelegated = false;

    function ensureDcModalDelegation() {
      if (dcModalDelegated) return;
      var bodyEl = document.getElementById('dcClinicalModalBody');
      if (!bodyEl) return;
      dcModalDelegated = true;
      bodyEl.addEventListener('click', function (e) {
        var delBtn = e.target && e.target.closest ? e.target.closest('.js-arch-note-delete') : null;
        if (!delBtn || delBtn.disabled) return;
        var noteId = delBtn.getAttribute('data-note-id') || '';
        var arch = delBtn.getAttribute('data-arch') || '';
        var cid = delBtn.getAttribute('data-consultation-id') || '';
        var pid = delBtn.getAttribute('data-patient-id') || resolvePatientId();
        if (!noteId) return;
        var runDel = function () {
          delBtn.disabled = true;
          fetch('/dental/deletearchnote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: noteId, patientId: pid, arch: arch, consultationId: cid })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
          }).then(function (res) {
            if (!res.ok || (res.data && res.data.ok === false)) {
              throw new Error((res.data && res.data.error) || 'Could not delete arch note.');
            }
            var msg = (res.data && res.data.message) || ((arch || 'Arch') + ' note deleted.');
            if (window.dentagramSync) window.dentagramSync.notify('clinical');
            if (typeof dcActiveDialogReload === 'function') dcActiveDialogReload(msg);
          }).catch(function (err) {
            var emsg = (err && err.message) || 'Could not delete arch note.';
            var fb = bodyEl.querySelector('.ui-clinical-feedback');
            if (fb) {
              fb.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
              fb.textContent = emsg;
            } else if (window.uiNotify) {
              window.uiNotify(emsg, 'error');
            }
            if (document.contains(delBtn)) delBtn.disabled = false;
          });
        };
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({
            title: 'Delete ' + (arch || 'Arch') + ' Note',
            message: 'Permanently delete this saved arch note?',
            confirmLabel: 'Delete',
            danger: true
          }).then(function (ok) { if (ok) runDel(); });
        } else {
          runDel();
        }
      });
    }

    function openClinicalDialog(title, url, opener, prefillTeeth) {
      ensureDcModalDelegation();
      var titleEl = document.getElementById('dcClinicalModalTitle');
      var bodyEl = document.getElementById('dcClinicalModalBody');
      if (titleEl) titleEl.textContent = title;
      if (bodyEl) bodyEl.innerHTML = '<div class="p-3 text-muted small">Loading...</div>';
      if (window.uiOpenModal) window.uiOpenModal('#dcClinicalModal', opener);

      function loadDialogBody(savedMessage) {
        fetch(url + (url.indexOf('?') !== -1 ? '&' : '?') + '_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            if (!bodyEl) return;
            swapHtml(bodyEl, html);
            if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
              window.dentagramFileUploader.initAll(bodyEl);
            }
            if (prefillTeeth) {
              var tInput = bodyEl.querySelector('input[name="teeth"]');
              if (tInput && !tInput.value.trim()) tInput.value = prefillTeeth;
            }
            if (savedMessage) {
              var fb = bodyEl.querySelector('.ui-clinical-feedback');
              if (fb) {
                fb.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
                fb.textContent = savedMessage;
              }
            }
            var form = bodyEl.querySelector('form');
            if (form) {
              form.addEventListener('ui:clinical-saved', function (ev) {
                var activePid = resolvePatientId();
                if (activePid) hydrateConsultationHeader(activePid);
                ['section2', 'section3', 'section4'].forEach(function (sid) {
                  var pane = document.getElementById(sid);
                  if (pane) pane.removeAttribute('data-dc-ssr-fresh');
                });
                var rxTab = document.getElementById('tab3');
                if (rxTab && rxTab.classList.contains('active')) activateTab(rxTab);
                loadDialogBody((ev && ev.detail && ev.detail.message) || 'Saved to clinic record.');
              });
            }
          }).catch(function () {
            if (bodyEl) bodyEl.innerHTML = '<div class="alert alert-danger m-0">Unable to load clinical dialog.</div>';
          });
      }
      dcActiveDialogReload = loadDialogBody;
      loadDialogBody('');
    }
    window.dcOpenClinicalDialog = openClinicalDialog;

    function hydrateRailPane(target) {
      if (!target) return;
      if (window.htmx) window.htmx.process(target);
      if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
        window.dentagramFileUploader.initAll(target);
      }
      if (target.id === 'section2') hydrateProcedureCatalog();
      if (target.id === 'section4') {
        enhanceBillingWithWasm();
        if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(target);
      }
      if (target.id === 'section7') {
        var xrayForm = target.querySelector('form');
        if (xrayForm) {
          xrayForm.addEventListener('ui:clinical-saved', function () {
            var t7 = document.getElementById('tab7');
            if (t7) activateTab(t7);
          });
        }
        var fInp = target.querySelector('.ui-dropzone-input, input[type="file"]');
        if (fInp && !fInp.dataset.dcTitleFillBound) {
          fInp.dataset.dcTitleFillBound = '1';
          fInp.addEventListener('change', function () {
            var f = fInp.files && fInp.files[0];
            var titleInp = target.querySelector('#fileTitle, input[name="title"]');
            if (f && titleInp && !String(titleInp.value || '').trim()) {
              titleInp.value = String(f.name || '').replace(/\.[^.]+$/, '').slice(0, 120);
            }
          });
        }
      }
      updateVisitRailSummary();
    }

    function preloadVisitRail() {
      var pid = resolvePatientId();
      if (!pid) return;
      var items = [
        { sel: '#section2', url: '/dental/procedures' },
        { sel: '#section3', url: '/dental/prescriptionremedies' },
        { sel: '#section4', url: '/dental/billing' }
      ];
      items.forEach(function (item) {
        var pane = document.querySelector(item.sel);
        if (!pane) return;
        if (pane.innerHTML.trim()) {
          if (item.sel === '#section2') hydrateProcedureCatalog();
          if (item.sel === '#section4') {
            enhanceBillingWithWasm();
            if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(pane);
          }
          updateVisitRailSummary();
          return;
        }
        fetch(item.url + '?patientid=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not load ' + item.sel + ' (HTTP ' + r.status + ').');
            return r.text();
          })
          .then(function (html) {
            if (!html || isEditableFocusedIn(pane) || pane.innerHTML.trim()) return;
            swapHtml(pane, html);
            hydrateRailPane(pane);
          }).catch(function (err) {
            reportErr(err, 'Could not preload consultation rail.');
          });
      });
    }

    function showAllRailCards() {
      ['2', '3', '4'].forEach(function (n) {
        var card = document.getElementById('dcRailCard' + n);
        if (card) card.classList.remove('d-none');
        var pane = document.getElementById('section' + n);
        if (pane) {
          pane.classList.remove('d-none');
          pane.classList.add('active', 'show');
        }
      });
    }

    function focusRailCard(targetSel) {
      var num = targetSel.replace('#section', '');
      var card = document.getElementById('dcRailCard' + num);
      if (card) {
        card.open = true;
        if (typeof card.scrollIntoView === 'function') card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    function activateTab(tabEl) {
      if (!tabEl) return;
      var targetSel = tabEl.getAttribute('href');
      var url = tabEl.getAttribute('data-dc-url');
      var pid = resolvePatientId();
      var mode = getLayoutMode();
      var isRailTab = targetSel === '#section2' || targetSel === '#section3' || targetSel === '#section4';
      var isChartTab = targetSel === '#section1';
      var isFullTab = targetSel === '#section5' || targetSel === '#section6' || targetSel === '#section7';

      qsa('.tsTabs', document.getElementById('tabs1')).forEach(function (t) {
        var on = t === tabEl;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      var splitEl = document.getElementById('dcSplitLayout');
      var wsCard = document.querySelector('.ui-dc-workspace-card');
      var railEl = document.getElementById('dcVisitRail');
      var chartPane = document.getElementById('section1');

      if (isUxV2()) {
        promoteFullWidthTabsForUxV2();
        if (splitEl) splitEl.classList.add('is-full-mode');
        if (wsCard) wsCard.classList.add('is-full-mode');
        if (railEl) {
        railEl.classList.add('d-none');
        railEl.inert = true;
        railEl.setAttribute('aria-hidden', 'true');
      }
        ['#section1', '#section2', '#section3', '#section4', '#section5', '#section6', '#section7'].forEach(function (sel) {
          var pane = document.querySelector(sel);
          if (!pane) return;
          var show = sel === targetSel;
          pane.classList.toggle('active', show);
          pane.classList.toggle('show', show);
          pane.classList.toggle('d-none', !show);
        });
        syncStickyNavForTab(targetSel);
      } else if (mode === 'desktop' && splitEl && railEl) {
        demoteTabsToRailForLegacy();
        setRailDrawerOpen(false);
        splitEl.classList.toggle('is-full-mode', isFullTab);
        if (wsCard) wsCard.classList.toggle('is-full-mode', isFullTab);
        if (chartPane) {
          var showChart = isChartTab || isRailTab;
          chartPane.classList.toggle('active', showChart);
          chartPane.classList.toggle('show', showChart);
          chartPane.classList.toggle('d-none', !showChart);
        }
        railEl.classList.toggle('d-none', isFullTab);
        if (!isFullTab) {
          showAllRailCards();
          if (isRailTab) {
            railEl.dataset.activePane = targetSel;
            focusRailCard(targetSel);
          }
        }
        ['#section5', '#section6', '#section7'].forEach(function (sel) {
          var pane = document.querySelector(sel);
          if (!pane) return;
          var show = sel === targetSel;
          pane.classList.toggle('active', show);
          pane.classList.toggle('show', show);
          pane.classList.toggle('d-none', !show);
        });
      } else if (splitEl && railEl) {
        splitEl.classList.remove('is-full-mode');
        if (wsCard) wsCard.classList.remove('is-full-mode');
        if (chartPane) {
          var showChartTab = isChartTab || isRailTab;
          chartPane.classList.toggle('active', showChartTab);
          chartPane.classList.toggle('show', showChartTab);
          chartPane.classList.toggle('d-none', !showChartTab);
        }
        railEl.classList.toggle('d-none', isFullTab);
        if (!isFullTab) {
          showAllRailCards();
          if (isRailTab) {
            railEl.dataset.activePane = targetSel;
            setRailDrawerOpen(true);
            focusRailCard(targetSel);
          } else {
            setRailDrawerOpen(false);
          }
        } else {
          setRailDrawerOpen(false);
        }
        ['#section5', '#section6', '#section7'].forEach(function (sel) {
          var pane = document.querySelector(sel);
          if (!pane) return;
          var show = sel === targetSel;
          pane.classList.toggle('active', show);
          pane.classList.toggle('show', show);
          pane.classList.toggle('d-none', !show);
        });
      }

      if (url && targetSel && pid) {
        var existingTarget = document.querySelector(targetSel);
        var isStaticFirstSwitch = existingTarget && existingTarget.getAttribute('data-dc-ssr-fresh') === '1' && (targetSel === '#section2' || targetSel === '#section3' || targetSel === '#section4');
        if (isStaticFirstSwitch) {
          existingTarget.removeAttribute('data-dc-ssr-fresh');
          if (targetSel === '#section2') hydrateProcedureCatalog();
          if (targetSel === '#section4') {
            enhanceBillingWithWasm();
            if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(existingTarget);
          }
          updateVisitRailSummary();
          return Promise.resolve(true);
        }
        return fetch(url + '?patientid=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not load section (HTTP ' + r.status + ').');
            return r.text();
          })
          .then(function (html) {
            var target = document.querySelector(targetSel);
            if (target) {
              if (isEditableFocusedIn(target)) return true;
              swapHtml(target, html);
              hydrateRailPane(target);
            }
            return true;
          }).catch(function (err) {
            reportErr(err, 'Could not load consultation section.');
            return false;
          });
      } else if (targetSel === '#section2') {
        hydrateProcedureCatalog();
      } else if (targetSel === '#section4') {
        enhanceBillingWithWasm();
        updateVisitRailSummary();
      }
      return Promise.resolve(true);
    }

    function syncRailResponsiveLayout() {
      var activeTab = document.querySelector('#tabs1 .tsTabs.active') || document.getElementById('tab1');
      if (!activeTab) return;
      if (isUxV2()) {
        promoteFullWidthTabsForUxV2();
        syncStickyNavForTab(activeTab.getAttribute('href') || '#section1');
        preloadVisitRail();
        return;
      }
      demoteTabsToRailForLegacy();
      var targetSel = activeTab.getAttribute('href') || '#section1';
      var isFullTab = targetSel === '#section5' || targetSel === '#section6' || targetSel === '#section7';
      var mode = getLayoutMode();
      var splitEl = document.getElementById('dcSplitLayout');
      var wsCard = document.querySelector('.ui-dc-workspace-card');
      var railEl = document.getElementById('dcVisitRail');
      var chartPane = document.getElementById('section1');

      if (mode === 'desktop') {
        setRailDrawerOpen(false);
        if (splitEl) splitEl.classList.toggle('is-full-mode', isFullTab);
        if (wsCard) wsCard.classList.toggle('is-full-mode', isFullTab);
        if (chartPane) chartPane.classList.toggle('d-none', isFullTab);
        if (railEl) {
          railEl.classList.toggle('d-none', isFullTab);
          railEl.inert = isFullTab;
          railEl.setAttribute('aria-hidden', isFullTab ? 'true' : 'false');
        }
        if (!isFullTab) showAllRailCards();
        preloadVisitRail();
      } else {
        if (splitEl) splitEl.classList.remove('is-full-mode');
        if (wsCard) wsCard.classList.remove('is-full-mode');
        if (chartPane) chartPane.classList.toggle('d-none', isFullTab);
        if (railEl) {
          railEl.classList.toggle('d-none', isFullTab);
          var railClosed = isFullTab || !railEl.classList.contains('is-open');
          railEl.inert = railClosed;
          railEl.setAttribute('aria-hidden', railClosed ? 'true' : 'false');
        }
        if (!isFullTab) showAllRailCards();
        preloadVisitRail();
      }
    }

    document.addEventListener('click', function (ev) {
      var fuChip = ev.target && ev.target.closest ? ev.target.closest('.js-dc-fu-preset') : null;
      if (fuChip) {
        var fInp = document.getElementById('followDate');
        if (fInp) {
          var istIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          var parts = istIso.split('-').map(Number);
          var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
          var dAdd = Number(fuChip.getAttribute('data-fu-days') || 0);
          var mAdd = Number(fuChip.getAttribute('data-fu-months') || 0);
          if (dAdd) dt.setUTCDate(dt.getUTCDate() + dAdd);
          if (mAdd) dt.setUTCMonth(dt.getUTCMonth() + mAdd);
          fInp.value = String(dt.getUTCDate()).padStart(2, '0') + '/' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '/' + dt.getUTCFullYear();
          fInp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return;
      }
      var procChip = ev.target && ev.target.closest ? ev.target.closest('.js-proc-quick-chip') : null;
      if (procChip) {
        var pNameInp = document.getElementById('procName');
        var pCostInp = document.getElementById('procCost');
        var pToothInp = document.getElementById('procTooth');
        var pUnitSel = document.getElementById('procBillingUnit');
        if (pNameInp) pNameInp.value = procChip.getAttribute('data-proc-name') || '';
        var bUnit = String(procChip.getAttribute('data-billing-unit') || 'tooth').toLowerCase();
        if (pUnitSel) pUnitSel.value = bUnit;
        if (pToothInp && !pToothInp.value) {
          var selTeeth = qsa('#desktopDentalChart .tooth[aria-pressed="true"], #desktopPediatricChart .tooth[aria-pressed="true"], #desktopBothDentalChart .tooth[aria-pressed="true"]')
            .map(function (el) { return el.getAttribute('data-tooth') || ''; })
            .filter(Boolean);
          if (selTeeth.length) pToothInp.value = Array.from(new Set(selTeeth)).join(',');
        }
        if (pCostInp) {
          var unitCost = Number(String(procChip.getAttribute('data-proc-cost') || '').replace(/[^\d.]/g, ''));
          var tc = pToothInp ? pToothInp.value.split(/[,\s]+/).filter(Boolean).length : 0;
          if (Number.isFinite(unitCost) && unitCost >= 0 && bUnit === 'tooth' && tc > 1) {
            pCostInp.value = String(Math.round(unitCost * tc * 100) / 100);
          } else {
            pCostInp.value = procChip.getAttribute('data-proc-cost') || '';
          }
        }
        if (pNameInp) pNameInp.focus();
      }
    });

    document.addEventListener('DOMContentLoaded', function () {
      var workspace = document.getElementById('dcWorkspace');
      if (!workspace) return;
      var pid = resolvePatientId();
      if (!pid) {
        workspace.classList.add('d-none');
        var emp = document.getElementById('dcEmptyState');
        if (emp) {
          emp.classList.remove('d-none');
          emp.innerHTML =
            '<div class="ui-empty-state" role="status">' +
              '<p class="ui-empty-state-title">Select a patient before starting chairside charting</p>' +
              '<p class="ui-empty-state-desc">Open Patient Search or register a patient first to launch Dental Consultation.</p>' +
              '<div class="ui-empty-state-actions">' +
                '<a href="/home/search" class="btn btn-sm btn-primary">Open Patient Search</a>' +
                '<button type="button" class="btn btn-sm btn-outline-secondary" data-ui-action="new-patient">Register Patient</button>' +
              '</div>' +
            '</div>';
        }
        return;
      }

      hydrateConsultationHeader(pid);
      ['section2', 'section3', 'section4'].forEach(function (sid) {
        var el = document.getElementById(sid);
        if (el && el.children.length > 0) el.setAttribute('data-dc-ssr-fresh', '1');
      });
      function wireRepeatLastRxButton() {
        // Canonical "Copy Last Prescription" is rendered server-side in lib/views/dental.js
      }

      // Doctor-specific Quick Apply Kit Builder (inline inside Prescriptions workspace)
      function buildKitMedRowHtml(m) {
        var med = (m && m.medicine) || '';
        var dose = (m && m.dosage) || '1-0-1';
        var dur = (m && m.duration) || '5 Days';
        var inst = (m && m.instruction) || 'After Food';
        return '<div class="form-row align-items-center mb-1 ui-rx-kit-med-row">' +
          '<div class="col-12 col-md-4 mb-1 mb-md-0"><input type="text" list="uiRxMaster" class="form-control form-control-sm js-rk-med" value="' + esc(med) + '" placeholder="Medicine name *"></div>' +
          '<div class="col-4 col-md-2"><input type="text" class="form-control form-control-sm tabular-nums js-rk-dose" value="' + esc(dose) + '" placeholder="1-0-1"></div>' +
          '<div class="col-4 col-md-2"><input type="text" class="form-control form-control-sm js-rk-dur" value="' + esc(dur) + '" placeholder="5 Days"></div>' +
          '<div class="col-4 col-md-3"><input type="text" class="form-control form-control-sm js-rk-inst" value="' + esc(inst) + '" placeholder="After Food"></div>' +
          '<div class="col-12 col-md-1 text-right"><button type="button" class="btn btn-xs btn-outline-danger js-rk-rm-row" aria-label="Remove medicine">&times;</button></div>' +
        '</div>';
      }

      function syncKitDropdown(ws, items) {
        if (!ws) return;
        var sel = ws.querySelector('.js-rx-pkg-select');
        var applyBtn = ws.querySelector('.js-rx-apply-pkg');
        var list = Array.isArray(items) ? items : [];
        if (sel) {
          var prev = sel.value;
          var opts = '<option value="">' + (list.length ? 'Select your quick-apply kit...' : 'No personal kits yet') + '</option>' +
            list.map(function (k) {
              var medNames = Array.isArray(k.medicines) ? k.medicines.map(function (m) { return m.medicine; }).filter(Boolean).join(', ') : String(k.items || '');
              return '<option value="' + esc(k.id) + '" data-medicines="' + esc(medNames) + '">' + esc(k.name) + (k.items ? (' \u2014 ' + esc(String(k.items).slice(0, 60))) : '') + '</option>';
            }).join('');
          sel.innerHTML = opts;
          if (prev && list.some(function (k) { return String(k.id) === String(prev); })) sel.value = prev;
        }
        if (applyBtn) applyBtn.disabled = list.length === 0;
      }

      function renderKitBuilder(ws, host, data, editingKit) {
        var items = (data && Array.isArray(data.kits)) ? data.kits : ((data && Array.isArray(data.items)) ? data.items : []);
        var docName = (data && data.doctorName) ? (' (' + data.doctorName + ')') : '';
        var editId = (editingKit && editingKit.id) || '';
        var editName = (editingKit && editingKit.name) || '';
        var editInd = (editingKit && editingKit.indications) || '';
        var editMeds = (editingKit && Array.isArray(editingKit.medicines) && editingKit.medicines.length)
          ? editingKit.medicines
          : [{ medicine: '', dosage: '1-0-1', duration: '5 Days', instruction: 'After Food' }];

        var listHtml = items.length
          ? ('<div class="mb-3">' + items.map(function (k) {
              return '<div class="d-flex flex-wrap align-items-center justify-content-between py-1 border-bottom ui-gap-1 ui-rx-kit-list-item">' +
                '<div class="small"><strong>' + esc(k.name) + '</strong>' + (k.items ? (' <span class="text-muted">\u2014 ' + esc(k.items) + '</span>') : '') + '</div>' +
                '<div class="d-inline-flex ui-gap-1">' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-edit-kit" data-kit-id="' + esc(k.id) + '">Edit</button>' +
                  '<button type="button" class="btn btn-xs btn-outline-danger js-rk-del-kit" data-kit-id="' + esc(k.id) + '" data-kit-name="' + esc(k.name) + '">Delete</button>' +
                '</div>' +
              '</div>';
            }).join('') + '</div>')
          : '<div class="small text-muted mb-3">You have not created any personal Quick Apply Kits yet. Add medicines below to create your first kit.</div>';

        var html =
          '<div class="p-3 rounded border ui-rx-kit-panel">' +
            '<div class="d-flex align-items-center justify-content-between mb-2">' +
              '<strong class="small"><i class="fas fa-boxes mr-1 text-info" aria-hidden="true"></i>My Quick Apply Kits' + esc(docName) + '</strong>' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-close">Close</button>' +
            '</div>' +
            listHtml +
            '<div class="small font-weight-bold mb-2">' + (editId ? 'Edit Kit' : 'Create New Personal Kit') + '</div>' +
            '<input type="hidden" class="js-rk-id" value="' + esc(editId) + '">' +
            '<div class="form-row mb-2">' +
              '<div class="col-12 col-md-6 mb-1 mb-md-0"><input type="text" class="form-control form-control-sm js-rk-name" value="' + esc(editName) + '" placeholder="Kit Name * (e.g., Post-Extraction Kit)" maxlength="140"></div>' +
              '<div class="col-12 col-md-6"><input type="text" class="form-control form-control-sm js-rk-ind" value="' + esc(editInd) + '" placeholder="Indications / Notes (optional)" maxlength="240"></div>' +
            '</div>' +
            '<div class="js-rk-rows mb-2">' + editMeds.map(buildKitMedRowHtml).join('') + '</div>' +
            '<div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-1">' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-add-row"><i class="fas fa-plus mr-1" aria-hidden="true"></i>Add Medicine</button>' +
              '<div class="d-inline-flex ui-gap-1">' +
                (editId ? '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-reset">New Kit</button>' : '') +
                '<button type="button" class="btn btn-xs btn-primary js-rk-save">' + (editId ? 'Update Kit' : 'Save Kit') + '</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        swapHtml(host, html);
        host._rxKitData = data;
      }

      document.addEventListener('click', function (ev) {
        var manageBtn = ev.target && ev.target.closest ? ev.target.closest('.js-rx-manage-kits') : null;
        if (manageBtn) {
          var ws = manageBtn.closest('.ui-rx-workspace');
          var host = ws && ws.querySelector('.js-rx-kit-builder');
          if (!ws || !host) return;
          if (!host.classList.contains('ui-d-none')) {
            host.classList.add('ui-d-none');
            return;
          }
          host.classList.remove('ui-d-none');
          host.innerHTML = '<div class="p-2 small text-muted">Loading your kits...</div>';
          fetch('/dental/rxkits?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              if (!d || d.ok === false) throw new Error((d && d.error) || 'Could not load personal kits.');
              var list = Array.isArray(d.kits) ? d.kits : (Array.isArray(d.items) ? d.items : []);
              var norm = Object.assign({}, d, { kits: list, items: list });
              syncKitDropdown(ws, list);
              renderKitBuilder(ws, host, norm, null);
            })
            .catch(function (err) {
              host.innerHTML = '<div class="alert alert-danger py-2 px-3 small mb-0">' + esc((err && err.message) || 'Could not load personal kits.') + '</div>';
            });
          return;
        }
        var kitPanel = ev.target && ev.target.closest ? ev.target.closest('.js-rx-kit-builder') : null;
        if (!kitPanel) return;
        var wsP = kitPanel.closest('.ui-rx-workspace');
        if (ev.target.closest('.js-rk-close')) {
          kitPanel.classList.add('ui-d-none');
          return;
        }
        if (ev.target.closest('.js-rk-add-row')) {
          var rowsWrap = kitPanel.querySelector('.js-rk-rows');
          if (rowsWrap) {
            var tmp = document.createElement('div');
            tmp.innerHTML = buildKitMedRowHtml({});
            if (tmp.firstElementChild) rowsWrap.appendChild(tmp.firstElementChild);
          }
          return;
        }
        var rmRowBtn = ev.target.closest('.js-rk-rm-row');
        if (rmRowBtn) {
          var rowEl = rmRowBtn.closest('.ui-rx-kit-med-row');
          var rowsHost = kitPanel.querySelector('.js-rk-rows');
          if (rowEl && rowsHost && rowsHost.querySelectorAll('.ui-rx-kit-med-row').length > 1) {
            rowEl.remove();
          } else if (rowEl) {
            qsa('input', rowEl).forEach(function (i) { i.value = ''; });
          }
          return;
        }
        if (ev.target.closest('.js-rk-reset')) {
          renderKitBuilder(wsP, kitPanel, kitPanel._rxKitData || { items: [] }, null);
          return;
        }
        var editKitBtn = ev.target.closest('.js-rk-edit-kit');
        if (editKitBtn) {
          var kid = editKitBtn.getAttribute('data-kit-id');
          var curData = kitPanel._rxKitData || { items: [] };
          var found = (curData.items || []).find(function (k) { return String(k.id) === String(kid); });
          if (found) renderKitBuilder(wsP, kitPanel, curData, found);
          return;
        }
        var delKitBtn = ev.target.closest('.js-rk-del-kit');
        if (delKitBtn) {
          var dKid = delKitBtn.getAttribute('data-kit-id');
          var dName = delKitBtn.getAttribute('data-kit-name') || 'this kit';
          var doDelKit = function () {
            delKitBtn.disabled = true;
            fetch('/dental/rxkits/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ id: dKid })
            }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
              .then(function (wrap) {
                if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not delete kit.');
                var listD = Array.isArray(wrap.data.kits) ? wrap.data.kits : (Array.isArray(wrap.data.items) ? wrap.data.items : []);
                var nextData = Object.assign({}, kitPanel._rxKitData || {}, { kits: listD, items: listD });
                syncKitDropdown(wsP, listD);
                renderKitBuilder(wsP, kitPanel, nextData, null);
                if (window.uiNotify) window.uiNotify('Quick Apply Kit deleted.', 'success');
              })
              .catch(function (err) {
                delKitBtn.disabled = false;
                reportErr(err, 'Could not delete Quick Apply Kit.');
              });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({ title: 'Delete Quick Apply Kit', message: 'Delete "' + dName + '" from your personal kits?', confirmLabel: 'Delete', danger: true }).then(function (ok) { if (ok) doDelKit(); });
          } else { doDelKit(); }
          return;
        }
        var saveKitBtn = ev.target.closest('.js-rk-save');
        if (saveKitBtn) {
          var kName = String((kitPanel.querySelector('.js-rk-name') || {}).value || '').trim();
          var kInd = String((kitPanel.querySelector('.js-rk-ind') || {}).value || '').trim();
          var kId = String((kitPanel.querySelector('.js-rk-id') || {}).value || '').trim();
          var meds = qsa('.ui-rx-kit-med-row', kitPanel).map(function (r) {
            return {
              medicine: String((r.querySelector('.js-rk-med') || {}).value || '').trim(),
              dosage: String((r.querySelector('.js-rk-dose') || {}).value || '').trim() || '1-0-1',
              duration: String((r.querySelector('.js-rk-dur') || {}).value || '').trim() || '5 Days',
              instruction: String((r.querySelector('.js-rk-inst') || {}).value || '').trim() || 'After Food'
            };
          }).filter(function (m) { return Boolean(m.medicine); });
          if (!kName) {
            if (window.uiNotify) window.uiNotify('Enter a Kit Name first.', 'error');
            return;
          }
          if (!meds.length) {
            if (window.uiNotify) window.uiNotify('Add at least one medicine to the kit.', 'error');
            return;
          }
          saveKitBtn.disabled = true;
          fetch('/dental/rxkits/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ id: kId || undefined, name: kName, indications: kInd, medicines: meds })
          }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not save kit.');
              var listS = Array.isArray(wrap.data.kits) ? wrap.data.kits : (Array.isArray(wrap.data.items) ? wrap.data.items : []);
              var nextData = Object.assign({}, kitPanel._rxKitData || {}, { kits: listS, items: listS });
              syncKitDropdown(wsP, listS);
              renderKitBuilder(wsP, kitPanel, nextData, null);
              if (window.uiNotify) window.uiNotify(kId ? 'Quick Apply Kit updated.' : 'Quick Apply Kit saved.', 'success');
            })
            .catch(function (err) {
              saveKitBtn.disabled = false;
              reportErr(err, 'Could not save Quick Apply Kit.');
            });
        }
      });

      // Single-open accordion inside Visit Cart rail
      var railCards = document.querySelectorAll('#dcVisitRail details.ui-rail-card');
      railCards.forEach(function (card) {
        card.addEventListener('toggle', function () {
          if (!card.open) return;
          railCards.forEach(function (other) {
            if (other !== card && other.open) other.open = false;
          });
        });
      });

      // Mobile sticky compact patient header toggle
      var mobHdrToggle = document.getElementById('dcMobileHeaderToggle');
      var dcHdrCard = document.getElementById('dcHeaderCard');
      if (mobHdrToggle && dcHdrCard) {
        mobHdrToggle.addEventListener('click', function () {
          var next = !dcHdrCard.classList.contains('is-mobile-expanded');
          dcHdrCard.classList.toggle('is-mobile-expanded', next);
          mobHdrToggle.setAttribute('aria-expanded', next ? 'true' : 'false');
          mobHdrToggle.textContent = next ? 'Hide' : 'Details';
        });
      }

      // 1-click alert chips inside Consultation Medical Conditions modal
      document.addEventListener('click', function (e) {
        var chip = e.target && e.target.closest ? e.target.closest('[data-oi-chip]') : null;
        if (!chip) return;
        var val = chip.getAttribute('data-oi-chip') || '';
        var targetId = chip.getAttribute('data-oi-target') || 'oiAllergies';
        var inp = document.getElementById(targetId);
        if (!inp || !val) return;
        var parts = String(inp.value || '').split(/[,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (!parts.some(function (s) { return s.toLowerCase() === val.toLowerCase(); })) {
          parts.push(val);
          inp.value = parts.join(', ');
        }
        inp.focus();
      });

      hydrateProcedureCatalog();
      wireRepeatLastRxButton(document.getElementById('section3'));
      enhanceBillingWithWasm();
      updateVisitRailSummary();

      var headerCard = document.getElementById('dcHeaderCard');
      if (headerCard) {
        var headerScrolled = false;
        var syncHeaderScroll = function () {
          var y = window.scrollY || 0;
          if (!headerScrolled && y > 140) headerScrolled = true;
          else if (headerScrolled && y < 32) headerScrolled = false;
          headerCard.classList.toggle('is-scrolled', headerScrolled);
        };
        syncHeaderScroll();
        window.addEventListener('scroll', syncHeaderScroll, { passive: true });
      }

      var railToggleBtn = document.getElementById('dcRailToggleBtn');
      var railCloseBtn = document.getElementById('dcRailCloseBtn');
      var railBackdrop = document.getElementById('dcVisitRailBackdrop');
      if (railToggleBtn) {
        railToggleBtn.addEventListener('click', function () {
          var railEl = document.getElementById('dcVisitRail');
          var nextOpen = !(railEl && railEl.classList.contains('is-open'));
          setRailDrawerOpen(nextOpen);
          if (nextOpen) {
            preloadVisitRail();
            if (railCloseBtn) {
              setTimeout(function () { if (typeof railCloseBtn.focus === 'function') railCloseBtn.focus(); }, 60);
            }
          }
        });
      }
      if (railCloseBtn) {
        railCloseBtn.addEventListener('click', function () {
          setRailDrawerOpen(false);
          if (railToggleBtn && typeof railToggleBtn.focus === 'function') railToggleBtn.focus();
        });
      }
      if (railBackdrop) {
        railBackdrop.addEventListener('click', function () { setRailDrawerOpen(false); });
      }

      var railJumpBtn = document.getElementById('dcRailJumpBillingBtn');
      if (railJumpBtn) {
        railJumpBtn.addEventListener('click', function () {
          var t4 = document.getElementById('tab4');
          if (t4) activateTab(t4);
        });
      }
      var stickyNextBtn = document.getElementById('dcStickyNextBtn');
      if (stickyNextBtn) {
        stickyNextBtn.addEventListener('click', function () {
          var nextId = stickyNextBtn.getAttribute('data-next-tab') || 'tab2';
          var go = function () {
            var targetTab = document.getElementById(nextId);
            if (targetTab) activateTab(targetTab);
          };
          if (nextId === 'tab2' && typeof window.dcFlushExamIfDirty === 'function') {
            Promise.resolve(window.dcFlushExamIfDirty()).then(go);
          } else {
            go();
          }
        });
      }
      var stickyBillBtn = document.getElementById('dcStickyBillingBtn');
      if (stickyBillBtn) {
        stickyBillBtn.addEventListener('click', function () {
          Promise.resolve(dcFlushPendingPrescriptionIfDirty()).then(function (res) {
            if (res === 'blocked') return;
            var t4 = document.getElementById('tab4');
            if (t4) activateTab(t4);
          });
        });
      }
      var stickyCompleteBtn = document.getElementById('dcStickyCompleteBtn');
      if (stickyCompleteBtn) {
        stickyCompleteBtn.addEventListener('click', function () {
          var mainBtn = document.getElementById('completeConsultation');
          if (mainBtn && !mainBtn.disabled) mainBtn.click();
        });
      }
      var stickyPeekBtn = document.getElementById('dcStickyPeekBtn');
      var peekSheet = document.getElementById('dcPeekSheet');
      var peekCloseBtn = document.getElementById('dcPeekCloseBtn');
      function setPeekOpen(open) {
        if (!peekSheet || !stickyPeekBtn) return;
        peekSheet.classList.toggle('d-none', !open);
        peekSheet.inert = !open;
        peekSheet.setAttribute('aria-hidden', open ? 'false' : 'true');
        stickyPeekBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        stickyPeekBtn.classList.toggle('is-open', open);
      }
      if (stickyPeekBtn && peekSheet) {
        stickyPeekBtn.addEventListener('click', function () {
          setPeekOpen(peekSheet.classList.contains('d-none'));
        });
      }
      if (peekCloseBtn) {
        peekCloseBtn.addEventListener('click', function () { setPeekOpen(false); });
      }
      var railCompleteBtn = document.getElementById('dcRailCompleteBtn');
      if (railCompleteBtn) {
        railCompleteBtn.addEventListener('click', function () {
          var mainBtn = document.getElementById('completeConsultation');
          if (mainBtn && !mainBtn.disabled) mainBtn.click();
        });
      }

      document.addEventListener('ui:clinical-saved', function (ev) {
        var actionUrl = (ev && ev.detail && ev.detail.actionUrl) || '';
        if (actionUrl.indexOf('/patient/addpatientvitals1') !== -1 && typeof window.dcRefreshHeaderVitals === 'function') {
          window.dcRefreshHeaderVitals();
        }
      });

      // Stage tracker drawer inside Procedures tab
      document.addEventListener('click', function (ev) {
        var stageBtn = ev.target && ev.target.closest ? ev.target.closest('.js-proc-stages') : null;
        if (stageBtn) {
          var sec2 = stageBtn.closest('[data-proc-workspace]') || document.getElementById('section2');
          var drawer = sec2 && sec2.querySelector('.js-proc-stage-drawer');
          if (!drawer) return;
          var procId = stageBtn.getAttribute('data-proc-id') || '';
          var procName = stageBtn.getAttribute('data-proc-name') || 'Procedure';
          var procTeeth = stageBtn.getAttribute('data-proc-teeth') || '';
          var stages = [];
          try { stages = JSON.parse(stageBtn.getAttribute('data-stages') || '[]'); } catch (_e) { stages = []; }
          if (!Array.isArray(stages)) stages = [];
          var templates = (window.DentagramIndiaData && window.DentagramIndiaData.STAGE_TEMPLATES) || {};
          var tplKeys = Object.keys(templates);
          if (!stages.length) {
            var lowP = procName.toLowerCase();
            var matchedKey = tplKeys.find(function (k) { return lowP.indexOf(k.toLowerCase()) !== -1; });
            if (matchedKey && Array.isArray(templates[matchedKey])) {
              stages = templates[matchedKey].map(function (st) {
                return typeof st === 'string' ? { key: st.toLowerCase().replace(/[^a-z0-9]+/g, '_'), label: st, done: false, date: '', note: '' } : Object.assign({ done: false, date: '', note: '' }, st);
              });
            }
          }
          var renderStageDrawer = function (curStages) {
            var tplBtns = tplKeys.map(function (k) {
              return '<button type="button" class="btn btn-xs btn-outline-secondary js-stage-tpl" data-tpl="' + esc(k) + '">' + esc(k) + '</button>';
            }).join('');
            var stepsHtml = curStages.length
              ? curStages.map(function (s, idx) {
                  return '<div class="ui-stage-step' + (s.done ? ' is-done' : '') + '">' +
                    '<input type="checkbox" class="js-stage-check" data-idx="' + idx + '"' + (s.done ? ' checked' : '') + ' aria-label="Mark ' + esc(s.label) + ' done">' +
                    '<span class="small flex-grow-1"><strong>' + esc(s.label) + '</strong>' + (s.date ? (' <span class="text-muted tabular-nums">(' + esc(s.date) + ')</span>') : '') + '</span>' +
                    '<input type="text" class="form-control form-control-sm js-stage-note" data-idx="' + idx + '" value="' + esc(s.note || '') + '" placeholder="WL / note">' +
                  '</div>';
                }).join('')
              : '<div class="small text-muted">Choose a template above (RCT / Crown / Implant / Ortho) to start tracking multi-visit stages.</div>';
            var isRct = /rct|root\s*canal|endo/i.test(procName);
            var canalHtml = isRct
              ? '<div class="small text-muted mt-2">Tip: Record canal WL/master cone (MB, MB2, DB, P, ML, DL, D) in the step notes above.</div>'
              : '';
            swapHtml(drawer,
              '<div class="p-3 rounded border ui-bg-subtle">' +
                '<div class="d-flex flex-wrap align-items-center justify-content-between mb-2 ui-gap-1">' +
                  '<strong class="small">Stages — ' + esc(procName) + (procTeeth ? (' (#' + esc(procTeeth) + ')') : '') + '</strong>' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary js-stage-close">Close</button>' +
                '</div>' +
                (tplBtns ? ('<div class="d-flex flex-wrap align-items-center ui-gap-1 mb-2"><span class="small text-muted">Template:</span>' + tplBtns + '</div>') : '') +
                '<div class="ui-stage-checklist">' + stepsHtml + '</div>' +
                canalHtml +
                '<div class="d-flex justify-content-end mt-2"><button type="button" class="btn btn-xs btn-primary js-stage-save">Save Stages</button></div>' +
              '</div>'
            );
            drawer.classList.remove('ui-d-none');
            drawer._stageProcId = procId;
            drawer._stageList = curStages;
            drawer._stageBtn = stageBtn;
          };
          renderStageDrawer(stages);
          return;
        }
        var stDrawer = ev.target && ev.target.closest ? ev.target.closest('.js-proc-stage-drawer') : null;
        if (!stDrawer) return;
        if (ev.target.closest('.js-stage-close')) { stDrawer.classList.add('ui-d-none'); return; }
        var tplBtn = ev.target.closest('.js-stage-tpl');
        if (tplBtn) {
          var tKey = tplBtn.getAttribute('data-tpl');
          var tpls = (window.DentagramIndiaData && window.DentagramIndiaData.STAGE_TEMPLATES) || {};
          var arr = tpls[tKey];
          if (Array.isArray(arr)) {
            stDrawer._stageList = arr.map(function (st) {
              return typeof st === 'string' ? { key: st.toLowerCase().replace(/[^a-z0-9]+/g, '_'), label: st, done: false, date: '', note: '' } : Object.assign({ done: false, date: '', note: '' }, st);
            });
            var listHost = stDrawer.querySelector('.ui-stage-checklist');
            if (listHost) {
              listHost.innerHTML = stDrawer._stageList.map(function (s, idx) {
                return '<div class="ui-stage-step">' +
                  '<input type="checkbox" class="js-stage-check" data-idx="' + idx + '" aria-label="Mark ' + esc(s.label) + ' done">' +
                  '<span class="small flex-grow-1"><strong>' + esc(s.label) + '</strong></span>' +
                  '<input type="text" class="form-control form-control-sm js-stage-note" data-idx="' + idx + '" value="" placeholder="WL / note">' +
                '</div>';
              }).join('');
            }
          }
          return;
        }
        var saveStBtn = ev.target.closest('.js-stage-save');
        if (saveStBtn) {
          var sList = Array.isArray(stDrawer._stageList) ? stDrawer._stageList : [];
          qsa('.js-stage-check', stDrawer).forEach(function (cb) {
            var i = Number(cb.getAttribute('data-idx'));
            if (sList[i]) {
              sList[i].done = cb.checked;
              if (cb.checked && !sList[i].date) sList[i].date = todayDDMMYYYY();
            }
          });
          qsa('.js-stage-note', stDrawer).forEach(function (inp) {
            var i = Number(inp.getAttribute('data-idx'));
            if (sList[i]) sList[i].note = inp.value;
          });
          saveStBtn.disabled = true;
          fetch('/dental/procedure/stage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ id: stDrawer._stageProcId, stages: sList })
          }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not save stages.');
              stDrawer.classList.add('ui-d-none');
              if (typeof window.dcRefreshAfterProcedure === 'function') window.dcRefreshAfterProcedure();
              if (window.uiNotify) window.uiNotify('Procedure stages updated.', 'success');
            })
            .catch(function (err) {
              saveStBtn.disabled = false;
              reportErr(err, 'Could not save stages.');
            });
        }
      });

      // Structured Indian Prescriptions: M-A-N toggle, qty auto-calc, brand/generic autocomplete, pediatric helper, WA & PDF share
      function hydrateIndianDrugDatalist() {
        var dl = document.getElementById('uiRxMaster');
        var drugs = (window.DentagramIndiaData && Array.isArray(window.DentagramIndiaData.INDIAN_DRUGS))
          ? window.DentagramIndiaData.INDIAN_DRUGS
          : [];
        if (!dl || !drugs.length || dl.dataset.indiaHydrated === '1') return;
        dl.dataset.indiaHydrated = '1';
        var existing = {};
        qsa('option', dl).forEach(function (o) { existing[String(o.value || '').toLowerCase()] = true; });
        var extra = drugs.filter(function (d) { return d && d.name && !existing[String(d.name).toLowerCase()]; }).map(function (d) {
          var lbl = d.name + (d.generic ? (' — ' + d.generic) : '') + (d.defaultDosage ? (' (' + d.defaultDosage + ')') : '');
          return '<option value="' + esc(d.name) + '" data-generic="' + esc(d.generic || '') + '" data-dose="' + esc(d.defaultDosage || '') + '" data-food="' + esc(d.defaultFood || '') + '" data-days="' + esc(d.defaultDays || '') + '">' + esc(lbl) + '</option>';
        }).join('');
        if (extra) dl.insertAdjacentHTML('beforeend', extra);
      }

      function syncRxQtyPreview(form) {
        if (!form) return;
        var doseEl = form.querySelector('input[name="dosage"]');
        var durEl = form.querySelector('input[name="duration"]');
        var instEl = form.querySelector('input[name="instruction"]');
        var manHid = form.querySelector('.js-rx-man-hidden');
        var foodHid = form.querySelector('.js-rx-food-hidden');
        var daysHid = form.querySelector('.js-rx-days-hidden');
        var qtyHid = form.querySelector('.js-rx-qty-hidden');
        var prevEl = form.querySelector('.js-rx-qty-preview');
        var doseTxt = String((doseEl && doseEl.value) || '').trim();
        var durTxt = String((durEl && durEl.value) || '').trim();
        var instTxt = String((instEl && instEl.value) || '').trim();
        var dayM = durTxt.match(/(\d+)/);
        var days = dayM ? Number(dayM[1]) : 0;
        var isMan = /^\d+(\.\d+)?-\d+(\.\d+)?-\d+(\.\d+)?$/.test(doseTxt);
        var qty = '';
        if (isMan && days > 0) {
          var perDay = doseTxt.split('-').reduce(function (s, p) { return s + Number(p || 0); }, 0);
          if (perDay > 0) qty = String(Math.round(perDay * days * 10) / 10);
        }
        if (manHid) manHid.value = isMan ? doseTxt : '';
        if (foodHid) foodHid.value = instTxt;
        if (daysHid) daysHid.value = days > 0 ? String(days) : '';
        if (qtyHid) qtyHid.value = qty;
        if (prevEl) prevEl.textContent = qty ? ('Qty: ' + qty) : 'Qty: \u2014';
        if (isMan) {
          var parts = doseTxt.split('-');
          qsa('.js-rx-man-btn', form).forEach(function (b) {
            var si = Number(b.getAttribute('data-slot'));
            var on = Number(parts[si] || 0) > 0;
            b.classList.toggle('active', on);
            b.classList.toggle('btn-primary', on);
            b.classList.toggle('btn-outline-secondary', !on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
      }

      hydrateIndianDrugDatalist();
      document.body.addEventListener('htmx:afterSwap', function (ev) {
        if (ev.detail && ev.detail.target && ev.detail.target.id === 'section3') hydrateIndianDrugDatalist();
      });

      document.addEventListener('input', function (ev) {
        var f = ev.target && ev.target.closest ? ev.target.closest('.js-unified-rx-form') : null;
        if (!f) return;
        if (ev.target.name === 'dosage' || ev.target.name === 'duration' || ev.target.name === 'instruction') {
          syncRxQtyPreview(f);
        } else if (ev.target.name === 'medicine') {
          hydrateIndianDrugDatalist();
          var dl = document.getElementById('uiRxMaster');
          var valLow = String(ev.target.value || '').trim().toLowerCase();
          var match = dl && qsa('option', dl).find(function (o) { return String(o.value || '').toLowerCase() === valLow; });
          if (match) {
            var dInp = f.querySelector('input[name="dosage"]');
            var durInp = f.querySelector('input[name="duration"]');
            var iInp = f.querySelector('input[name="instruction"]');
            if (dInp && !dInp.value && match.getAttribute('data-dose')) dInp.value = match.getAttribute('data-dose');
            if (durInp && !durInp.value && match.getAttribute('data-days')) durInp.value = match.getAttribute('data-days') + ' Days';
            if (iInp && !iInp.value && match.getAttribute('data-food')) iInp.value = match.getAttribute('data-food');
            syncRxQtyPreview(f);
          }
        }
      });

      document.addEventListener('click', function (ev) {
        var manBtn = ev.target && ev.target.closest ? ev.target.closest('.js-rx-man-btn') : null;
        if (manBtn) {
          var form = manBtn.closest('.js-unified-rx-form');
          var doseEl = form && form.querySelector('input[name="dosage"]');
          if (!doseEl) return;
          var parts = /^\d+(\.\d+)?-\d+(\.\d+)?-\d+(\.\d+)?$/.test(doseEl.value.trim()) ? doseEl.value.trim().split('-') : ['0', '0', '0'];
          var si = Number(manBtn.getAttribute('data-slot'));
          parts[si] = Number(parts[si] || 0) > 0 ? '0' : '1';
          doseEl.value = parts.join('-');
          syncRxQtyPreview(form);
          return;
        }
        var chip = ev.target && ev.target.closest ? ev.target.closest('.js-rx-chip, .js-rx-quick-med, .js-rx-copy-last') : null;
        if (chip) {
          var fC = chip.closest('.ui-rx-workspace') && chip.closest('.ui-rx-workspace').querySelector('.js-unified-rx-form');
          if (fC) setTimeout(function () { syncRxQtyPreview(fC); }, 0);
        }
        var pedBtn = ev.target && ev.target.closest ? ev.target.closest('.js-rx-ped-helper') : null;
        if (pedBtn) {
          var ws = pedBtn.closest('.ui-rx-workspace');
          var panel = ws && ws.querySelector('.js-rx-ped-panel');
          if (!panel) return;
          if (!panel.classList.contains('ui-d-none')) { panel.classList.add('ui-d-none'); return; }
          var wt = pedBtn.getAttribute('data-patient-weight') || (ws && ws.getAttribute('data-patient-weight')) || '';
          var calcFn = window.DentagramIndiaData && window.DentagramIndiaData.calcPediatricDose;
          var pedDrugs = ['amoxicillin', 'amox_clav', 'ibuprofen', 'paracetamol', 'metronidazole', 'cefixime'];
          var renderPed = function (wVal) {
            var wNum = Number(wVal);
            var listHtml = (!calcFn)
              ? '<div class="small text-muted">Pediatric calculator unavailable.</div>'
              : (!Number.isFinite(wNum) || wNum <= 0)
                ? '<div class="small text-muted">Enter patient weight in kg to calculate safe pediatric mg/kg suspension doses.</div>'
                : ('<ul class="list-unstyled small mb-0 mt-2">' + pedDrugs.map(function (dk) {
                    var res = calcFn(dk, wNum);
                    if (!res) return '';
                    return '<li class="py-1 border-top">' + esc(res.label || dk) + ': <strong class="tabular-nums">' + esc(res.summary || res.dose || '') + '</strong></li>';
                  }).join('') + '</ul>');
            panel.innerHTML = '<div class="p-2 rounded border ui-bg-subtle">' +
              '<div class="d-flex flex-wrap align-items-center ui-gap-1-5">' +
                '<strong class="small">Pediatric Dose Helper</strong>' +
                '<input type="number" min="1" max="120" step="0.5" class="form-control form-control-sm tabular-nums js-ped-wt-input ui-w-90" value="' + esc(wt) + '" placeholder="kg" aria-label="Patient weight in kg">' +
                '<button type="button" class="btn btn-xs btn-primary js-ped-calc-btn">Calculate</button>' +
                '<button type="button" class="btn btn-xs btn-outline-secondary ml-auto js-ped-close">Close</button>' +
              '</div>' + listHtml + '</div>';
          };
          panel.dataset.pedWeight = wt;
          renderPed(wt);
          panel.classList.remove('ui-d-none');
          if (!panel.dataset.pedBound) {
            panel.dataset.pedBound = '1';
            panel.addEventListener('click', function (pe) {
              if (pe.target.closest('.js-ped-close')) { panel.classList.add('ui-d-none'); return; }
              if (pe.target.closest('.js-ped-calc-btn')) {
                var wi = panel.querySelector('.js-ped-wt-input');
                var nextWt = wi ? wi.value : '';
                panel.dataset.pedWeight = nextWt;
                renderPed(nextWt);
              }
            });
          }
          return;
        }
        var waRxBtn = ev.target && ev.target.closest ? ev.target.closest('.js-rx-wa-send') : null;
        if (waRxBtn) {
          var rxWs = waRxBtn.closest('.ui-rx-workspace');
          var mob = String((rxWs && rxWs.getAttribute('data-patient-mobile')) || waRxBtn.getAttribute('data-patient-mobile') || '').replace(/\D/g, '');
          var dial = getDialCode();
          var waPhone = mob.length === 10 ? (dial + mob) : mob;
          if (!waPhone || waPhone.length < 7) { if (window.uiNotify) window.uiNotify('Add patient mobile number first.', 'error'); return; }
          var rows = rxWs ? qsa('tbody tr[data-rx-row-id]', rxWs) : [];
          if (!rows.length) { if (window.uiNotify) window.uiNotify('Add at least one prescription first.', 'error'); return; }
          var clinicName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'Dental Clinic';
          var pName = (rxWs && rxWs.getAttribute('data-patient-name')) || '';
          var langSel = rxWs && rxWs.querySelector('.js-rx-lang-select');
          var lang = (langSel && langSel.value) || 'en';
          var lines = ['Prescription — ' + clinicName, pName ? ('Patient: ' + pName) : ''].filter(Boolean);
          rows.forEach(function (tr, i) {
            var tds = tr.querySelectorAll('td');
            var med = tds[0] ? tds[0].textContent.trim() : '';
            var dose = tds[1] ? tds[1].textContent.trim() : '';
            var dur = tds[2] ? tds[2].textContent.trim() : '';
            var inst = tds[3] ? tds[3].textContent.trim() : '';
            var line = (i + 1) + '. ' + med + ' — ' + [dose, dur, inst].filter(Boolean).join(', ');
            if (lang !== 'en' && window.DentagramIndiaData && typeof window.DentagramIndiaData.translateDosage === 'function') {
              var trTxt = window.DentagramIndiaData.translateDosage(dose, inst, dur, lang);
              if (trTxt) line += ' (' + trTxt + ')';
            }
            lines.push(line);
          });
          window.open('https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener,noreferrer');
          return;
        }
        var pdfRxBtn = ev.target && ev.target.closest ? ev.target.closest('.js-rx-share-pdf') : null;
        if (pdfRxBtn) {
          var rxWsPdf = pdfRxBtn.closest('.ui-rx-workspace');
          var rowsPdf = rxWsPdf ? qsa('tbody tr[data-rx-row-id]', rxWsPdf) : [];
          if (!rowsPdf.length) { if (window.uiNotify) window.uiNotify('Add at least one prescription first.', 'error'); return; }
          var pNamePdf = (rxWsPdf && rxWsPdf.getAttribute('data-patient-name')) || '';
          var itemsPdf = rowsPdf.map(function (tr) {
            var tds = tr.querySelectorAll('td');
            return {
              medicine: tds[0] ? tds[0].textContent.trim() : '',
              dosage: tds[1] ? tds[1].textContent.trim() : '',
              duration: tds[2] ? tds[2].textContent.trim() : '',
              instruction: tds[3] ? tds[3].textContent.trim() : ''
            };
          });
          if (typeof window.uiShareRxPdf === 'function') {
            var langSelPdf = rxWsPdf && rxWsPdf.querySelector('.js-rx-lang-select');
            window.uiShareRxPdf({ patientName: pNamePdf, items: itemsPdf, lang: (langSelPdf && langSelPdf.value) || 'en' });
          } else {
            var prBtn = rxWsPdf && rxWsPdf.querySelector('.js-rx-print');
            if (prBtn) prBtn.click();
          }
        }
      });

      var tabBar = document.getElementById('tabs1');
      if (tabBar) {
        tabBar.addEventListener('click', function (e) {
          var link = e.target && e.target.closest ? e.target.closest('.tsTabs') : null;
          if (!link) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          var curRxTab = document.getElementById('tab3');
          if (curRxTab && curRxTab.classList.contains('active') && link !== curRxTab) {
            Promise.resolve(dcFlushPendingPrescriptionIfDirty()).then(function (res) {
              if (res === 'blocked') return;
              activateTab(link);
            });
            return;
          }
          activateTab(link);
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          var railEl = document.getElementById('dcVisitRail');
          if (railEl && railEl.classList.contains('is-open')) {
            e.preventDefault();
            setRailDrawerOpen(false);
            if (railToggleBtn && typeof railToggleBtn.focus === 'function') railToggleBtn.focus();
            return;
          }
        }
        if (!e.altKey || e.ctrlKey || e.metaKey) return;
        var tgt = e.target;
        if (tgt && /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName)) return;
        var n = parseInt(e.key, 10);
        if (n >= 1 && n <= 7) {
          var t = document.getElementById('tab' + n);
          if (t) { e.preventDefault(); activateTab(t); }
        }
      });

      var billingRefreshInFlight = null;
      function refreshConsultBillingPane() {
        var curPid = resolvePatientId();
        var sec4 = document.getElementById('section4');
        if (!curPid || !sec4) return Promise.resolve();
        if (billingRefreshInFlight) return billingRefreshInFlight;
        sec4.removeAttribute('data-dc-ssr-fresh');
        billingRefreshInFlight = fetch('/dental/billing?patientid=' + encodeURIComponent(curPid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not refresh billing pane (HTTP ' + r.status + ').');
            return r.text();
          })
          .then(function (html) {
            if (!html || !sec4 || isEditableFocusedIn(sec4)) return;
            swapHtml(sec4, html);
            enhanceBillingWithWasm();
            if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(sec4);
            updateVisitRailSummary();
          }).catch(function (err) {
            reportErr(err, 'Could not refresh billing pane.');
          }).finally(function () {
            billingRefreshInFlight = null;
          });
        return billingRefreshInFlight;
      }
      window.dcRefreshBillingPane = refreshConsultBillingPane;

      window.dcRefreshAfterProcedure = function () {
        var curPid = resolvePatientId();
        var sec2 = document.getElementById('section2');
        if (curPid && sec2) {
          fetch('/dental/procedures?patientid=' + encodeURIComponent(curPid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.ok ? r.text() : ''; })
            .then(function (html) {
              if (html && !isEditableFocusedIn(sec2)) {
                swapHtml(sec2, html);
                hydrateRailPane(sec2);
              }
            }).catch(function () {});
        }
        refreshConsultBillingPane();
      };

      document.body.addEventListener('htmx:afterSwap', function (evt) {
        var tid = evt.detail && evt.detail.target && evt.detail.target.id;
        if (tid === 'section2') {
          evt.detail.target.removeAttribute('data-dc-ssr-fresh');
          hydrateProcedureCatalog();
          refreshConsultBillingPane();
          updateVisitRailSummary();
        } else if (tid === 'section3') {
          evt.detail.target.removeAttribute('data-dc-ssr-fresh');
          wireRepeatLastRxButton(evt.detail.target);
          updateVisitRailSummary();
        } else if (tid === 'section4') {
          evt.detail.target.removeAttribute('data-dc-ssr-fresh');
          enhanceBillingWithWasm();
          if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(evt.detail.target);
          updateVisitRailSummary();
        }
      });
      window.dcActivateTabById = function (tabId) {
        var t = document.getElementById(tabId);
        if (!t) return;
        var targetSel = t.getAttribute('href');
        var pane = targetSel ? document.querySelector(targetSel) : null;
        if (pane) pane.removeAttribute('data-dc-ssr-fresh');
        activateTab(t);
      };

      var medCondBtn = document.getElementById('medicalConditions');
      if (medCondBtn) {
        medCondBtn.addEventListener('click', function (e) {
          openClinicalDialog('Medical History & Allergies', '/patient/editotherinformation?patientID=' + encodeURIComponent(pid), e.currentTarget);
        });
      }

      var vitalsBtn = document.getElementById('dcBtnVitals');
      if (vitalsBtn) {
        vitalsBtn.addEventListener('click', function (e) {
          openClinicalDialog('Patient Vitals', '/patient/addpatientvitals1?patientID=' + encodeURIComponent(pid), e.currentTarget);
        });
      }

      var lastSelectedTeeth = [];
      var COND_PROC_MAP = {
        C: ['Composite Filling', 'Root Canal Treatment'],
        F: ['Composite Build-Up', 'Zirconia Crown'],
        M: ['Scaling & Splinting', 'Extraction'],
        RS: ['Extraction'],
        X: ['Dental Implant', 'Fixed Bridge'],
        AB: ['Cervical GIC Filling'],
        AT: ['Occlusal Guard', 'Composite Build-Up'],
        I: ['Surgical Extraction'],
        SE: ['Occlusal Adjustment'],
        PA: ['Root Canal Treatment', 'Abscess Drainage']
      };

      function lookupCatalogCost(name) {
        var dl = document.getElementById('dcProcCatalog');
        if (!dl) return '';
        var low = String(name || '').toLowerCase();
        var match = qsa('option', dl).find(function (o) {
          var v = String(o.value || '').toLowerCase();
          return v === low || v.indexOf(low) !== -1 || low.indexOf(v) !== -1;
        });
        return (match && match.getAttribute('data-cost')) || '';
      }

      function renderSuggestedProcChips(teeth) {
        var sec2 = document.getElementById('section2');
        if (!sec2) return;
        var host = document.getElementById('dcSuggestedProcChips');
        var list = Array.isArray(teeth) ? teeth : lastSelectedTeeth;
        var entries = Array.isArray(window.__DC_CHARTED_ENTRIES__) ? window.__DC_CHARTED_ENTRIES__ : [];
        var seenProc = {};
        var suggestions = [];
        list.forEach(function (t) {
          entries.forEach(function (en) {
            if (!en || String(en.tooth) !== String(t)) return;
            var arr = COND_PROC_MAP[en.condCode] || [];
            arr.forEach(function (pName) {
              var k = pName.toLowerCase();
              if (seenProc[k]) return;
              seenProc[k] = true;
              suggestions.push({ name: pName, cost: lookupCatalogCost(pName) || '', code: en.condCode });
            });
          });
        });
        if (!suggestions.length) {
          if (host) host.remove();
          return;
        }
        if (!host) {
          host = document.createElement('div');
          host.id = 'dcSuggestedProcChips';
          host.className = 'd-flex flex-wrap align-items-center mb-2 ui-proc-chip-row';
          var form = sec2.querySelector('form');
          if (form && form.parentNode) form.parentNode.insertBefore(host, form);
          else sec2.insertBefore(host, sec2.firstChild);
        }
        host.innerHTML = '<span class="small text-muted mr-1">Suggested:</span>' + suggestions.map(function (s) {
          return '<button type="button" class="btn btn-xs btn-outline-primary ui-proc-chip js-dc-suggested-proc" data-proc-name="' + esc(s.name) + '" data-proc-cost="' + esc(s.cost) + '" data-proc-teeth="' + esc(list.join(',')) + '">' +
            '+ ' + esc(s.name) + (s.cost ? ' (' + esc(s.cost) + ')' : '') +
          '</button>';
        }).join('');
      }

      document.addEventListener('dentagram:teeth-selected', function (ev) {
        var teeth = (ev && ev.detail && Array.isArray(ev.detail.teeth)) ? ev.detail.teeth : [];
        lastSelectedTeeth = teeth;
        var card2 = document.getElementById('dcRailCard2');
        var sec2 = document.getElementById('section2');
        if (!isUxV2() && teeth.length && card2 && getLayoutMode() !== 'mobile') card2.open = true;
        var toothInp = document.getElementById('procTooth') || (sec2 && sec2.querySelector('input[name="teeth"]'));
        if (toothInp) toothInp.value = teeth.join(',');
        renderSuggestedProcChips(teeth);
      });

      document.addEventListener('dentagram:conditions-updated', function () {
        if (lastSelectedTeeth.length) renderSuggestedProcChips(lastSelectedTeeth);
      });

      document.addEventListener('click', function (ev) {
        var chip = ev.target && ev.target.closest ? ev.target.closest('.js-dc-suggested-proc') : null;
        if (!chip) return;
        var sec2 = document.getElementById('section2');
        var curPid = resolvePatientId();
        var pName = chip.getAttribute('data-proc-name') || '';
        var pCost = chip.getAttribute('data-proc-cost') || lookupCatalogCost(pName) || '';
        var pTeeth = chip.getAttribute('data-proc-teeth') || lastSelectedTeeth.join(',');
        if (!curPid || !pName) return;
        chip.disabled = true;
        var body = new URLSearchParams({ patientId: curPid, teeth: pTeeth, name: pName });
        var pUnitCost = Number(String(pCost || '').replace(/[^\d.]/g, ''));
        var pToothCnt = Math.max(1, String(pTeeth || '').split(/[,\s]+/).filter(Boolean).length);
        if (pCost && Number.isFinite(pUnitCost) && pUnitCost >= 0) {
          body.set('cost', String(Math.round(pUnitCost * pToothCnt * 100) / 100));
        }
        fetch('/dental/addprocedure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          credentials: 'same-origin',
          body: body.toString()
        })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not add procedure (HTTP ' + r.status + ').');
            return r.text();
          })
          .then(function (html) {
            if (sec2 && html) {
              swapHtml(sec2, html);
              hydrateRailPane(sec2);
            }
            var card2 = document.getElementById('dcRailCard2');
            if (card2) card2.open = true;
            refreshConsultBillingPane();
            updateVisitRailSummary();
            if (window.dentagramSync) window.dentagramSync.notify('clinical');
            if (window.uiNotify) window.uiNotify(pName + ' added.', 'success');
          })
          .catch(function (err) {
            reportErr(err, 'Could not add suggested procedure.');
          })
          .finally(function () { chip.disabled = false; });
      });

      document.addEventListener('dentagram:files-updated', function () {
        var t7 = document.getElementById('tab7');
        if (t7 && t7.classList.contains('active')) activateTab(t7);
      });

      var schedBtn = document.getElementById('scheduleAppointmentTop');
      if (schedBtn) {
        schedBtn.addEventListener('click', function () {
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({ patientId: pid, patientName: currentPatient ? currentPatient.fullName : '' });
          }
        });
      }

      var completeBtn = document.getElementById('completeConsultation');
      if (completeBtn) {
        var origCompleteHtml = completeBtn.innerHTML;
        var peakBar = document.getElementById('dcPeakEndBar');
        var peakUndoBtn = document.getElementById('dcPeakUndo');
        var peakPrintBtn = document.getElementById('dcPeakPrintRx');
        var peakReceiptBtn = document.getElementById('dcPeakReceipt');
        var peakRecallBtn = document.getElementById('dcPeakBookRecall');
        var postOpSel = document.getElementById('dcPostOpSelect');
        var postOpBtn = document.getElementById('dcPostOpPrintBtn');
        var peakWaLink = document.getElementById('dcPeakWhatsApp');

        var POST_OP_GUIDES = {
          extraction: {
            title: 'Tooth Extraction — Post-Care Instructions',
            sections: [
              { heading: 'First 24 Hours', items: ['Bite gently but firmly on the gauze pad for 30 to 45 minutes. If mild oozing continues, place a fresh damp gauze pad and bite for another 30 minutes.', 'Avoid rinsing forcefully, spitting, using straws, smoking, or alcohol for at least 24 hours so the healing clot stays in place.', 'Rest and keep your head slightly raised while lying down.'] },
              { heading: 'Eating & Drinking', items: ['Start with cool, soft foods such as yogurt, curd rice, smoothies (by spoon), mashed potatoes, or lukewarm soup.', 'Chew on the opposite side and avoid hot, spicy, crunchy, or sticky foods for 2 to 3 days.'] },
              { heading: 'Oral Care', items: ['After 24 hours, rinse gently with warm salt water (half a teaspoon of salt in a glass of warm water) 2 to 3 times a day after meals.', 'Brush normally away from the extraction area; keep the site clean without poking it with your tongue or fingers.'] },
              { heading: 'Comfort & When to Call Us', items: ['Apply a cold compress on the cheek for 15 minutes on and 15 minutes off during the first few hours to limit swelling.', 'Take prescribed medicines only as directed. Call the clinic right away for heavy bleeding that will not stop, worsening swelling after day 3, fever, or severe pain.'] }
            ]
          },
          rct: {
            title: 'Root Canal Treatment (RCT) — Post-Care Instructions',
            sections: [
              { heading: 'Until Numbness Wears Off', items: ['Avoid chewing or drinking hot liquids until your lip, cheek, and tongue feel normal again so you do not bite or burn yourself.'] },
              { heading: 'Protecting the Tooth', items: ['If a temporary filling is in place, avoid chewing hard, crunchy, or sticky foods on that tooth until your final restoration or crown is fitted.', 'Mild tenderness when biting is normal for a few days as the area settles.'] },
              { heading: 'Oral Care', items: ['Continue brushing gently twice a day and rinsing with warm salt water if the gums feel sore around the treated tooth.', 'Take prescribed pain relief or antibiotics exactly as instructed by your dentist.'] },
              { heading: 'Follow-Up & When to Call Us', items: ['Complete your scheduled follow-up appointment for the final filling or crown to protect the tooth from fracture.', 'Call the clinic if you notice swelling, severe throbbing pain, a loose temporary filling, or an uneven bite.'] }
            ]
          },
          scaling: {
            title: 'Scaling & Cleaning — Post-Care Instructions',
            sections: [
              { heading: 'First 24 to 48 Hours', items: ['Mild gum soreness, slight bleeding while brushing, or temporary sensitivity to cold drinks is common for a day or two.', 'Avoid very hot, icy, acidic, or strongly colored foods and drinks for the rest of the day, especially if polishing was done.'] },
              { heading: 'Oral Care', items: ['Brush gently twice daily with a soft-bristled toothbrush and clean between teeth with floss or interdental brushes.', 'Rinse gently with warm salt water twice a day if gums feel tender.'] },
              { heading: 'Ongoing Care & When to Call Us', items: ['Schedule routine cleanings every 6 months or as advised by your dentist to prevent plaque buildup.', 'Call the clinic if gum pain, swelling, or bleeding lasts longer than 3 to 4 days.'] }
            ]
          },
          crown: {
            title: 'Crown / Bridge — Post-Care Instructions',
            sections: [
              { heading: 'While Wearing a Temporary Crown', items: ['Avoid sticky, chewy, or hard foods (gum, toffee, nuts, ice) on that side until your permanent crown or bridge is cemented.', 'When flossing next to a temporary crown, slide the floss out gently sideways rather than snapping it upward.'] },
              { heading: 'After Permanent Fitting', items: ['Avoid hard or sticky foods for the first 24 hours so the cement sets completely.', 'Mild temperature sensitivity usually settles within a few days to two weeks.'] },
              { heading: 'Oral Care & When to Call Us', items: ['Brush twice daily and floss carefully around the margins (use a floss threader or interdental brush under a bridge).', 'Call the clinic if the bite feels high or uneven, if the crown feels loose, or if pain persists.'] }
            ]
          },
          filling: {
            title: 'Dental Filling — Post-Care Instructions',
            sections: [
              { heading: 'Eating & Drinking', items: ['Avoid chewing until numbness completely wears off to prevent accidentally biting your cheek, lip, or tongue.', 'White (composite) fillings harden right away; if you had a metal/GIC filling, chew softly on the opposite side for 24 hours.'] },
              { heading: 'Sensitivity & Oral Care', items: ['Brief sensitivity to cold, heat, or pressure can be normal for several days and should gradually fade.', 'Brush and floss normally around the restored tooth.'] },
              { heading: 'When to Call Us', items: ['Call the clinic if your bite feels too high or uncomfortable after numbness wears off, if the filling feels rough or chipped, or if sensitivity lasts more than 2 weeks.'] }
            ]
          }
        };

        function detectDefaultPostOpKey() {
          var sec2 = document.getElementById('section2');
          var txt = sec2 ? String(sec2.textContent || '').toLowerCase() : '';
          if (/extract/.test(txt)) return 'extraction';
          if (/root\s*canal|\brct\b/.test(txt)) return 'rct';
          if (/crown|bridge/.test(txt)) return 'crown';
          if (/scal/.test(txt)) return 'scaling';
          if (/fill/.test(txt)) return 'filling';
          return 'extraction';
        }

        function buildPostOpSheetHtml(key) {
          var guide = POST_OP_GUIDES[key] || POST_OP_GUIDES.extraction;
          var doc = window.__DENTAGRAM_DOCTOR__ || {};
          var clinicName = doc.clinicName || 'Dentagram Dental Clinic';
          var docName = doc.name ? String(doc.name) : '';
          var docLine = [docName, doc.qualification, doc.registrationNo ? ('Reg. No: ' + doc.registrationNo) : ''].filter(Boolean).join(' \u00B7 ');
          var contactLine = [doc.address, doc.city, doc.phone ? ('Tel: ' + doc.phone) : ''].filter(Boolean).join(' \u00B7 ');
          var logoUrl = String(doc.clinicLogoUrl || '').trim();
          var pName = (currentPatient && currentPatient.fullName) || 'Patient';
          var pFile = (currentPatient && currentPatient.fileNumber) || '';
          var todayTxt = todayDDMMYYYY();
          var sectionsHtml = guide.sections.map(function (sec) {
            return '<section class="ui-postop-section">' +
              '<h2 class="ui-postop-heading">' + esc(sec.heading) + '</h2>' +
              '<ul class="ui-postop-list">' + sec.items.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('') + '</ul>' +
            '</section>';
          }).join('');
          return '<div class="ui-invoice-sheet">' +
            '<header class="ui-invoice-header">' +
              (logoUrl ? '<img src="' + esc(logoUrl) + '" alt="' + esc(clinicName) + ' logo" class="ui-invoice-logo">' : '') +
              '<h1 class="ui-invoice-clinic-name">' + esc(clinicName) + '</h1>' +
              (docLine ? '<div class="ui-invoice-doc-line">' + esc(docLine) + '</div>' : '') +
              (contactLine ? '<div class="ui-invoice-clinic-sub">' + esc(contactLine) + '</div>' : '') +
            '</header>' +
            '<div class="ui-invoice-badge-bar">POST-OP CARE INSTRUCTIONS</div>' +
            '<div class="ui-invoice-meta-grid">' +
              '<div class="ui-invoice-meta-col"><div><span class="ui-invoice-meta-label">Patient:</span> <strong>' + esc(pName) + '</strong></div>' +
              (pFile ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">File #:</span> ' + esc(pFile) + '</div>' : '') + '</div>' +
              '<div class="ui-invoice-meta-col ui-invoice-meta-col-right"><div class="tabular-nums"><span class="ui-invoice-meta-label">Date:</span> ' + esc(todayTxt) + '</div></div>' +
            '</div>' +
            '<h2 class="ui-postop-title">' + esc(guide.title) + '</h2>' +
            sectionsHtml +
            '<div class="ui-invoice-footer">' +
              '<div class="small text-muted">For questions or urgent concerns, please contact ' + esc(clinicName) + (doc.phone ? (' at ' + esc(doc.phone)) : '') + '.</div>' +
              '<div class="ui-invoice-sig"><div class="ui-invoice-sig-line"></div><div class="small text-muted">Clinician Signature</div></div>' +
            '</div>' +
          '</div>';
        }

        if (postOpBtn) {
          var openPostOpSheet = function () {
            var key = (postOpSel && postOpSel.value) || detectDefaultPostOpKey();
            var guide = POST_OP_GUIDES[key] || POST_OP_GUIDES.extraction;
            var sheetHtml = buildPostOpSheetHtml(key);
            var w = window.open('', '_blank', 'width=820,height=760');
            if (!w) {
              var titleEl = document.getElementById('dcClinicalModalTitle');
              var bodyEl = document.getElementById('dcClinicalModalBody');
              if (titleEl) titleEl.textContent = guide.title;
              if (bodyEl && window.uiOpenModal) {
                swapHtml(bodyEl, '<div class="small text-muted mb-2">Pop-ups are blocked. Allow pop-ups for direct printing, or press Ctrl+P to print this guide.</div>' + sheetHtml);
                window.uiOpenModal('#dcClinicalModal', postOpBtn);
              } else {
                window.print();
              }
              return;
            }
            var assetHash = (document.querySelector('meta[name="ui-asset-hash"]') && document.querySelector('meta[name="ui-asset-hash"]').content) || '';
            var vQs = assetHash ? ('?v=' + encodeURIComponent(assetHash)) : '';
            var origin = (window.location && window.location.origin) ? window.location.origin : '';
            w.document.open();
            w.document.write(
              '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + esc(guide.title) + '</title>' +
              '<link rel="stylesheet" href="' + esc(origin + '/ui/tokens.css' + vQs) + '">' +
              '<link rel="stylesheet" href="' + esc(origin + '/ui/ui.css' + vQs) + '">' +
              '</head><body class="ui-print-popup ui-print-popup-centered">' + sheetHtml + '</body></html>'
            );
            w.document.close();
            var didPrint = false;
            function triggerPrint() {
              if (didPrint) return;
              didPrint = true;
              try { w.focus(); w.print(); } catch (_e) {}
            }
            try { w.addEventListener('load', triggerPrint); } catch (_e) {}
            setTimeout(triggerPrint, 350);
          };
          postOpBtn.addEventListener('click', openPostOpSheet);
          var headerPostOpBtn = document.getElementById('dcHeaderPostOpBtn');
          if (headerPostOpBtn) {
            headerPostOpBtn.addEventListener('click', function () {
              if (postOpSel) postOpSel.value = detectDefaultPostOpKey();
              openPostOpSheet();
            });
          }
        }
        var peakNextLink = document.getElementById('dcPeakNextPatient');
        var railPostActions = document.getElementById('dcRailPostActions');
        var railWaReceipt = document.getElementById('dcRailWhatsAppReceipt');
        var railBookRecallBtn = document.getElementById('dcRailBookRecallBtn');
        var railNextLink = document.getElementById('dcRailNextPatientLink');
        var railPayAmtInp = document.getElementById('dcRailPayAmount');
        var railPayModeSel = document.getElementById('dcRailPayMode');
        if (peakPrintBtn) {
          peakPrintBtn.addEventListener('click', function () {
            var triggerRxPrint = function () {
              var sec3 = document.getElementById('section3');
              var rxPrintBtn = sec3 && sec3.querySelector('.js-rx-print');
              if (rxPrintBtn) {
                rxPrintBtn.click();
              } else if (window.uiNotify) {
                window.uiNotify('Add at least one prescription before printing.', 'error');
              }
            };
            var sec3El = document.getElementById('section3');
            var existingBtn = sec3El && sec3El.querySelector('.js-rx-print');
            if (existingBtn) {
              triggerRxPrint();
              return;
            }
            var t3 = document.getElementById('tab3');
            if (!t3) {
              triggerRxPrint();
              return;
            }
            Promise.resolve(activateTab(t3)).then(function (ok) {
              if (ok === false) return;
              requestAnimationFrame(triggerRxPrint);
            });
          });
        }
        if (peakReceiptBtn) peakReceiptBtn.addEventListener('click', function () { var t4 = document.getElementById('tab4'); if (t4) activateTab(t4); });
        function openRecallQuickBook(customDays) {
          var daysNum = (typeof customDays === 'number' && Number.isFinite(customDays) && customDays > 0) ? customDays : 7;
          var d = new Date(Date.now() + daysNum * 86400000);
          var ddmm = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
          var fuInp = document.getElementById('followDate');
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({ patientId: pid, patientName: currentPatient ? currentPatient.fullName : '', date: (typeof customDays === 'number' ? ddmm : ((fuInp && fuInp.value.trim()) || ddmm)) });
          }
        }
        if (peakRecallBtn) peakRecallBtn.addEventListener('click', function () { openRecallQuickBook(); });
        if (railBookRecallBtn) railBookRecallBtn.addEventListener('click', function () { openRecallQuickBook(); });
        qsa('.js-dc-peak-recall').forEach(function (rb) {
          rb.addEventListener('click', function () {
            openRecallQuickBook(Number(rb.getAttribute('data-recall-days') || 7));
          });
        });
        var postOpWaBtn = document.getElementById('dcPostOpWaBtn');
        if (postOpWaBtn) {
          postOpWaBtn.addEventListener('click', function () {
            var mob = currentPatient ? String(currentPatient.mobile || '').replace(/\D/g, '') : '';
            var dial = getDialCode();
            var waPhone = mob.length === 10 ? (dial + mob) : mob;
            if (!waPhone || waPhone.length < 7) {
              if (window.uiNotify) window.uiNotify('Add patient mobile number to send WhatsApp Post-Op Care.', 'error');
              return;
            }
            var procKey = (postOpSel && postOpSel.value) || detectDefaultPostOpKey();
            var langSel = document.querySelector('.js-rx-lang-select');
            var lang = (langSel && langSel.value) || 'en';
            var msg = '';
            if (typeof window.uiFormatWhatsAppPostOp === 'function') {
              msg = window.uiFormatWhatsAppPostOp(procKey, lang, currentPatient ? currentPatient.fullName : '');
            } else {
              var g = POST_OP_GUIDES[procKey] || POST_OP_GUIDES.extraction;
              msg = g.title + '\n' + g.sections.map(function (s) { return s.heading + ': ' + s.items.join(' '); }).join('\n');
            }
            window.open('https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
          });
        }

        function updatePeakWaLink(fDate, paidAmt) {
          var mob = currentPatient ? String(currentPatient.mobile || '').replace(/\D/g, '') : '';
          var dial = getDialCode();
          var waPhone = mob.length === 10 ? (dial + mob) : mob;
          var hasPhone = Boolean(waPhone && waPhone.length >= 7);
          var clinicName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
          var sym = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '₹';
          var msg = 'Thank you for visiting ' + clinicName +
            (paidAmt ? ('. Payment received: ' + sym + paidAmt + '.') : '.') +
            (fDate ? (' Your follow-up is scheduled for ' + fDate + '.') : '');
          var waHref = hasPhone ? ('https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(msg)) : '#';
          [peakWaLink, railWaReceipt].forEach(function (el) {
            if (!el) return;
            el.href = waHref;
            el.classList.toggle('disabled', !hasPhone);
            el.setAttribute('aria-disabled', hasPhone ? 'false' : 'true');
            if (el === railWaReceipt) el.classList.toggle('d-none', !hasPhone);
            if (!hasPhone) el.title = 'Add patient mobile number to send WhatsApp message';
            else el.removeAttribute('title');
          });
        }

        if (peakWaLink) {
          peakWaLink.addEventListener('click', function (ev) {
            if (peakWaLink.getAttribute('aria-disabled') === 'true') {
              ev.preventDefault();
              if (window.uiNotify) window.uiNotify('Patient mobile number is missing — add mobile before sending WhatsApp.', 'error');
            }
          });
        }

        function recordConsultationPayment(targetPid, amt, mode) {
          return fetch('/patient/getaddbill?patientID=' + encodeURIComponent(targetPid) + '&format=json&_ts=' + Date.now(), {
            headers: { 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store'
          })
            .then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            })
            .then(function (bw) {
              if (!bw.ok || (bw.data && bw.data.ok === false)) {
                throw new Error((bw.data && bw.data.error) || 'Could not look up pending invoices.');
              }
              var bills = (bw.data && Array.isArray(bw.data.bills)) ? bw.data.bills : [];
              var unpaid = bills.filter(function (b) {
                if (!b || !b.id) return false;
                if (String(b.status || '').toLowerCase() === 'voided') return false;
                var bal = Number(b.balance != null ? b.balance : (Number(b.total || b.amount || 0) - Number(b.paid || 0)));
                return Number.isFinite(bal) && bal > 0;
              });
              if (!unpaid.length) {
                var card4 = document.getElementById('dcRailCard4');
                if (card4) card4.open = true;
                throw new Error('No pending invoice found. Create an invoice in Billing first.');
              }
              var targetBill = unpaid.find(function (b) {
                var bal = Number(b.balance != null ? b.balance : (Number(b.total || b.amount || 0) - Number(b.paid || 0)));
                return bal >= amt;
              }) || unpaid[0];
              return fetch('/patient/addpayment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ billId: targetBill.id, amount: amt, mode: mode })
              }).then(function (pr) {
                return pr.json().catch(function () { return {}; }).then(function (pd) { return { ok: pr.ok, data: pd }; });
              });
            })
            .then(function (pw) {
              if (!pw.ok || (pw.data && pw.data.ok === false)) {
                throw new Error((pw.data && pw.data.error) || 'Could not record payment.');
              }
              return pw.data;
            });
        }

        var peakPayBtn = document.getElementById('dcPeakPayBtn');
        var peakPayAmtInp = document.getElementById('dcPeakPayAmount');
        var peakPayMethodSel = document.getElementById('dcPeakPayMethod');
        if (peakPayBtn && peakPayAmtInp) {
          peakPayBtn.addEventListener('click', function () {
            var amt = Number(peakPayAmtInp.value || 0);
            var mode = (peakPayMethodSel && peakPayMethodSel.value) || 'UPI / GPay';
            if (!Number.isFinite(amt) || amt <= 0) {
              if (window.uiNotify) window.uiNotify('Enter a valid payment amount.', 'error');
              peakPayAmtInp.focus();
              return;
            }
            peakPayBtn.disabled = true;
            recordConsultationPayment(pid, amt, mode)
              .then(function () {
                var fDate = (document.getElementById('followDate') || {}).value || '';
                updatePeakWaLink(fDate, amt);
                refreshConsultBillingPane();
                if (window.dentagramSync) window.dentagramSync.notify('billing');
                if (window.uiNotify) window.uiNotify('Payment recorded — WhatsApp receipt ready.', 'success');
              })
              .catch(function (err) {
                reportErr(err, 'Could not record payment.');
              })
              .finally(function () { peakPayBtn.disabled = false; });
          });
        }

        var peakWaReceiptBtn = document.getElementById('dcPeakWaReceiptBtn');
        if (peakWaReceiptBtn) {
          peakWaReceiptBtn.addEventListener('click', function () {
            var fDate = (document.getElementById('followDate') || {}).value || '';
            var amt = peakPayAmtInp ? Number(peakPayAmtInp.value || 0) : 0;
            updatePeakWaLink(fDate, amt > 0 ? amt : 0);
            if (peakWaLink && peakWaLink.getAttribute('aria-disabled') !== 'true') {
              window.open(peakWaLink.href, '_blank', 'noopener,noreferrer');
            } else if (window.uiNotify) {
              window.uiNotify('Patient mobile number is missing.', 'error');
            }
          });
        }

        completeBtn.addEventListener('click', function () {
          var btn = this;
          if (btn.disabled) return;
          var fDate = (document.getElementById('followDate') || {}).value || '';
          var cid = (document.getElementById('consultationID') || {}).value || String(Date.now());
          var cDate = (document.getElementById('consultationDate') || {}).value || todayDDMMYYYY();
          var urlParams = new URLSearchParams(window.location.search);
          var apptIdParam = (urlParams.get('appointmentid') || urlParams.get('appointmentID') || '').trim();

          var showPeakBar = function (nextPatient, paidAmt) {
            if (postOpSel) postOpSel.value = detectDefaultPostOpKey();
            if (peakBar) {
              peakBar.classList.remove('d-none');
              peakBar.classList.add('d-flex');
            }
            if (railPostActions) {
              railPostActions.classList.remove('d-none');
              railPostActions.classList.add('d-flex');
            }
            updatePeakWaLink(fDate, paidAmt || 0);
            [peakNextLink, railNextLink].forEach(function (lnk) {
              if (!lnk) return;
              if (nextPatient && nextPatient.id) {
                lnk.href = '/dental/consultation?patientid=' + encodeURIComponent(String(nextPatient.id));
                lnk.textContent = 'Next Patient: ' + String(nextPatient.name || 'Patient') + ' \u2192';
                lnk.classList.remove('d-none');
              } else {
                lnk.classList.add('d-none');
              }
            });
          };

          var syncStickyCompleteUi = function (state) {
            var sBtn = document.getElementById('dcStickyCompleteBtn');
            if (!sBtn) return;
            if (state === 'saving') {
              sBtn.disabled = true;
              sBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1" aria-hidden="true"></i>Saving...';
            } else if (state === 'completed') {
              sBtn.disabled = true;
              sBtn.innerHTML = '<i class="fas fa-check mr-1" aria-hidden="true"></i>Completed';
              sBtn.classList.remove('btn-primary');
              sBtn.classList.add('btn-success');
            } else {
              sBtn.disabled = false;
              sBtn.innerHTML = origCompleteHtml;
              sBtn.classList.add('btn-primary');
              sBtn.classList.remove('btn-success');
            }
          };

          var resetUiAfterReopen = function () {
            btn.disabled = false;
            btn.innerHTML = origCompleteHtml;
            btn.classList.add('btn-primary');
            btn.classList.remove('btn-success');
            syncStickyCompleteUi('idle');
            if (peakBar) { peakBar.classList.add('d-none'); peakBar.classList.remove('d-flex'); }
            if (railPostActions) { railPostActions.classList.add('d-none'); railPostActions.classList.remove('d-flex'); }
            if (peakUndoBtn) peakUndoBtn.classList.add('d-none');
            if (peakNextLink) peakNextLink.classList.add('d-none');
            if (railNextLink) railNextLink.classList.add('d-none');
          };

          var reopenConsultation = function () {
            if (peakUndoBtn) peakUndoBtn.disabled = true;
            fetch('/dental/reopenconsultation', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({
                consultationID: cid,
                patientID: pid,
                appointmentID: apptIdParam || undefined
              })
            })
              .then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
              })
              .then(function (wrap) {
                if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                  throw new Error((wrap.data && wrap.data.error) || 'Could not reopen consultation.');
                }
                resetUiAfterReopen();
                if (window.dentagramSync) window.dentagramSync.notify('consultation');
                if (window.uiNotify) window.uiNotify('Consultation reopened.', 'success');
              })
              .catch(function (err) {
                reportErr(err, 'Could not reopen consultation.');
              })
              .finally(function () {
                if (peakUndoBtn) peakUndoBtn.disabled = false;
              });
          };

          btn.disabled = true;
          btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-1" aria-hidden="true"></i>Saving...';
          syncStickyCompleteUi('saving');
          Promise.resolve(typeof window.dcFlushExamIfDirty === 'function' ? window.dcFlushExamIfDirty() : null)
            .catch(function (examErr) {
              reportErr(examErr, 'Clinical exam notes could not be flushed before completing.');
            })
            .then(function () {
              return dcFlushPendingPrescriptionIfDirty();
            })
            .then(function (rxRes) {
              if (rxRes === 'blocked') {
                var blockedErr = new Error('Review the prescription allergy warning before completing.');
                blockedErr.isBlocked = true;
                throw blockedErr;
              }
              return fetch('/dental/completeconsultation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  consultationID: cid,
                  patientID: pid,
                  appointmentID: apptIdParam || undefined,
                  consultationDate: cDate,
                  followupDate: fDate,
                  selectChart: (document.getElementById('selectChart') || {}).value || 'adult'
                })
              });
            }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
            }).then(function (wrap) {
              if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                var cErr = new Error((wrap.data && wrap.data.error) || (wrap.status >= 500 ? ('Server error (HTTP ' + wrap.status + '). Please try again.') : 'Could not complete consultation.'));
                cErr.status = wrap.status || 400;
                throw cErr;
              }
              btn.innerHTML = '<i class="fas fa-check mr-1" aria-hidden="true"></i>Completed';
              btn.classList.remove('btn-primary');
              btn.classList.add('btn-success');
              syncStickyCompleteUi('completed');
              if (peakUndoBtn) {
                peakUndoBtn.classList.remove('d-none');
                peakUndoBtn._dcReopenFn = reopenConsultation;
                if (!peakUndoBtn.dataset.dcUndoBound) {
                  peakUndoBtn.dataset.dcUndoBound = '1';
                  peakUndoBtn.addEventListener('click', function () {
                    if (typeof peakUndoBtn._dcReopenFn === 'function') peakUndoBtn._dcReopenFn();
                  });
                }
              }
              if (window.dentagramSync) window.dentagramSync.notify('consultation');
              if (window.uiRefreshDashboardKpis) window.uiRefreshDashboardKpis();
              var optAmt = railPayAmtInp ? Number(railPayAmtInp.value || 0) : 0;
              var optMode = (railPayModeSel && railPayModeSel.value) || 'UPI / GPay';
              var finalizeUi = function (recordedAmt) {
                showPeakBar(wrap.data && wrap.data.nextPatient, recordedAmt);
                if (window.uiNotify) window.uiNotify(recordedAmt > 0 ? 'Visit saved & payment recorded.' : 'Visit saved.', 'success');
                var histTab = document.getElementById('tab6');
                if (histTab && histTab.classList.contains('active')) activateTab(histTab);
              };
              if (Number.isFinite(optAmt) && optAmt > 0) {
                recordConsultationPayment(pid, optAmt, optMode)
                  .then(function () {
                    if (railPayAmtInp) railPayAmtInp.value = '';
                    refreshConsultBillingPane();
                    if (window.dentagramSync) window.dentagramSync.notify('billing');
                    finalizeUi(optAmt);
                  })
                  .catch(function (pErr) {
                    reportErr(pErr, 'Visit saved, but payment was not recorded.');
                    finalizeUi(0);
                  });
              } else {
                finalizeUi(0);
              }
            }).catch(function (err) {
              btn.disabled = false;
              btn.innerHTML = origCompleteHtml;
              syncStickyCompleteUi('idle');
              if (err && err.isBlocked) return;
              if (err && err.status === 401) {
                if (window.uiNotify) window.uiNotify('Session expired. Sign in in a new tab to preserve your consultation draft, then retry.', 'error');
                return;
              }
              reportErr(err, 'Could not complete consultation.');
            });
        });
      }

      syncRailResponsiveLayout();
      var resizeTimer = null;
      window.addEventListener('resize', function () {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(syncRailResponsiveLayout, 100);
      });
    });
  })();
