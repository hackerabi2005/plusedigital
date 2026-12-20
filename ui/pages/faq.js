(function () {
      var input = document.getElementById('faqSearchInput');
      var countEl = document.getElementById('faqMatchCount');
      var emptyEl = document.getElementById('faqEmptyMsg');
      var items = Array.prototype.slice.call(document.querySelectorAll('.faq-item'));
      if (!input || !items.length) return;
      input.addEventListener('input', function () {
        var q = String(input.value || '').trim().toLowerCase();
        var shown = 0;
        items.forEach(function (el) {
          var match = !q || el.textContent.toLowerCase().indexOf(q) !== -1;
          el.style.display = match ? '' : 'none';
          if (match) {
            shown += 1;
            if (q) el.open = true;
          }
        });
        if (countEl) countEl.textContent = shown + (shown === 1 ? ' topic' : ' topics');
        if (emptyEl) emptyEl.style.display = shown === 0 ? 'block' : 'none';
      });
    })();
