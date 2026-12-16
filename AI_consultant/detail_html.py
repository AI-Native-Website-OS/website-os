"""Render the current published detail into the existing Next export."""
from html import escape
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit, urlencode, quote

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
import httpx
from sqlalchemy import text
from db import get_db

router = APIRouter()
FLAT, NESTED = "/list/detail", "/list/category/detail"


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script","style","template","iframe"}:
            self.hidden += 1
        if tag in {"p","div","br","li","tr","h1","h2","h3","h4"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script","style","template","iframe"}:
            self.hidden = max(0,self.hidden-1)

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def plain(value):
    parser = PlainText()
    parser.feed(value or "")
    parser.close()
    return "\n".join(line.strip() for line in "".join(parser.parts).splitlines() if line.strip())


def body_text(item):
    try:
        data = json.loads(item["extra_data"] or "{}")
    except (TypeError, ValueError):
        data = {}
    parts = []

    def collect(value, depth=0):
        if depth>8:
            return
        if isinstance(value,str):
            parts.append(plain(value))
        elif isinstance(value,list):
            for part in value:
                collect(part,depth+1)
        elif isinstance(value,dict):
            for key in ("title","subtitle","text","description","content","html","year","date",
                        "label","value","items","slides","columns","rows"):
                if key in value:
                    collect(value[key],depth+1)

    sections = data.get("sections", [data]) if isinstance(data,dict) else []
    if isinstance(sections,list):
        for section in sections:
            if isinstance(section,dict) and section.get("sectionType") in {
                    "list","module","image_text","timeline","rich_text","html","carousel"}:
                collect(section.get("data"))
    return "\n".join(filter(None,parts)) or plain(item["content"])


def load_detail(module, slug, category=None):
    with get_db() as db:
        item = db.execute(text("""
            SELECT i.id,i.title,i.summary,i.content,i.extra_data,i.module_key,i.slug,c.slug AS category,
                   COALESCE(NULLIF(s.title,''),NULLIF(i.seo_title,''),i.title) AS page_title,
                   COALESCE(NULLIF(s.description,''),NULLIF(i.seo_description,''),i.summary) AS description,
                   s.canonical_url,s.robots,s.og_title,s.og_description,s.og_image,s.keywords,s.geo_summary
            FROM content_items i JOIN core_modules m ON m.module_key=i.module_key
            LEFT JOIN content_categories c ON c.id=i.category_id AND c.module_key=i.module_key
            LEFT JOIN LATERAL (
              SELECT * FROM seo_configs WHERE enabled=1 AND page_id=i.id AND page_type=i.module_key
              ORDER BY updated_at DESC NULLS LAST,id DESC LIMIT 1
            ) s ON TRUE
            WHERE i.module_key=:module AND i.slug=:slug AND i.status=1 AND i.deleted=0
              AND m.status=1 AND m.deleted=0
              AND (i.category_id IS NULL OR (c.status=1 AND c.deleted=0))
        """), {"module":module,"slug":slug}).mappings().first()
        if not item or (category is not None and category != item["category"]):
            raise HTTPException(404, "Page unavailable")
        settings = dict(db.execute(text("""SELECT config_key,config_value FROM system_configs
                    WHERE config_key IN ('seo_site_url','site_brand')""")).all())
    try:
        brand = json.loads(settings.get("site_brand") or "{}")
    except (TypeError, ValueError):
        brand = {}
    if not isinstance(brand,dict):
        brand = {}
    return dict(item), str(brand.get("url") or settings.get("seo_site_url") or "").strip().rstrip("/"), str(brand.get("siteName") or "")


def template(route):
    local = os.getenv("DETAIL_TEMPLATE_ROOT")
    if local:
        return (Path(local)/route.lstrip("/")/"index.html").read_text(encoding="utf-8")
    try:
        # Fixed internal endpoint. Never use the request host, query, redirects or proxy environment.
        reply = httpx.get("http://sino-website-frontend:8080"+route+"/index.html",
                          timeout=4, trust_env=False, follow_redirects=False)
        reply.raise_for_status()
        return reply.content.decode("utf-8")
    except httpx.HTTPError:
        raise HTTPException(503,"Template unavailable") from None


def render(route, module, slug, category):
    item,base,site = load_detail(module,slug,category)
    text_body = body_text(item)
    title = item["page_title"]
    if site and site not in title:
        title += " - "+site
    desc = plain(item["description"] or "") or text_body[:180] or item["title"]
    params = {"moduleKey":module}
    if category:
        params["categorySlug"]=category
    params["slug"]=slug
    origin = urlsplit(base)
    if origin.scheme not in ("http","https") or not origin.hostname or origin.username or origin.query or origin.fragment:
        base=""
    canonical = base + route + "?" + urlencode(params,quote_via=quote)
    configured = item["canonical_url"] or ""
    if base and configured.startswith(base+"/") and not urlsplit(configured).fragment:
        canonical = configured
    tags = [f"<title>{escape(title)}</title>", f'<link rel="canonical" href="{escape(canonical)}"/>']
    for key,value in {"description":desc,"robots":item["robots"] or "index,follow","keywords":item["keywords"],
                      "og:title":item["og_title"] or title,"og:description":item["og_description"] or desc,
                      "og:type":"article","og:url":canonical,"og:image":item["og_image"]}.items():
        if value:
            attr = "property" if key.startswith("og:") else "name"
            tags.append(f'<meta {attr}="{key}" content="{escape(value)}"/>')
    shell = template(route)
    head, sep, body = shell.partition("</head>")
    if not sep or "</body>" not in body:
        raise HTTPException(503,"Template unavailable")
    head = re.sub(r'<title\b[^>]*>.*?</title>|<link\b[^>]*\brel="canonical"[^>]*>|'
                  r'<meta\b[^>]*(?:name="(?:description|keywords|robots)"|property="og:[^"]*")[^>]*>',
                  "",head,flags=re.I|re.S)
    paragraphs = "".join("<p>"+escape(part)+"</p>" for part in text_body.splitlines())
    summary = item.get("geo_summary") or ""
    summary_html = ('<aside id="ai-summary"><a href="#ai-summary">AI 摘要</a><p>'
                    + escape(summary) + '</p></aside>') if summary.strip() else ""
    article = ('<noscript><style>body> :not(noscript){display:none!important}article[data-readable]{'
               'max-width:48rem;margin:4rem auto;padding:1.5rem;line-height:1.8;overflow-wrap:anywhere}'
               'article[data-readable] h1{font-size:2rem;font-weight:700}article[data-readable] p{margin:1rem 0}'
               '</style><article data-readable><h1>'+escape(item["title"])+'</h1><p>'+escape(desc)+
               '</p>'+summary_html+paragraphs+'</article></noscript>')
    return HTMLResponse(head+"".join(tags)+sep+body.replace("</body>",article+"</body>",1),
                        headers={"Cache-Control":"no-store"})


@router.api_route("/ai/html/list/detail", methods=["GET","HEAD"])
@router.api_route("/ai/html/list/detail/", methods=["GET","HEAD"],include_in_schema=False)
@router.api_route("/ai/html/list/category/detail", methods=["GET","HEAD"])
@router.api_route("/ai/html/list/category/detail/", methods=["GET","HEAD"],include_in_schema=False)
def detail(request: Request):
    route = request.url.path.removeprefix("/ai/html").rstrip("/")
    q = request.query_params
    for key in ("moduleKey","slug","categorySlug"):
        if len(q.getlist(key))>1 or len(q.get(key,""))>200:
            raise HTTPException(400,"Invalid detail key")
    if not q.get("moduleKey") or not q.get("slug") or (route==NESTED and not q.get("categorySlug")):
        raise HTTPException(404,"Page unavailable")
    return render(route,q["moduleKey"],q["slug"],q.get("categorySlug") if route==NESTED else None)
