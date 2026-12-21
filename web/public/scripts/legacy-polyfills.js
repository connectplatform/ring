/* First-party ES5 polyfills for engines below the Next.js 16 floor. Never polyfill.io. */
(function () {
  if (typeof Object.hasOwn !== 'function') {
    Object.hasOwn = function (object, key) {
      return Object.prototype.hasOwnProperty.call(Object(object), key);
    };
  }

  if (typeof Array.prototype.at !== 'function') {
    Array.prototype.at = function (index) {
      var n = Math.trunc(index) || 0;
      if (n < 0) n += this.length;
      if (n < 0 || n >= this.length) return undefined;
      return this[n];
    };
  }

  if (typeof String.prototype.at !== 'function') {
    String.prototype.at = function (index) {
      var n = Math.trunc(index) || 0;
      if (n < 0) n += this.length;
      if (n < 0 || n >= this.length) return undefined;
      return this.charAt(n);
    };
  }

  if (typeof String.prototype.replaceAll !== 'function') {
    String.prototype.replaceAll = function (search, replace) {
      if (search instanceof RegExp) {
        if (!search.global) {
          throw new TypeError('String.prototype.replaceAll called with a non-global RegExp argument');
        }
        return this.replace(search, replace);
      }
      var needle = String(search);
      if (typeof replace === 'function') {
        var out = '';
        var from = 0;
        var at;
        var step = needle.length || 1;
        while ((at = this.indexOf(needle, from)) !== -1) {
          out += this.slice(from, at) + replace(needle, at, String(this));
          from = at + step;
        }
        return out + this.slice(from);
      }
      return this.split(needle).join(String(replace));
    };
  }

  if (typeof Promise !== 'undefined' && typeof Promise.allSettled !== 'function') {
    Promise.allSettled = function (iterable) {
      return Promise.all(
        Array.prototype.map.call(iterable, function (item) {
          return Promise.resolve(item).then(
            function (value) {
              return { status: 'fulfilled', value: value };
            },
            function (reason) {
              return { status: 'rejected', reason: reason };
            }
          );
        })
      );
    };
  }
})();
