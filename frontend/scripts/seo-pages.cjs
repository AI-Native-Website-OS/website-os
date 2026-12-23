const fs = require('node:fs');
const path = require('node:path');

// These files stay on the web server. Keep the original export usable without SSI.
const routes = {
  '': 'home',
  about: 'about',
  faqs: 'faqs',
  'list/category': 'category',
  'list/detail': 'detail',
  'list/category/detail': 'detail',
};

function renderTemplate(html, page) {
  const end = html.indexOf('</head>');
  const slot = '<noscript id="public-copy"></noscript>';
  if (end < 0 || !html.includes(slot) || html.includes('<!--#')) {
    throw new Error('Unexpected static page structure for ' + page);
  }
  // Only forward the two public identifiers. Never forward arbitrary query parameters.
  const query = page === 'detail' ? '?moduleKey=$arg_modulekey&slug=$arg_slug' :
    page === 'category' ? '?moduleKey=$arg_modulekey' : '';
  const include = (part, stub = '') =>
    '<!--# include virtual="/api/seo/fragments/' + part + '/' + page + query + '"' + stub + ' -->';
  const tags = /<title>[^<]*<\/title>|<meta name="(?:description|keywords|robots|googlebot)"[^>]*>/gi;
  const head = html.slice(0, end);
  const fallback = (head.match(tags) || []).join('');
  if (!fallback.includes('<title>')) throw new Error('Missing exported title for ' + page);
  return head.replace(tags, '') +
    '<!--# block name="static_head" -->' + fallback + '<!--# endblock -->' +
    include('head', ' stub="static_head"') +
    html.slice(end).replace(slot, () => '<noscript id="public-copy">' + include('body') + '</noscript>');
}

function writePages(dist) {
  for (const [dir, page] of Object.entries(routes)) {
    const shell = fs.readFileSync(path.join(dist, dir, 'index.html'), 'utf8');
    fs.writeFileSync(path.join(dist, dir, 'seo.html'), renderTemplate(shell, page));
  }
}

module.exports = { renderTemplate, writePages };
