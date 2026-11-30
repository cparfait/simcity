/** Écran d'attente d'une rubrique dont le portage n'est pas encore fait (cf. docs/PORTAGE.md). */
export function APorter({ titre }: { titre: string }) {
  return (
    <div className="a-porter">
      <i className="bi bi-cone-striped" />
      <h2>{titre}</h2>
      <p>Cette rubrique n'est pas encore portée. L'avancement est suivi dans docs/PORTAGE.md.</p>
    </div>
  );
}
