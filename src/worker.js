// Routing for christianservicechurch.org on Cloudflare (replaces vercel.json and api/share.js).
// Static files are served by the assets binding; this Worker only handles the special routes.

const SUPABASE_URL = 'https://uysfgupzlxfhplwqcttp.supabase.co';
const SUPABASE_KEY = 'sb_publishable_5T68Teyy88wmJUlckVRneA_Yfh0OKZV';
const SITE = 'https://www.christianservicechurch.org';
const MINISTRY_SLUGS = ['mediateam', 'youth', 'prayer', 'ushers', 'choir', 'evangelism'];
const SUBDOMAIN = /^(mediateam|youth|prayer|ushers|choir|evangelism)\.christianservicechurch\.org$/i;

// page file -> words that identify its row in the Ministries table
const SHARE_PAGES = {
  'ministry-mediateam': ['media'],
  'ministry-youth': ['youth', 'vibrant'],
  'ministry-prayer': ['prayer'],
  'ministry-ushers': ['usher', 'protocol'],
  'ministry-choir': ['choir', 'ezekiel'],
  'ministry-evangelism': ['evangel'],
  'share-virtuous-women': ['virtuous', 'women'],
  'share-children': ['child'],
};

async function thumbnailFor(words) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/ministries?select=title,image,updated_at&order=updated_at.desc.nullslast`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      signal: controller.signal,
    });
    if (!response.ok) return '';
    const rows = await response.json();
    const row = rows.find((r) => words.some((w) => String(r.title || '').toLowerCase().includes(w)));
    return row && row.image ? String(row.image).trim() : '';
  } catch (_) {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

// A ministry's static page with its social-preview picture taken live from Admin > Ministries.
async function sharePage(name, request, env) {
  const words = SHARE_PAGES[name];
  if (!words) return new Response('Not found', { status: 404 });
  const asset = await env.ASSETS.fetch(new Request(new URL(`/${name}.html`, request.url)));
  if (!asset.ok) return new Response('Not found', { status: 404 });
  let html = await asset.text();
  const image = await thumbnailFor(words);
  if (/^https?:\/\//i.test(image) && !image.startsWith(SITE)) {
    const safe = image.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    html = html
      .replace(/(<meta property="og:image(?::secure_url)?" content=")[^"]*(")/g, `$1${safe}$2`)
      .replace(/(<meta name="twitter:image" content=")[^"]*(")/g, `$1${safe}$2`)
      .replace(/<meta property="og:image:(?:type|width|height)" content="[^"]*">\s*/g, '');
  }
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600',
    },
  });
}

const page = (file, request, env) => env.ASSETS.fetch(new Request(new URL(file, request.url), request));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const sub = url.hostname.match(SUBDOMAIN);

    if (path === '/') {
      if (sub) return Response.redirect(`${url.origin}/m/${sub[1].toLowerCase()}`, 302);
      return page('/index.html', request, env);
    }
    if (path === '/index.html') return Response.redirect(`${url.origin}/`, 301);
    if (path === '/admin' && sub) return page('/ministry-admin.html', request, env);
    if (path === '/virtuous-women') return sharePage('share-virtuous-women', request, env);
    if (path === '/children') return sharePage('share-children', request, env);
    if (path === '/subscribe' || path === '/sms') return page('/subscribe.html', request, env);
    if (path === '/api/share') return sharePage(url.searchParams.get('page') || '', request, env);

    const m = path.match(/^\/m\/([^/]+)(\/admin)?\/?$/);
    if (m) {
      const slug = m[1].toLowerCase();
      if (m[2]) return page('/ministry-admin.html', request, env);
      if (MINISTRY_SLUGS.includes(slug)) return sharePage(`ministry-${slug}`, request, env);
      return page('/ministry.html', request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
