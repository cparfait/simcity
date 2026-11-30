import { entreeActive, MENU } from "@/lib/navigation";
import type { Flash, FlashCategory } from "@/server/flash";
import type { CurrentUser } from "@/server/guards";

type Props = {
  user: CurrentUser;
  pathname: string;
  flashes: Flash[];
  nonce: string | undefined;
  demandesEnCours: number;
  operateurs: { name: string | null; website: string | null }[];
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
  nonce,
  demandesEnCours,
  operateurs,
  children,
}: Props) {
  const active = entreeActive(pathname);
  return (
    <div className="app">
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
          <span className="topbar-title">{active?.titre ?? "Accueil"}</span>
        </div>
        {flashes.length ? (
          <div className="flashes">
            {flashes.map(([categorie, message], i) => (
              <div key={i} className={`flash flash-${categorie}`}>
                <i className={`bi bi-${ICONE_FLASH[categorie]}`} />
                <div>{message}</div>
              </div>
            ))}
            <script src="/js/flash-clear.js" nonce={nonce} />
          </div>
        ) : null}
        <div className="content">{children}</div>
      </main>
      <script src="/js/coque.js" nonce={nonce} />
    </div>
  );
}
