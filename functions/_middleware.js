// Cloudflare Pages middleware: one canonical host.
// www.veilfinch.com redirects permanently to https://veilfinch.com, keeping the
// path and query string. The apex domain, pages.dev and preview hosts pass through.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.veilfinch.com') {
    url.protocol = 'https:';
    url.hostname = 'veilfinch.com';
    url.port = '';
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
