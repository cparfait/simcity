// Facturation / Contrôle (port des scripts de ?page=invoices) : filtres soumis au
// changement, courbes d'évolution, graphiques mixtes avec repères de détention, lignes
// dépliables, seuils d'alerte. Chargé après /vendor/chart.umd.min.js.
(function () {
  'use strict';
  // Compte rendu du dernier dépôt : affiché une seule fois.
  document.cookie = 'simcity_rapport_factures=; Max-Age=0; path=/facturation; SameSite=Lax';

  document.addEventListener('change', function (ev) {
    if (ev.target.matches && ev.target.matches('select[data-soumettre]')) ev.target.form.submit();
  });
  document.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-deplier]');
    if (tr && !ev.target.closest('a')) {
      var c = tr.querySelector('.zb-chev');
      if (c) { c.classList.toggle('bi-chevron-right'); c.classList.toggle('bi-chevron-down'); }
      document.querySelectorAll('.' + tr.getAttribute('data-deplier')).forEach(function (r) {
        r.style.display = r.style.display === 'none' ? '' : 'none';
      });
      return;
    }
    if (ev.target.closest('[data-action="bascule-seuils"]')) {
      var s = document.getElementById('inv-thresholds');
      if (s) s.style.display = s.style.display === 'none' ? 'block' : 'none';
    }
  });

  if (!window.Chart) return;
  var Chart = window.Chart;
  var css = getComputedStyle(document.documentElement);
  var lire = function (n, d) { return (css.getPropertyValue(n) || '').trim() || d; };
  var primaire = lire('--primary', '#4f46e5'), axe = lire('--text2', '#64748b'),
    grille = lire('--border', '#e2e8f0'), fort = lire('--text-strong', '#0f172a');
  var lireSpec = function (el, a) { try { return JSON.parse(el.getAttribute(a)); } catch (e) { return null; } };
  var entier = function (v) { return Math.round(v).toLocaleString('fr-FR'); };

  // ── Courbes d'évolution : aire remplie, dernier mois en gras, trous conservés ──
  document.querySelectorAll('canvas[data-evol]').forEach(function (el) {
    var g = lireSpec(el, 'data-evol');
    if (!g) return;
    var dernier = g.data.length - 1;
    var fmt = g.unite === 'eur'
      ? function (v) { return entier(v) + ' €'; }
      : function (v) { return entier(v) + (Math.abs(v) > 1 ? ' lignes' : ' ligne'); };
    var bulle = g.unite === 'eur'
      ? function (c) { return fmt(c.parsed.y) + ' HT' + (g.nb && g.nb[c.dataIndex] ? ' · ' + g.nb[c.dataIndex] + ' lignes' : ''); }
      : function (c) { return fmt(c.parsed.y) + ' facturée' + (c.parsed.y > 1 ? 's' : ''); };
    new Chart(el, {
      type: 'line',
      data: { labels: g.labels, datasets: [{ data: g.data, borderColor: primaire, backgroundColor: primaire + '1f', fill: true,
        tension: 0.3, borderWidth: 2, pointRadius: 3.5, pointBackgroundColor: primaire, pointBorderWidth: 0, spanGaps: false }] },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { label: bulle } } },
        scales: {
          x: { grid: { display: false }, border: { display: false },
            ticks: { color: function (c) { return c.index === dernier ? fort : axe; },
              font: function (c) { return { size: 11, weight: c.index === dernier ? '700' : '400' }; } } },
          y: { beginAtZero: true, border: { display: false }, grid: { color: grille },
            ticks: { color: axe, font: { size: 11 }, precision: 0, callback: function (v) { return fmt(v); } } }
        } }
    });
  });

  // ── Repères de détention : bande grisée avant la prise en main, trait à la bascule ──
  var bord = function (x, zone, i) {
    if (i <= 0) return zone.left;
    return (x.getPixelForValue(i) + x.getPixelForValue(i - 1)) / 2;
  };
  var reperes = {
    id: 'simcityOwnMark',
    beforeDatasetsDraw: function (chart, args, opts) {
      var x = chart.scales.x, zone = chart.chartArea, ctx = chart.ctx;
      ((opts && opts.marks) || []).forEach(function (m) {
        if (!m.shade) return;
        var px = bord(x, zone, m.i);
        if (px <= zone.left + 1) return;
        ctx.save();
        ctx.fillStyle = 'rgba(148,163,184,.16)';
        ctx.fillRect(zone.left, zone.top, Math.min(px, zone.right) - zone.left, zone.bottom - zone.top);
        ctx.restore();
      });
    },
    afterDatasetsDraw: function (chart, args, opts) {
      var x = chart.scales.x, zone = chart.chartArea, ctx = chart.ctx;
      ((opts && opts.marks) || []).forEach(function (m, n) {
        var px = bord(x, zone, m.i);
        if (px < zone.left - 1 || px > zone.right + 1) return;
        var couleur = m.color || '#10b981';
        ctx.save();
        ctx.strokeStyle = couleur; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(px, zone.top); ctx.lineTo(px, zone.bottom); ctx.stroke();
        ctx.setLineDash([]);
        if (m.txt) {
          ctx.font = '600 11px system-ui, -apple-system, sans-serif';
          var w = ctx.measureText(m.txt).width + 12;
          var bx = (px + w + 4 <= zone.right) ? px + 4 : Math.max(zone.left, px - w - 4);
          var by = zone.top + 4 + (n % 3) * 21;
          ctx.fillStyle = couleur; ctx.globalAlpha = 0.92; ctx.fillRect(bx, by, w, 18);
          ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
          ctx.fillText(m.txt, bx + 6, by + 9);
        }
        ctx.restore();
      });
    }
  };
  document.querySelectorAll('canvas[data-combo]').forEach(function (el) {
    var g = lireSpec(el, 'data-combo');
    if (!g) return;
    new Chart(el, {
      data: { labels: g.labels, datasets: [
        { type: 'bar', label: 'Data (Go)', yAxisID: 'y', data: g.data, backgroundColor: 'rgba(79,70,229,.55)', borderRadius: 4 },
        { type: 'bar', label: 'Appels (h)', yAxisID: 'y', data: g.appels, backgroundColor: 'rgba(8,145,178,.55)', borderRadius: 4 },
        { type: 'line', label: 'Coût total € HT', yAxisID: 'y2', data: g.cout, borderColor: '#f59e0b', backgroundColor: '#f59e0b', tension: 0.25 }
      ] },
      plugins: [reperes],
      options: { responsive: true, maintainAspectRatio: false,
        scales: { x: { ticks: { color: axe }, grid: { display: false } },
          y: { beginAtZero: true, position: 'left', ticks: { color: axe }, grid: { color: grille } },
          y2: { beginAtZero: true, position: 'right', ticks: { color: '#f59e0b' }, grid: { display: false } } },
        plugins: { legend: { labels: { color: axe } }, simcityOwnMark: { marks: g.marques || [] } } }
    });
  });

  // Un canvas replié a une taille nulle : redimensionné à l'ouverture.
  document.querySelectorAll('details.acc').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (!d.open) return;
      d.querySelectorAll('canvas').forEach(function (c) { var ch = Chart.getChart(c); if (ch) ch.resize(); });
    });
  });
})();
