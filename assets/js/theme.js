/* Set the colour theme before first paint (no flash of the wrong theme). */
(function () {
  'use strict';
  var theme = null;
  try {
    theme = window.localStorage.getItem('tm-theme');
  } catch (e) {
    theme = null;
  }
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
