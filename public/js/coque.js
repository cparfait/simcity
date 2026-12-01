// Coque de l'application (port des fonctions globales d'index.php) : thème clair /
// sombre, menu latéral mobile, rafraîchissement après signature d'un bon dans un
// autre onglet. Délégation d'événements (data-action) : la CSP interdit les
// attributs onclick.
(function () {
  function appliquerTheme(t) {
    var sombre = t === 'dark';
    document.documentElement.setAttribute('data-theme', sombre ? 'dark' : 'light');
    try { localStorage.setItem('pm_theme', sombre ? 'dark' : 'light'); } catch (e) {}
    // Lune en clair (→ passer en sombre), soleil en sombre (→ passer en clair).
    var cls = sombre ? 'bi bi-sun js-theme-icon' : 'bi bi-moon js-theme-icon';
    document.querySelectorAll('.js-theme-icon').forEach(function (i) { i.className = cls; });
  }
  function themeCourant() {
    try { return localStorage.getItem('pm_theme') || 'light'; } catch (e) { return 'light'; }
  }
  function menu(ouvrir) {
    var s = document.getElementById('sidebar');
    var o = document.getElementById('sidebar-overlay');
    if (s) s.classList.toggle('open', ouvrir);
    if (o) o.classList.toggle('open', ouvrir);
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.getAttribute('data-action');
    if (action === 'theme') appliquerTheme(themeCourant() === 'dark' ? 'light' : 'dark');
    else if (action === 'menu-ouvrir') menu(true);
    else if (action === 'menu-fermer') menu(false);
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-action="theme"]')) {
      e.preventDefault();
      appliquerTheme(themeCourant() === 'dark' ? 'light' : 'dark');
    }
  });
  window.addEventListener('storage', function (e) {
    if (e.key === 'simcity_bon_signed') location.reload();
  });

  appliquerTheme(themeCourant());
})();
