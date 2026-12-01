// Graphiques Chart.js décrits côté serveur : chaque <canvas data-graphique='{…}'> porte sa
// spécification (type, libellés, séries, lien au clic). Port des scripts de
// ?page=dashboard et ?page=stats. Chargé après /vendor/chart.umd.min.js.
(function () {
  'use strict';
  if (!window.Chart) return;
  var PAL = ['#4f46e5', '#2563eb', '#7c3aed', '#d97706', '#059669', '#dc2626', '#0891b2', '#db2777', '#65a30d', '#ea580c'];
  // Couleurs d'axe et couleur principale lues sur le thème courant.
  var css = getComputedStyle(document.documentElement);
  var lire = function (n, d) { return (css.getPropertyValue(n) || '').trim() || d; };
  var AXE = lire('--text2', '#64748b'), GRILLE = lire('--border', 'rgba(148,163,184,.15)'), PRIMAIRE = lire('--primary', '#4f46e5');

  document.querySelectorAll('canvas[data-graphique]').forEach(function (el) {
    var g;
    try { g = JSON.parse(el.getAttribute('data-graphique')); } catch (e) { return; }
    if (!g || !g.labels || !g.labels.length) return;
    var liens = g.liens || {};
    var clic = (g.lien || g.liens) ? {
      onClick: function (e, a) {
        if (!a.length) return;
        var l = g.labels[a[0].index];
        var url = liens[l] || (g.lien ? g.lien + encodeURIComponent(l) : null);
        if (url) location.href = url;
      },
      onHover: function (e, a) { e.native.target.style.cursor = a.length ? 'pointer' : 'default'; }
    } : {};
    var options = { responsive: true, maintainAspectRatio: false };
    Object.keys(clic).forEach(function (k) { options[k] = clic[k]; });
    var datasets = g.datasets.map(function (d, i) {
      var c = d.backgroundColor || (g.type === 'doughnut' ? PAL : (i === 0 ? PRIMAIRE : PAL[(i + 2) % PAL.length]));
      return { label: d.label, data: d.data, backgroundColor: c, borderWidth: 0, borderRadius: g.type === 'bar' ? 4 : 0 };
    });
    if (g.type === 'doughnut') {
      options.plugins = { legend: { position: 'bottom', labels: { color: AXE, boxWidth: 12, padding: 10 } } };
    } else {
      options.indexAxis = g.horizontal ? 'y' : 'x';
      options.scales = {
        x: { beginAtZero: true, ticks: { color: AXE, precision: 0 }, grid: { color: GRILLE } },
        y: { beginAtZero: true, ticks: { color: AXE, precision: 0 }, grid: { color: GRILLE } }
      };
      options.plugins = { legend: { display: datasets.length > 1, labels: { color: AXE } } };
    }
    new window.Chart(el, { type: g.type, data: { labels: g.labels, datasets: datasets }, options: options });
  });
})();
