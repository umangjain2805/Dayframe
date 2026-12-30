// Applies the last-used theme before the app's JS loads, so light/custom themes don't
// flash dark on New Tab. Kept tiny and external (MV3 CSP forbids inline scripts).
try {
  var p = JSON.parse(localStorage.getItem('dayframe:paint') || 'null');
  if (p && p.vars) {
    var r = document.documentElement;
    r.classList.toggle('theme-light', !!p.light);
    r.classList.toggle('theme-dark', !p.light);
    for (var k in p.vars) if (/^--[a-z0-9-]+$/.test(k)) r.style.setProperty(k, String(p.vars[k]));
  }
} catch (e) {
  /* ignore */
}
