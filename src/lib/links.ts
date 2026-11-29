// Outside addresses the app links to.

// Shown as a plain link rather than Buy Me a Coffee's button widget: the CSP
// pins script-src to this origin plus two hashed inline snippets, so a
// third-party button script would be blocked
// (deploy/vps/security-headers.conf).
export const DONATE_URL = 'https://buymeacoffee.com/antderosa';
