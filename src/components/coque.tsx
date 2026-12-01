import { ScriptsApres } from "@/components/scripts-apres";
import { ConfigAjoutRapide, type Option } from "@/components/ui";
import { entreeActive, MENU, titrePage } from "@/lib/navigation";
import type { Flash, FlashCategory } from "@/server/flash";
import type { CurrentUser } from "@/server/guards";

type Props = {
  user: CurrentUser;
  pathname: string;
  flashes: Flash[];
  demandesEnCours: number;
  operateurs: { name: string | null; website: string | null }[];
  csrf: string;
  /** Listes des sélecteurs des modales « + ». */
  qaServices: Option[];
  qaOperateurs: Option[];
  children: React.ReactNode;
};

const ICONE_FLASH: Record<FlashCategory, string> = {
  danger: "exclamation-octagon-fill",
  warning: "exclamation-triangle-fill",
  success: "check-circle-fill",
  info: "info-circle-fill",
};

/** La coque de l'application : menu latéral, barre de titre, messages (layout d'index.php). */
export function Coque({
  user,
  pathname,
  flashes,
  demandesEnCours,
  operateurs,
  csrf,
  qaServices,
  qaOperateurs,
  children,
}: Props) {
  const active = entreeActive(pathname);
  return (
    <div className="app" data-csrf={csrf}>
      <div className="sidebar-overlay" id="sidebar-overlay" data-action="menu-fermer" />
      <aside className="sidebar" id="sidebar">
        <div className="sidebar-logo">
          <img src="/logo.svg" alt="" className="logo-icon" />
          <div>
            <div className="logo-text">SimCity</div>
            <div className="logo-ver">v2.0</div>
          </div>
        </div>
        <nav className="sidebar-nav">
          {MENU.map((section) => (
            <div key={section.titre}>
              <div className="sidebar-section">{section.titre}</div>
              {section.entrees.map((e) => (
                <a
                  key={e.href}
                  href={e.href}
                  className={`nav-item ${active?.href === e.href ? "active" : ""}`}
                >
                  <i className={`bi ${e.icone} nav-icon`} />
                  <span className="nav-label">{e.libelle}</span>
                  {e.href === "/demandes" && demandesEnCours > 0 ? (
                    <span className="nav-badge">{demandesEnCours}</span>
                  ) : null}
                </a>
              ))}
            </div>
          ))}
          {operateurs.map((op) => (
            <a
              key={`${op.name}-${op.website}`}
              href={op.website ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-item"
            >
              <i className="bi bi-globe2 nav-icon" />
              <span className="nav-label">{op.name}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-footer-user">
            <div className="sfu-id">
              <div className="sidebar-avatar">
                <i className="bi bi-person-fill" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="sidebar-username">{user.nomAffiche}</div>
                <div className="sidebar-role">
                  {user.isSuperAdmin ? "Super-administrateur" : "Administrateur"}
                </div>
              </div>
            </div>
            <span
              className="theme-toggle"
              data-action="theme"
              title="Changer le thème"
              aria-label="Changer le thème"
              role="button"
              tabIndex={0}
            >
              <i className="bi bi-moon js-theme-icon" />
            </span>
          </div>
          <div className="sidebar-footer-actions">
            <a href="/referentiels/admins" className="sidebar-footer-link">
              <i className="bi bi-gear" /> Mon compte
            </a>
            <a href="/logout" className="sidebar-footer-link sidebar-footer-link-danger">
              <i className="bi bi-box-arrow-right" /> Déconnexion
            </a>
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <button
            type="button"
            className="btn-hamburger"
            data-action="menu-ouvrir"
            aria-label="Ouvrir le menu"
          >
            <i className="bi bi-list" />
          </button>
          <span className="topbar-title">{titrePage(pathname)}</span>
        </div>
        {flashes.length ? (
          <div className="flashes">
            {flashes.map(([categorie, message], i) => (
              <div key={i} className={`flash flash-${categorie}`}>
                <i className={`bi bi-${ICONE_FLASH[categorie]}`} />
                <div>{message}</div>
              </div>
            ))}
            <ScriptsApres srcs={["/js/flash-clear.js"]} />
          </div>
        ) : null}
        <div className="content">{children}</div>
      </main>

      {/* Fiche Utilisateur : la fiche (/fiche/<id>) dans un cadre, ouverte depuis les listes */}
      <div className="modal-overlay" id="modal-view-agent">
        <div className="modal modal-lg modal-fiche">
          <div className="modal-header">
            <h3 id="agent-view-title">
              <i className="bi bi-person-vcard" /> Fiche Utilisateur
            </h3>
            <span className="modal-fiche-actions">
              <a
                id="agent-view-page"
                href="/utilisateurs"
                title="Ouvrir en page entière"
                className="btn-icon"
              >
                <i className="bi bi-box-arrow-up-right" />
              </a>
              <button
                type="button"
                className="modal-close"
                data-action="modal-close"
                data-modal="modal-view-agent"
              >
                <i className="bi bi-x-lg" />
              </button>
            </span>
          </div>
          <iframe id="agent-view-frame" title="Fiche Utilisateur" className="cadre-fenetre" />
        </div>
      </div>
      {/* Ajout rapide (+) : mini-formulaire générique, champs injectés par simcity.js */}
      <div className="modal-overlay" id="modal-quickadd">
        <div className="modal modal-etroite">
          <div className="modal-header">
            <h3>
              <i className="bi bi-plus-lg" /> <span id="qa-title-text">Ajout rapide</span>
            </h3>
            <button
              type="button"
              className="modal-close"
              data-action="modal-close"
              data-modal="modal-quickadd"
            >
              <i className="bi bi-x-lg" />
            </button>
          </div>
          <div className="modal-corps">
            <div id="qa-fields" className="form-grid form-grid-1" />
            <div id="qa-error" className="qa-erreur" />
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                data-action="modal-close"
                data-modal="modal-quickadd"
              >
                Annuler
              </button>
              <button type="button" className="btn-primary" id="qa-save">
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      </div>
      <ConfigAjoutRapide services={qaServices} operateurs={qaOperateurs} />
      <ScriptsApres srcs={["/js/coque.js"]} />
      <ScriptsApres srcs={["/js/simcity.js"]} />
    </div>
  );
}
