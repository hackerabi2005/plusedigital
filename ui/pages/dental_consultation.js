if (!window.$) {
      window.$ = function (arg) {
        if (typeof arg === 'function') document.addEventListener('DOMContentLoaded', arg);
        var chain = {
          click: function () { return chain; },
          removeClass: function () { return chain; },
          addClass: function () { return chain; },
          attr: function () { return chain; },
          hide: function () { return chain; },
          show: function () { return chain; },
          val: function () { return ''; },
          text: function () { return ''; }
        };
        return chain;
      };
    }
