import clean from 'sanitize-html';

const color = [/^#[0-9a-f]{3,8}$/i, /^[a-z]{1,20}$/i, /^rgba?\([\d., %]+\)$/i];
const raster = /^data:image\/(?:png|jpeg|gif|webp);base64,[a-zA-Z0-9+/]+=*$/;

export function allowedRichUrl(value: string, image = false): boolean {
  if (!value || value !== value.trim() || /[\\\u0000-\u001F\u007F]/.test(value) || value.startsWith('//')) return false;
  try {
    const url = new URL(value, 'https://website.invalid/');
    return ['https:', 'http:'].includes(url.protocol) || (!image && ['mailto:', 'tel:'].includes(url.protocol));
  } catch {
    return false;
  }
}

export function sanitizeHtml(value: unknown, documentPreview = false): string {
  if (typeof value !== 'string' || !value) return '';
  return clean(value, {
    allowedTags: [
      'p', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sup', 'sub', 'mark',
      'br', 'hr', 'blockquote', 'pre', 'code', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
      'a', 'img', 'figure', 'figcaption',
    ],
    allowedAttributes: {
      '*': ['style'],
      a: ['href', 'title'],
      img: ['src', 'alt', 'title'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan', 'scope'],
    },
    allowedStyles: {
      '*': { color, 'background-color': color, 'text-align': [/^(left|right|center|justify)$/] },
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: documentPreview ? ['http', 'https', 'data'] : ['http', 'https'] },
    allowProtocolRelative: false,
    transformTags: {
      font: (_, attrs) => {
        const attribs: Record<string, string> = {};
        if (attrs.color && color.some(re => re.test(attrs.color))) attribs.style = 'color:' + attrs.color;
        return { tagName: 'span', attribs };
      },
      a: (tagName, attribs) => {
        if (!allowedRichUrl(attribs.href)) delete attribs.href;
        return { tagName, attribs };
      },
    },
    exclusiveFilter: ({ tag, attribs }) => tag === 'img' && !allowedRichUrl(attribs.src, true)
      && !(documentPreview && raster.test(attribs.src || '')),
  });
}
