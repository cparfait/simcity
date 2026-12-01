/**
 * Construction de la Content-Security-Policy, à nonce par réponse.
 *
 * Même politique que sentinelle-next (default-src 'self', base-uri, form-action) ; les
 * scripts inline portent un nonce au lieu de `'unsafe-inline'`. frame-ancestors 'self' :
 * la fiche agent s'affiche dans un cadre de l'application. `img-src data:` sert aux
 * signatures ; `style-src 'unsafe-inline'` aux styles par attribut.
 */

const NONCE_BYTES = 16;

/** Nonce à usage unique. `crypto` global : disponible en runtime Edge comme en Node. */
export function generateNonce(): string {
  const bytes = new Uint8Array(NONCE_BYTES);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildCsp(nonce: string, dev = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'self'",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
