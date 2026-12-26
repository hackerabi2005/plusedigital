(function(){
          var wrap = document.getElementById('inventoryTableWrap');
          var box = document.getElementById('inventoryInlineEdit');
          var form = document.getElementById('inventoryEditForm');
          if (!wrap || !box || !form) return;
          wrap.addEventListener('click', function(e){
            var btn = e.target.closest('.js-inv-edit');
            if (!btn) return;
            document.getElementById('editInvId').value = btn.getAttribute('data-id') || '';
            document.getElementById('editInvSku').value = btn.getAttribute('data-sku') || '';
            document.getElementById('editInvName').value = btn.getAttribute('data-name') || '';
            document.getElementById('editInvCat').value = btn.getAttribute('data-category') || '';
            document.getElementById('editInvStock').value = btn.getAttribute('data-stock') || '0';
            document.getElementById('editInvUnit').value = btn.getAttribute('data-unit') || 'Boxes';
            document.getElementById('editInvReorder').value = btn.getAttribute('data-reorder') || '5';
            box.style.display = 'block';
            document.getElementById('editInvName').focus();
          });
          function closeInvEdit(refocus) {
            box.style.display = 'none';
            if (refocus) {
              var primaryInp = document.getElementById('invName');
              if (primaryInp && typeof primaryInp.focus === 'function') primaryInp.focus();
            }
          }
          document.getElementById('cancelInvEditBtn').addEventListener('click', function(){ closeInvEdit(true); });
          document.addEventListener('keydown', function(e){
            if (e.key === 'Escape' && box.style.display !== 'none' && window.getComputedStyle(box).display !== 'none') {
              e.preventDefault();
              closeInvEdit(true);
            }
          });
          form.addEventListener('submit', function(e){
            e.preventDefault();
            var sb = form.querySelector('button[type="submit"]');
            if (sb && sb.disabled) return;
            if (sb) { sb.disabled = true; sb.setAttribute('aria-busy', 'true'); }
            var data = Object.fromEntries(new FormData(form).entries());
            fetch('/inventory/update', { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin', body: JSON.stringify(data) })
              .then(function(r){
                return r.text().then(function(txt){
                  if (!r.ok) {
                    var msg = 'Could not update inventory item.';
                    try { var j = JSON.parse(txt); if (j && (j.error || j.message)) msg = j.error || j.message; } catch (_) { if (txt && txt.trim() && txt.trim().charAt(0) !== '<') msg = txt.trim(); }
                    throw new Error(msg);
                  }
                  return txt;
                });
              })
              .then(function(html){
                closeInvEdit(true);
                if (window.uiSwapHtml) {
                  window.uiSwapHtml(wrap, html);
                } else {
                  wrap.innerHTML = html;
                  if (window.htmx) window.htmx.process(wrap);
                }
                if (window.uiNotify) window.uiNotify('Inventory updated', 'success');
              })
              .catch(function(err){
                if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update inventory item.', 'error');
              })
              .finally(function(){
                if (sb) { sb.disabled = false; sb.removeAttribute('aria-busy'); }
              });
          });
        })();
