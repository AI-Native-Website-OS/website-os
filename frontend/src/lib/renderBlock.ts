type Row = Record<string,string | number | null>;
export type BlockItem = Partial<Record<'title'|'subtitle'|'icon'|'description'|'image'|'alt'|'date'|'tag'|'content',string>>;
export interface BlockData extends BlockItem {
  columns?: string[];
  rows?: Row[];
  items?: BlockItem[];
  groups?: BlockItem[];
  timeline?: BlockItem[];
  html?: string;
  autoPlay?: boolean;
  interval?: number;
}

function record(value: unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function item(value: unknown): BlockItem | null {
  if (!record(value)) return null;
  const out: BlockItem = {};
  for (const field of ['title','subtitle','icon','description','image','alt','date','tag','content'] as const) {
    const text = value[field];
    if (typeof text === 'string') out[field] = text;
  }
  return Object.keys(out).length ? out : null;
}
function cards(value: unknown): BlockItem[] {
  return Array.isArray(value) ? value.map(item).filter((x): x is BlockItem => x !== null) : [];
}
function row(value: unknown): value is Row {
  return record(value) && Object.values(value).every(v => v == null || typeof v === 'string' || typeof v === 'number');
}

/** Only fields used by the renderer cross the persisted JSON boundary. */
export function parseBlock(type: string, raw: unknown): BlockData | null {
  if (!record(raw)) return null;
  switch (type) {
    case 'list': return {
      columns: Array.isArray(raw.columns) ? raw.columns.filter((v): v is string => typeof v === 'string') : [],
      rows: Array.isArray(raw.rows) ? raw.rows.filter(row) : [],
    };
    case 'module': return {...item(raw), items:cards(raw.items)};
    case 'image_text': return {groups:cards(raw.groups)};
    case 'timeline': return {timeline:cards(raw.timeline)};
    case 'rich_text': return typeof raw.content === 'string' ? {content:raw.content} : null;
    case 'html': return typeof raw.html === 'string' ? {html:raw.html} : null;
    case 'carousel': return {
      items:cards(raw.items), autoPlay:raw.autoPlay !== false,
      interval:typeof raw.interval === 'number' && Number.isFinite(raw.interval) && raw.interval > 0 ? raw.interval : 3,
    };
    default: return null;
  }
}
