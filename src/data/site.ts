// Release downloads are served as GitHub Release assets (fixed names, updated with each
// release). The site itself is static on Cloudflare Pages; no GitHub Actions are used.
export const DOWNLOAD_URL = 'https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Setup.exe';
export const PORTABLE_URL = 'https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Portable.zip';
export const GITHUB_URL = 'https://github.com/btwfrost/veilfinch';
export const UPDATE_MANIFEST_URL = '/updates/stable.json';
export const TERMS_URL = '/legal/terms.html';
export const PRIVACY_URL = '/legal/privacy.html';
export const BRAND_KIT_URL = '/downloads/veilfinch-brand-kit.zip';

export const NAV_LINKS = [
  { label: 'Preview', href: '#preview' },
  { label: 'Features', href: '#features' },
  { label: 'Compare', href: '#compare' },
  { label: 'Privacy', href: '#privacy' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
];

export const TRUST_POINTS = [
  'Normal + Private windows',
  'uBlock Origin in Private windows too',
  'Import from Chrome, Firefox & Edge',
  'Restart to update',
  'Firefox add-ons work',
  'No account needed',
];

export const PROTOTYPE_FEATURES = [
  'One .exe installer with Restart to update',
  'Normal windows keep history, cookies and logins',
  'Private windows keep no history or search history',
  'uBlock Origin + strict tracking protection in both',
  'ClearURLs link cleaning',
  'Firefox add-ons from addons.mozilla.org',
  'Import from Firefox, Chrome & Edge (varies by browser)',
  'Saved passwords, bookmarks and autofill',
  'HTTPS-Only mode and Quad9 encrypted DNS',
  'MP4 and WebM video — YouTube plays; DRM streaming not yet',
];
