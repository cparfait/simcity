import { describe, expect, it } from "vitest";
import { compteService, expliquerErreurAd } from "@/server/ldap";

describe("compte de service LDAP", () => {
  const cfg = (ldap_bind_user: string, ldap_domain = "chatillon.lan") => ({
    ldap_bind_user,
    ldap_domain,
  });

  it("ajoute le domaine à un nom nu", () => {
    expect(compteService(cfg("svc-simcity"))).toBe("svc-simcity@chatillon.lan");
    expect(compteService(cfg(" svc-simcity "))).toBe("svc-simcity@chatillon.lan");
  });

  it("laisse un UPN, une forme DOMAINE\\compte ou un DN", () => {
    expect(compteService(cfg("svc@autre.lan"))).toBe("svc@autre.lan");
    expect(compteService(cfg("CHATILLON\\svc"))).toBe("CHATILLON\\svc");
    expect(compteService(cfg("CN=svc,OU=Services,DC=chatillon,DC=lan"))).toBe(
      "CN=svc,OU=Services,DC=chatillon,DC=lan",
    );
  });

  it("sans domaine configuré, envoie le nom tel quel", () => {
    expect(compteService(cfg("svc-simcity", ""))).toBe("svc-simcity");
  });
});

describe("codes d'erreur AD", () => {
  it("traduit le code data", () => {
    const brut =
      "80090308: LdapErr: DSID-0C09058B, comment: AcceptSecurityContext error, data 52e, v4563";
    expect(expliquerErreurAd(brut)).toContain("identifiant ou mot de passe incorrect");
    expect(expliquerErreurAd("data 775, v4563")).toContain("verrouillé");
    expect(expliquerErreurAd("autre erreur")).toBe("autre erreur");
  });
});
