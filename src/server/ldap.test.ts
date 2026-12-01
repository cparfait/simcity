import { describe, expect, it } from "vitest";
import { compteService } from "@/server/ldap";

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
