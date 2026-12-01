// Comportements communs des écrans (port des fonctions globales d'index.php) :
// modales, formulaire de modification pré-rempli, filtre des tableaux, confirmations,
// ajout rapide (+). Délégation d'événements par data-action : la CSP interdit onclick.
(function () {
  'use strict';

  // ── Modales ────────────────────────────────────────────────
  function ouvrir(id) {
    var e = document.getElementById(id);
    if (!e) return;
    // Le navigateur conserve l'état des cases à cocher : un formulaire d'ajout repart à vide.
    if (id.indexOf('modal-add-') === 0) {
      e.querySelectorAll('input[type="checkbox"]').forEach(function (c) { c.checked = false; });
    }
    e.classList.add('open');
    document.body.style.overflow = 'hidden';
    document.dispatchEvent(new CustomEvent('simcity:modale', { detail: { id: id } }));
  }
  function fermer(id) {
    var e = document.getElementById(id);
    if (e) { e.classList.remove('open'); document.body.style.overflow = ''; }
  }
  window.SimCity = { ouvrir: ouvrir, fermer: fermer };

  document.addEventListener('click', function (ev) {
    var overlay = ev.target.classList && ev.target.classList.contains('modal-overlay') ? ev.target : null;
    if (overlay) { fermer(overlay.id); return; }
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'modal-open') ouvrir(el.getAttribute('data-modal'));
    else if (a === 'modal-close') fermer(el.getAttribute('data-modal'));
    else if (a === 'edit') modifier(JSON.parse(el.getAttribute('data-ligne') || '{}'), el.getAttribute('data-ent'));
    else if (a === 'ajout-rapide') ajoutRapide(el.getAttribute('data-entite'), el.getAttribute('data-cible'));
    else if (a === 'afficher-plus') {
      // Entrées anciennes masquées (journal, cycles de bons) : tout afficher.
      var bloc = document.getElementById(el.getAttribute('data-cible'));
      if (bloc) bloc.querySelectorAll('.plus').forEach(function (x) { x.style.display = ''; });
      el.remove();
    }
    else if (a === 'bascule') {
      // Panneau replié / déplié (ex. recherche avancée des matériels).
      var cible = document.getElementById(el.getAttribute('data-cible'));
      if (cible) {
        cible.classList.toggle('masque');
        var champ = cible.classList.contains('masque') ? null : cible.querySelector('input[type="text"]');
        if (champ) champ.focus();
      }
    }
  });
  // ── Fiche Utilisateur en fenêtre (viewAgent) ──────────────
  // Un lien data-action="voir-agent" ouvre la fiche dans la fenêtre ; ctrl / clic du
  // milieu gardent le comportement normal du lien (page entière).
  document.addEventListener('click', function (ev) {
    var lien = ev.target.closest('a[data-action="voir-agent"]');
    if (!lien || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
    var cadre = document.getElementById('agent-view-frame');
    if (!cadre) return;
    ev.preventDefault();
    var id = lien.getAttribute('data-id');
    document.getElementById('agent-view-title').textContent = '👤 ' + (lien.getAttribute('data-nom') || 'Fiche Utilisateur');
    document.getElementById('agent-view-page').href = '/utilisateurs/' + id;
    cadre.src = '/fiche/' + id;
    ouvrir('modal-view-agent');
  }, true);
  // Retour sur l'onglet (bon généré ou signé ailleurs) : la fiche ouverte est rafraîchie.
  window.addEventListener('focus', function () {
    var m = document.getElementById('modal-view-agent');
    var cadre = document.getElementById('agent-view-frame');
    if (m && m.classList.contains('open') && cadre && cadre.contentWindow) {
      try { cadre.contentWindow.location.reload(); } catch (e) {}
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    document.querySelectorAll('.modal-overlay.open').forEach(function (m) { fermer(m.id); });
  });

  // ── Formulaire de modification (openEditModal) ────────────
  function modifier(data, ent) {
    var champId = document.getElementById('edit-id-' + ent);
    if (champId) champId.value = data.id;
    Object.keys(data).forEach(function (k) {
      var e = document.getElementById('edit-' + k);
      if (!e) return;
      if (e.type === 'checkbox') { e.checked = data[k] === true || data[k] == 1; return; }
      if (e.type === 'password') { e.value = ''; return; }
      e.value = data[k] === null || data[k] === undefined ? '' : data[k];
    });
    // Compte Active Directory : le mot de passe est géré par l'AD, pas ici.
    if (ent === 'admin') {
      var pw = document.getElementById('edit-password');
      if (pw) {
        var ldap = data.auth_source === 'ldap';
        pw.disabled = ldap;
        pw.placeholder = ldap ? "Compte Active Directory — géré par l'AD" : '';
      }
    }
    document.dispatchEvent(new CustomEvent('simcity:modifier', { detail: { ent: ent, data: data } }));
    ouvrir('modal-edit-' + ent);
  }

  // ── Confirmation des formulaires d'action ─────────────────
  document.addEventListener('submit', function (ev) {
    var msg = ev.target.getAttribute && ev.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) ev.preventDefault();
  });

  // ── Filtre des tableaux (tableSearch) ─────────────────────
  function filtrer(inp) {
    var q = inp.value.trim().toLowerCase();
    var qSansEspaces = q.replace(/\s+/g, '');
    // Requête entièrement numérique (n° de ligne, ICCID, IMEI… avec ou sans séparateurs) :
    // comparaison sur la seule suite de chiffres.
    var numerique = /^[\d\s.\-]+$/.test(q) && /\d/.test(q);
    var qChiffres = q.replace(/\D/g, '');
    var tbody = document.getElementById(inp.getAttribute('data-table-search'));
    var compteur = document.getElementById(inp.getAttribute('data-count'));
    if (!tbody) return;
    var lignes = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
    var mots = q.split(/\s+/).filter(Boolean);
    var visibles = 0;
    lignes.forEach(function (tr) {
      if (tr.querySelector('td.empty-cell')) return;
      var txt = tr.textContent.toLowerCase();
      var txtSansEspaces = txt.replace(/\s+/g, '');
      var ok;
      if (numerique) ok = txtSansEspaces.indexOf(qChiffres) !== -1;
      else {
        ok = !mots.length || mots.every(function (m) { return txt.indexOf(m) !== -1; });
        ok = ok || (qSansEspaces.length > 0 && txtSansEspaces.indexOf(qSansEspaces) !== -1);
      }
      tr.style.display = ok ? '' : 'none';
      if (ok) visibles++;
    });
    var vide = tbody.querySelector('tr.search-empty');
    if (q && visibles === 0 && lignes.length) {
      if (!vide) {
        vide = document.createElement('tr');
        vide.className = 'search-empty';
        var td = document.createElement('td');
        td.className = 'empty-cell';
        var table = tbody.closest('table');
        td.colSpan = (table && table.querySelectorAll('thead th').length) || 12;
        vide.appendChild(td);
        tbody.appendChild(vide);
      }
      vide.firstChild.textContent = 'Aucune ligne ne correspond à « ' + inp.value.trim() + ' »';
      vide.style.display = '';
    } else if (vide) vide.style.display = 'none';
    if (compteur) {
      if (!q) compteur.textContent = '';
      else if (visibles === 0) compteur.textContent = 'Aucun résultat.';
      else compteur.textContent = visibles + ' résultat(s) trouvé(s)';
    }
  }
  document.addEventListener('input', function (ev) {
    if (ev.target.matches && ev.target.matches('[data-table-search]')) filtrer(ev.target);
  });
  // Clic sur une cellule (ex. service d'un utilisateur) : filtre la liste sur sa valeur.
  document.addEventListener('click', function (ev) {
    var cell = ev.target.closest('[data-refs-filter]');
    if (!cell) return;
    var inp = document.querySelector('[data-table-search]');
    if (!inp) return;
    inp.value = cell.getAttribute('data-refs-filter');
    filtrer(inp);
    inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  // Filtre initial depuis l'adresse (?q=…), comme la recherche globale de SimCity.
  var q = new URLSearchParams(location.search).get('q');
  if (q) document.querySelectorAll('[data-table-search]').forEach(function (inp) { inp.value = q; filtrer(inp); });

  // ── Ajout rapide (+) ──────────────────────────────────────
  var OPTIONS = {};
  try { OPTIONS = JSON.parse((document.getElementById('qa-options') || {}).textContent || '{}'); } catch (e) { OPTIONS = {}; }
  var CONFIG = {
    service: { titre: 'Ajouter un service', champs: [
      { name: 'name', label: 'Nom du service', required: true }, { name: 'direction', label: 'Direction' },
      { name: 'chef_name', label: 'Chef de service (visa)' }, { name: 'chef_email', label: 'E-mail du chef de service' },
      { name: 'dga_name', label: 'D.G.A. de secteur (visa)' }, { name: 'dga_email', label: 'E-mail du D.G.A.' },
      { name: 'notes', label: 'Notes', type: 'textarea' }] },
    model: { titre: 'Ajouter un modèle', champs: [
      { name: 'brand', label: 'Marque', required: true }, { name: 'name', label: 'Modèle', required: true },
      { name: 'category', label: 'Catégorie', type: 'select', options: ['Smartphone', 'Tablette', 'Clé 4G', 'Modem', 'Autre'] }] },
    agent: { titre: 'Ajouter un utilisateur', champs: [
      { name: 'first_name', label: 'Prénom' }, { name: 'last_name', label: 'Nom', required: true },
      { name: 'fonction', label: 'Fonction' }, { name: 'email', label: 'E-mail' },
      { name: 'service_id', label: 'Service / Direction', type: 'select', options: 'services', vide: '-- Aucun --' }] },
    plan: { titre: 'Ajouter un forfait', champs: [
      { name: 'name', label: 'Nom du forfait', required: true }, { name: 'data_limit', label: 'Enveloppe data (ex : 100 Go)' },
      { name: 'operator_id', label: 'Opérateur', type: 'select', options: 'operateurs', vide: '-- Aucun --' },
      { name: 'notes', label: 'Notes', type: 'textarea' }] },
    billing: { titre: 'Ajouter un compte de facturation', champs: [
      { name: 'account_number', label: 'N° de compte', required: true }, { name: 'name', label: 'Nom / Entité' },
      { name: 'notes', label: 'Notes', type: 'textarea' }] },
    operator: { titre: 'Ajouter un opérateur', champs: [
      { name: 'name', label: "Nom de l'opérateur", required: true }, { name: 'website', label: 'Site web' },
      { name: 'notes', label: 'Notes', type: 'textarea' }] }
  };
  var qaEntite = null, qaCible = null;

  function erreurQa(msg) {
    var e = document.getElementById('qa-error');
    if (!e) return;
    e.textContent = msg || '';
    e.style.display = msg ? 'block' : 'none';
  }
  function ajoutRapide(entite, cible) {
    var cfg = CONFIG[entite];
    var zone = document.getElementById('qa-fields');
    if (!cfg || !zone) return;
    qaEntite = entite; qaCible = cible;
    document.getElementById('qa-title-text').textContent = cfg.titre;
    zone.innerHTML = '';
    erreurQa('');
    cfg.champs.forEach(function (f) {
      var g = document.createElement('div');
      g.className = 'form-group';
      var l = document.createElement('label');
      l.textContent = f.label + (f.required ? ' *' : '');
      g.appendChild(l);
      var champ;
      if (f.type === 'textarea') { champ = document.createElement('textarea'); champ.rows = 2; }
      else if (f.type === 'select') {
        champ = document.createElement('select');
        if (f.vide) champ.add(new Option(f.vide, ''));
        var opts = typeof f.options === 'string' ? (OPTIONS[f.options] || []) : f.options.map(function (o) { return { value: o, label: o }; });
        opts.forEach(function (o) { champ.add(new Option(o.label, o.value)); });
      } else { champ = document.createElement('input'); champ.type = 'text'; }
      champ.name = f.name;
      if (f.required) champ.required = true;
      g.appendChild(champ);
      zone.appendChild(g);
    });
    ouvrir('modal-quickadd');
    var premier = zone.querySelector('input,select,textarea');
    if (premier) premier.focus();
  }
  function enregistrerQa() {
    var zone = document.getElementById('qa-fields');
    var corps = { _entity: qaEntite };
    var manque = null;
    zone.querySelectorAll('input,select,textarea').forEach(function (c) {
      corps[c.name] = c.value;
      if (c.required && !c.value.trim() && !manque) manque = c;
    });
    if (manque) { erreurQa('Champ obligatoire manquant.'); manque.focus(); return; }
    var bouton = document.getElementById('qa-save');
    bouton.disabled = true;
    fetch('/api/ajout-rapide', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': (document.querySelector('[data-csrf]') || { getAttribute: function () { return ''; } }).getAttribute('data-csrf') || '' },
      body: JSON.stringify(corps)
    }).then(function (r) { return r.json(); }).then(function (res) {
      bouton.disabled = false;
      if (!res.ok) { erreurQa(res.error || "L'ajout a échoué."); return; }
      // La nouvelle entrée est ajoutée et sélectionnée dans TOUS les sélecteurs de même nature.
      var nom = document.getElementById(qaCible) ? document.getElementById(qaCible).name : null;
      document.querySelectorAll('select').forEach(function (s) {
        if (nom && s.name === nom) {
          s.add(new Option(res.label, String(res.id)));
          if (s.id === qaCible) s.value = String(res.id);
        }
      });
      fermer('modal-quickadd');
      document.dispatchEvent(new CustomEvent('simcity:ajout-rapide', { detail: { entite: qaEntite, cible: qaCible, id: res.id, label: res.label } }));
    }).catch(function () { bouton.disabled = false; erreurQa('Erreur réseau, réessayez.'); });
  }
  document.addEventListener('click', function (ev) {
    if (ev.target.closest('#qa-save')) enregistrerQa();
  });
  // Champs Nom reliés à l'annuaire (data-annuaire) : suggestions AD + agents, et le choix
  // pré-remplit nom, prénom, e-mail, fonction et identifiant du formulaire.
  function echapper(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function remplir(form, nom, valeur) {
    var el = form && form.querySelector('[name="' + nom + '"]');
    if (el && valeur) el.value = valeur;
  }
  document.addEventListener('input', function (ev) {
    var inp = ev.target;
    if (!inp.matches || !inp.matches('input[data-annuaire]')) return;
    var boite = inp.parentElement.querySelector('.adp-box');
    var q = inp.value.trim();
    clearTimeout(inp._annuaire);
    if (!boite) return;
    if (q.length < 2) { boite.style.display = 'none'; return; }
    inp._annuaire = setTimeout(function () {
      fetch('/api/annuaire?q=' + encodeURIComponent(q), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (items) {
          if (inp.value.trim() !== q) return;
          if (!Array.isArray(items) || !items.length) { boite.style.display = 'none'; return; }
          boite.innerHTML = items.map(function (p, i) {
            return '<div class="adp-item" data-i="' + i + '"><strong>' + echapper(p.name) + '</strong>' +
              (p.source === 'ad' ? ' <span class="txt-info petit">AD</span>' : '') +
              '<br><span class="muted petit">' + echapper([p.fonction, p.email].filter(Boolean).join(' · ')) + '</span></div>';
          }).join('');
          boite.style.display = 'block';
          boite.querySelectorAll('.adp-item').forEach(function (el) {
            el.addEventListener('mousedown', function (e) {
              e.preventDefault();
              var p = items[+el.getAttribute('data-i')];
              var form = inp.form;
              inp.value = p.last_name || inp.value;
              remplir(form, 'first_name', p.first_name);
              remplir(form, 'email', p.email);
              remplir(form, 'fonction', p.fonction);
              var login = form && form.querySelector('[name="username"]');
              if (login && !login.value && p.login) login.value = p.login;
              boite.style.display = 'none';
            });
          });
        })
        .catch(function () { boite.style.display = 'none'; });
    }, 250);
  });
  document.addEventListener('focusout', function (ev) {
    var inp = ev.target;
    if (!inp.matches || !inp.matches('input[data-annuaire]')) return;
    var boite = inp.parentElement.querySelector('.adp-box');
    if (boite) setTimeout(function () { boite.style.display = 'none'; }, 150);
  });
})();
