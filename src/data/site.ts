// Release downloads are served as GitHub Release assets (fixed names, updated with each
// release). The site itself is static on Cloudflare Pages; no GitHub Actions are used.
export const DOWNLOAD_URL = 'https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Setup.exe';
export const PORTABLE_URL = 'https://github.com/btwfrost/veilfinch/releases/latest/download/Veilfinch-Portable.zip';
export const GITHUB_URL = 'https://github.com/btwfrost/veilfinch';
export const UPDATE_MANIFEST_URL = '/updates/stable.json';
export const TERMS_URL = '/legal/terms.html';
export const PRIVACY_URL = '/legal/privacy.html';
export const BRAND_KIT_URL = '/downloads/veilfinch-brand-kit.zip';
export const VPN_GUIDE_URL = '/vpn.html';
export const GUIDE_URL = '/guides/private-browsing-windows.html';

export const NAV_LINKS = [
  { label: 'Preview', href: '#preview' },
  { label: 'Features', href: '#features' },
  { label: 'Switch', href: '#switch' },
  { label: 'Compare', href: '#compare' },
  { label: 'Privacy', href: '#privacy' },
  { label: 'FAQ', href: '#faq' },
];

export const CHANGELOG_URL = '/changelog.html';

// Download proof shown on the home page. Update the numbers with each release
// (downloads and build count come from the public GitHub Releases API).
export const PROOF = {
  checked: '2 January 2027',
  downloads: '332',
  builds: '35',
  checksTotal: '215',
  checksBrowser: '203',
  checksInstaller: '9',
  checksUpdater: '3',
};

export const TRUST_POINTS = [
  'Normal + Private windows',
  'uBlock Origin in Private windows too',
  'Import from Chrome, Edge & Firefox',
  'Check for updates, restart to update',
  'Firefox add-ons work',
  'No account needed',
];

export const PROTOTYPE_FEATURES = [
  'One .exe installer with Check for Updates and Restart to update',
  'Normal windows keep history, cookies and logins',
  'Private windows keep no history or search history',
  'uBlock Origin in normal and Private windows',
  'ClearURLs removed: Netflix links keep jbv',
  'Firefox add-ons from addons.mozilla.org',
  'Customizable start page: add or remove quick links and sections',
  'Optional free hide.me VPN add-on: card on the start page, Help and app menu',
  'Import from Chrome, Edge & Firefox (bookmarks and history)',
  'Saved passwords, bookmarks and autofill',
  'HTTPS-Only mode and Quad9 encrypted DNS',
  'MP4 and WebM video — 1080p with 0 dropped frames in normal and Private windows',
];
