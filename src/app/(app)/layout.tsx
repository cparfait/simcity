import { Coque } from "@/components/coque";
import { prisma } from "@/server/db";
import { contextePage } from "@/server/page";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, pathname, flashes, nonce, csrf } = await contextePage();
  const [demandesEnCours, operateurs, services, tousOperateurs] = await Promise.all([
    prisma.request.count({ where: { status: { in: ["a_qualifier", "en_validation"] } } }),
    prisma.operator.findMany({
      where: { website: { not: null }, NOT: { website: "" } },
      select: { name: true, website: true },
      orderBy: { name: "asc" },
    }),
    prisma.service.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.operator.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const options = (rows: { id: number; name: string | null }[]) =>
    rows.map((r) => ({ value: String(r.id), label: r.name ?? "" }));
  return (
    <Coque
      user={user}
      pathname={pathname}
      flashes={flashes}
      nonce={nonce}
      demandesEnCours={demandesEnCours}
      operateurs={operateurs}
      csrf={csrf}
      qaServices={options(services)}
      qaOperateurs={options(tousOperateurs)}
    >
      {children}
    </Coque>
  );
}
