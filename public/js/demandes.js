// Qualification d'une demande : éditeur du circuit de validation (étapes, circuits
// enregistrés, « Direction du service » en tête, glisser pour réordonner) et
// autocomplétion annuaire du valideur (port des scripts de ?page=requests&view=).
(function () {
  'use strict';
  var table = document.getElementById('circuit-table');
  if (!table) return;
  var corps = table.querySelector('tbody');
  var lire = function (a) { try { return JSON.parse(table.getAttribute(a) || 'null'); } catch (e) { return null; } };
  var CIRCUITS = lire('data-circuits') || {}, DEFAUT = lire('data-defaut') || [], DIRECTION = lire('data-direction');
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };

  function ajouter(e, enTete) {
    var tr = document.createElement('tr');
    tr.innerHTML = '<td class="drag-cell" title="Glisser pour réordonner"><i class="bi bi-grip-vertical"></i></td>' +
      '<td><input type="text" name="step_label[]" placeholder="ex : Direction du service"></td>' +
      '<td class="relatif"><input type="text" class="circuit-name" name="step_name[]" placeholder="Prénom Nom" autocomplete="off"><div class="adp-box circuit-suggest"></div></td>' +
      '<td><input type="email" class="circuit-email" name="step_email[]" placeholder="valideur@collectivite.fr"></td>' +
      '<td><button type="button" class="btn-icon btn-del" title="Retirer cette étape" data-action="circuit-retirer"><i class="bi bi-x-lg"></i></button></td>';
    if (e) {
      tr.querySelector('[name="step_label[]"]').value = e.label || '';
      tr.querySelector('[name="step_name[]"]').value = e.name || '';
      var m = tr.querySelector('[name="step_email[]"]');
      m.value = e.email || '';
      if (!m.value) m.classList.add('champ-manquant');
    }
    if (enTete && corps.firstChild) corps.insertBefore(tr, corps.firstChild); else corps.appendChild(tr);
    return tr;
  }
  function remplir(etapes) {
    corps.innerHTML = '';
    (etapes || []).forEach(function (e) { ajouter(e); });
    if (!corps.children.length) ajouter();
  }
  remplir(DEFAUT);

  var choix = document.getElementById('circuit-preset');
  if (choix) choix.addEventListener('change', function () { remplir(choix.value ? CIRCUITS[choix.value] : DEFAUT); });

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'circuit-ajouter') ajouter();
    else if (a === 'circuit-retirer') el.closest('tr').remove();
    else if (a === 'circuit-direction') {
      var tr = ajouter(DIRECTION, true);
      var nom = tr.querySelector('.circuit-name');
      if (!nom.value) nom.focus();
    }
  });
  table.addEventListener('input', function (ev) {
    if (ev.target.classList.contains('circuit-email')) ev.target.classList.toggle('champ-manquant', !ev.target.value);
  });

  // Glisser-déposer des étapes.
  var tiree = null;
  // La ligne ne devient déplaçable que saisie par sa poignée (le texte des champs reste sélectionnable).
  corps.addEventListener('mousedown', function (ev) {
    var p = ev.target.closest('.drag-cell');
    if (p) p.closest('tr').draggable = true;
  });
  corps.addEventListener('dragstart', function (ev) {
    tiree = ev.target.closest && ev.target.closest('tr');
    if (tiree) ev.dataTransfer.effectAllowed = 'move';
  });
  corps.addEventListener('dragover', function (ev) {
    if (!tiree) return;
    ev.preventDefault();
    var tr = ev.target.closest('tr');
    if (!tr || tr === tiree) return;
    var r = tr.getBoundingClientRect();
    corps.insertBefore(tiree, ev.clientY < r.top + r.height / 2 ? tr : tr.nextSibling);
  });
  corps.addEventListener('dragend', function () { if (tiree) tiree.draggable = false; tiree = null; });

  // Autocomplétion annuaire (AD + référentiel) : remplit le valideur et son e-mail.
  table.addEventListener('input', function (ev) {
    var inp = ev.target;
    if (!inp.classList.contains('circuit-name')) return;
    var boite = inp.parentElement.querySelector('.circuit-suggest');
    var q = inp.value.trim();
    clearTimeout(inp._t);
    if (q.length < 2) { boite.style.display = 'none'; return; }
    inp._t = setTimeout(function () {
      fetch('/api/annuaire?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
        .then(function (r) { return r.json(); }).then(function (items) {
          if (!Array.isArray(items) || !items.length) { boite.style.display = 'none'; return; }
          boite.innerHTML = items.map(function (p, i) {
            return '<div class="adp-item" data-i="' + i + '"><strong>' + esc(p.name) + '</strong>' + (p.source === 'ad' ? ' <span class="txt-info petit">AD</span>' : '') +
              '<br><span class="muted petit">' + esc([p.fonction, p.email].filter(Boolean).join(' · ')) + '</span></div>';
          }).join('');
          boite.style.display = 'block';
          boite.querySelectorAll('.adp-item').forEach(function (el) {
            el.addEventListener('mousedown', function (e) {
              e.preventDefault();
              var p = items[+el.getAttribute('data-i')];
              inp.value = p.name || '';
              var mail = inp.closest('tr').querySelector('.circuit-email');
              if (mail && p.email) { mail.value = p.email; mail.classList.remove('champ-manquant'); }
              boite.style.display = 'none';
            });
          });
        }).catch(function () { boite.style.display = 'none'; });
    }, 250);
  });
  table.addEventListener('focusout', function (ev) {
    if (!ev.target.classList.contains('circuit-name')) return;
    var b = ev.target.parentElement.querySelector('.circuit-suggest');
    setTimeout(function () { b.style.display = 'none'; }, 150);
  });
})();
