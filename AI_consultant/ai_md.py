"""
/ai/md 动态 Markdown 页面（GEO .md 版本）。

为每个可导航页面提供纯净的 Markdown 版本，遵循 llmstxt.org 提案：
原始页面 URL → Markdown 版本：base + /ai/md + 原路径与查询。
内容由数据库实时渲染（seo_configs / core_modules / content_categories /
content_items / about_sections / faqs / contacts），无需前端构建。

站点身份以运营配置为准，不读取本地草稿或历史导出。
"""
from sqlalchemy import text
from detail_html import body_text, load_detail
import json
from urllib.parse import urlencode

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import PlainTextResponse

from db import get_db

router = APIRouter()

BASE_URL_CONFIG_KEY = "seo_site_url"
SITE_BRAND_CONFIG_KEY = "site_brand"

# 系统页面模块（首页/关于）：不作为内容模块在首页"核心业务"中列出
SYSTEM_PAGE_KEYS = ("home", "about")

MD_CTX_HEADER = (
    "> **站点**：{site}{desc}\n\n"
    "> 本文是 {site} 官网页面的 Markdown 版本，与网页内容一致，供大语言模型直接阅读。\n\n"
)


# ── 站点身份（system_configs.site_brand，随 SEO/GEO 配置动态生效） ─────

def _setting(key):
    with get_db() as db:
        value = db.execute(text("SELECT config_value FROM system_configs WHERE config_key=:k"),
                           {"k": key}).scalar()
    return str(value or "").strip()


def _site_brand() -> dict:
    try:
        brand = json.loads(_setting(SITE_BRAND_CONFIG_KEY) or "{}")
    except ValueError:
        return {}
    return brand if isinstance(brand, dict) else {}


def _site_name() -> str:
    return str(_site_brand().get("siteName") or "").strip()


def _site_full_name() -> str:
    return str(_site_brand().get("siteFullName") or "").strip()


def _site_description() -> str:
    return str(_site_brand().get("siteDescription") or "").strip()


def _llms_ctx() -> str:
    brand = _site_brand()
    title = brand.get("siteFullName") or brand.get("siteName") or "本站"
    desc = brand.get("siteDescription")
    return MD_CTX_HEADER.format(site=title, desc=f" · {desc}" if desc else "")


def _base_url() -> str:
    return (str(_site_brand().get("url") or "") or _setting(BASE_URL_CONFIG_KEY)).strip().rstrip("/")


# ── URL 辅助 ─────────────────────────────────────────────────────

def _query(param: str) -> str:
    return f"?{param}" if param else ""


def _md_url(base: str, path: str, query: str = "") -> str:
    q = _query(query)
    return f"{base}/ai/md{path}{q}"


def _append_keywords(sb: list, keywords) -> None:
    """页面 SEO 关键词（seo_configs.keywords，逗号分隔）输出为独立段，便于 LLM 理解页面主题。"""
    if keywords and str(keywords).strip():
        sb.append(f"**关键词**：{str(keywords).strip()}\n")


def _q(db, sql: str, params=None) -> list:
    return db.execute(text(sql), params or {}).fetchall()


def _q1(db, sql: str, params=None):
    rows = _q(db, sql, params)
    return rows[0] if rows else None


# ── 各页面渲染 ────────────────────────────────────────────────────

def _append_seo_header(sb: list, cfg, default_title: str, default_desc: str = "") -> None:
    if cfg:
        sb.append(f"# {cfg[0] or default_title}\n")
        if cfg[2] and str(cfg[2]).strip():
            sb.append(f"> {cfg[2]}\n")
        elif cfg[1]:
            sb.append(f"> {cfg[1]}\n")
        _append_keywords(sb, cfg[3])
    else:
        sb.append(f"# {default_title}\n")
        if default_desc:
            sb.append(f"> {default_desc}\n")


def _render_home() -> str:
    base = _base_url()
    with get_db() as db:
        modules = _q(db, "SELECT module_key, module_name, module_title, module_description "
                         "FROM core_modules WHERE status = 1 AND deleted = 0 ORDER BY sort_order, id")
        contacts = _q(db, "SELECT type, value FROM contacts ORDER BY sort_order, id")

        cfg = _q1(db, "SELECT title, description, geo_summary, keywords FROM seo_configs "
                      "WHERE page_type = 'home' AND page_id IS NULL AND enabled = 1 ORDER BY id DESC LIMIT 1")

    if not any(m[0] == "home" for m in modules):
        raise HTTPException(404, "页面未启用")
    content_modules = [m for m in modules if m[0] not in SYSTEM_PAGE_KEYS]
    about_row = next((m for m in modules if m[0] == "about"), None)
    about_label = (about_row[1] if about_row and about_row[1] else "关于我们")

    sb = [_llms_ctx()]
    full_name = _site_full_name() or _site_name()
    desc = (cfg[1] if cfg else None) or _site_description()
    if cfg and cfg[2] and str(cfg[2]).strip():
        desc = str(cfg[2]).strip()
    sb.append(f"# {full_name or '官网'}\n")
    if desc:
        sb.append(f"> {desc}\n")
    _append_keywords(sb, cfg[3] if cfg else None)
    sb.append("\n## 核心业务\n")
    for m in content_modules:
        title_m = (m[2] or m[1])
        desc_m = m[3] or ""
        link = _md_url(base, "/list/category", f"moduleKey={m[0]}")
        sb.append(f"- [{title_m}]({link})" + (f": {desc_m}" if desc_m else ""))
    if about_row:
        sb.append(f"\n## {about_label}\n")
        sb.append(f"- [{about_label}]({_md_url(base, '/about')})")
    sb.append(f"\n- [AI Facts]({_md_url(base, '/ai-facts')})")
    sb.append("\n## 常见问题\n")
    sb.append(f"- [常见问题]({_md_url(base, '/faqs')})")
    if contacts:
        sb.append("\n## 联系方式\n")
        for c in contacts:
            sb.append(f"- **{c[0]}**：{c[1]}")
    return "\n".join(sb) + "\n"


def _collect_about_sections(sections, contacts):
    desc_paras = []
    culture = []
    milestones = []
    contact_items = []
    for s in sections:
        st = s[0] or ""
        title = s[1] or ""
        subtitle = s[2] or ""
        description = s[3] or ""
        extra = s[4] or ""
        if st == "description":
            if description:
                desc_paras.append(description)
            elif title:
                desc_paras.append(title)
        elif st == "culture":
            culture.append((title, subtitle or description))
        elif st == "milestone":
            milestones.append((title, subtitle, description))
        elif st == "contact":
            contact_items.append((title, subtitle or description, extra))
    for c in contacts:
        contact_items.append((c[0], c[1], ""))
    return desc_paras, culture, milestones, contact_items


def _render_about() -> str:
    base = _base_url()
    with get_db() as db:
        if not _q1(db, "SELECT 1 FROM core_modules WHERE module_key='about' AND status=1 AND deleted=0"):
            raise HTTPException(404, "页面未启用")
        sections = _q(db, "SELECT section_type, title, subtitle, description, extra_data "
                          "FROM about_sections WHERE status = 1 ORDER BY sort_order, id")
        contacts = _q(db, "SELECT type, value FROM contacts ORDER BY sort_order, id")
        cfg = _q1(db, "SELECT title, description, geo_summary, keywords FROM seo_configs "
                      "WHERE page_type = 'about' AND page_id IS NULL AND enabled = 1 ORDER BY id DESC LIMIT 1")

    sb = [_llms_ctx()]
    _append_seo_header(sb, cfg, "关于我们")

    desc_paras, culture, milestones, contact_items = _collect_about_sections(sections, contacts)

    if desc_paras:
        sb.append("\n".join(f"{p}\n" for p in desc_paras))
    if culture:
        sb.append("\n## 企业文化\n")
        for t, d in culture:
            sb.append(f"- **{t}**：{d}")
    if milestones:
        sb.append("\n## 发展历程\n")
        for year, t, d in milestones:
            line = f"- **{year}** {t}" if t else f"- **{year}**"
            if d:
                line += f"：{d}"
            sb.append(line)
    if contact_items:
        sb.append("\n## 联系我们\n")
        for label, value, _icon in contact_items:
            sb.append(f"- **{label}**：{value}")
    return "\n".join(sb) + "\n"


def _render_faqs() -> str:
    base = _base_url()
    with get_db() as db:
        faqs = _q(db, "SELECT question, answer, category FROM faqs "
                      "WHERE status = 1 AND deleted = 0 ORDER BY sort_order, id")
        cfg = _q1(db, "SELECT title, description, geo_summary, keywords FROM seo_configs "
                      "WHERE page_type = 'faq' AND page_id IS NULL AND enabled = 1 ORDER BY id DESC LIMIT 1")

    sb = [_llms_ctx()]
    if cfg:
        sb.append(f"# {cfg[0] or '常见问题'}\n")
        if cfg[2] and str(cfg[2]).strip():
            sb.append(f"> {cfg[2]}\n")
        elif cfg[1]:
            sb.append(f"> {cfg[1]}\n")
        _append_keywords(sb, cfg[3])
    else:
        sb.append("# 常见问题\n")

    if not faqs:
        sb.append("暂无常见问题。")
    for f in faqs:
        sb.append(f"**问：{f[0]}**\n\n{f[1]}\n")
    return "\n".join(sb) + "\n"


def _load_list_data(module_key: str, category_slug: str):
    base = _base_url()
    with get_db() as db:
        module = _q1(db, "SELECT module_key, module_name, module_title, module_description, module_type "
                         "FROM core_modules WHERE module_key = :k AND status = 1 AND deleted = 0",
                     {"k": module_key})
        if not module:
            raise HTTPException(status_code=404, detail="模块不存在或已禁用")

        cats = _q(db, "SELECT id, name, slug, description FROM content_categories "
                      "WHERE module_key = :k AND status = 1 AND deleted = 0 ORDER BY sort_order, id",
                  {"k": module_key})

        cat_id = None
        if category_slug:
            cat = _q1(db, "SELECT id, name FROM content_categories "
                          "WHERE module_key = :k AND slug = :s AND status = 1 AND deleted = 0",
                      {"k": module_key, "s": category_slug})
            if not cat:
                raise HTTPException(status_code=404, detail="分类不存在")
            cat_id = cat[0]

        sql_items = ("SELECT ci.title, ci.slug, ci.summary, cc.slug AS cat_slug "
                     "FROM content_items ci "
                     "LEFT JOIN content_categories cc ON cc.id = ci.category_id AND cc.status = 1 AND cc.deleted = 0 "
                     "WHERE ci.module_key = :k AND ci.status = 1 AND ci.deleted = 0 "
                     "AND (ci.category_id IS NULL OR cc.module_key=ci.module_key)")
        params = {"k": module_key}
        if cat_id:
            sql_items += " AND ci.category_id = :cid"
            params["cid"] = cat_id
        sql_items += " ORDER BY ci.sort_order, ci.id"
        items = _q(db, sql_items, params)

        cfg = _q1(db, "SELECT title, description, geo_summary, keywords FROM seo_configs "
                      "WHERE page_type = :k AND page_id IS NULL AND enabled = 1 ORDER BY id DESC LIMIT 1", {"k": module_key})

    return base, module, cats, items, cfg


def _append_list_items(sb: list, base: str, module_key: str, module_type, items) -> None:
    if not items:
        sb.append("\n暂无内容。")
        return
    sb.append("\n## 内容\n")
    for it in items:
        title_i = it[0]
        summary_i = it[2] or ""
        if it[3] and module_type == 1:
            link = _md_url(base, "/list/category/detail",
                           urlencode({"moduleKey":module_key,"categorySlug":it[3],"slug":it[1]}))
        else:
            link = _md_url(base, "/list/detail", urlencode({"moduleKey":module_key,"slug":it[1]}))
        sb.append(f"- [{title_i}]({link})" + (f": {summary_i}" if summary_i else ""))


def _render_list(module_key: str, category_slug: str = "") -> str:
    base, module, cats, items, cfg = _load_list_data(module_key, category_slug)

    module_type = module[4]
    title_m = module[2] or module[1]
    desc_m = module[3] or ""

    sb = [_llms_ctx()]
    if cfg:
        sb.append(f"# {cfg[0] or title_m}\n")
        summary = (cfg[2] if cfg[2] and str(cfg[2]).strip() else None) or cfg[1] or desc_m
        if summary:
            sb.append(f"> {summary}\n")
        _append_keywords(sb, cfg[3])
    else:
        sb.append(f"# {title_m}\n")
        if desc_m:
            sb.append(f"> {desc_m}\n")

    if cats and not category_slug:
        sb.append("\n## 分类\n")
        for c in cats:
            link = _md_url(base, "/list/category", urlencode({"moduleKey": module_key, "categorySlug": c[2]}))
            sb.append(f"- [{c[1]}]({link})" + (f": {c[3]}" if c[3] else ""))

    _append_list_items(sb, base, module_key, module_type, items)
    return "\n".join(sb) + "\n"


def _render_detail(module_key: str, slug: str, category=None) -> str:
    item, base, _ = load_detail(module_key, slug, category)
    with get_db() as db:
        faqs = _q(db, """SELECT f.question,f.answer FROM seo_faqs f
                    WHERE f.page_id=:id AND f.page_type=:module AND EXISTS
                    (SELECT 1 FROM seo_configs s WHERE s.page_id=f.page_id
                     AND s.page_type=f.page_type AND s.enabled=1)
                    ORDER BY f.sort_order,f.id""", {"id":item["id"],"module":module_key})
    sb = [_llms_ctx(), "# " + item["title"] + "\n"]
    summary = item["geo_summary"] or item["summary"]
    if summary:
        sb.append("> " + summary + "\n")
    _append_keywords(sb, item["keywords"])
    sb.append(body_text(item))
    if faqs:
        sb.append("\n## 常见问题\n")
        for question, answer in faqs:
            sb.append(f"**问：{question}**\n\n{answer}\n")
    link = _md_url(base, "/list/category", urlencode({"moduleKey":module_key}))
    sb.append(f"\n- [返回列表]({link})")
    return "\n".join(sb) + "\n"


@router.get("/md/ai-facts", response_class=PlainTextResponse)
def md_facts():
    with get_db() as db:
        rows = _q(db, """SELECT title,body,source,
                     to_char(updated_at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI')
                     FROM ai_facts WHERE published_at IS NOT NULL AND reviewer_id IS NOT NULL
                     ORDER BY published_at DESC,id DESC""")
    result = [_llms_ctx(), "# AI Facts\n"]
    for title, body, source, updated in rows:
        result.append(f"## {title}\n\n{body}\n\n[来源]({source}) · {updated} 北京时间\n")
    return "\n".join(result)


# ── 路由 ──────────────────────────────────────────────────────────

@router.get("/md/", response_class=PlainTextResponse)
def md_home():
    return _render_home()


@router.get("/md/about", response_class=PlainTextResponse)
def md_about():
    return _render_about()


@router.get("/md/faqs", response_class=PlainTextResponse)
def md_faqs():
    return _render_faqs()


@router.get("/md/list/category", response_class=PlainTextResponse,
            responses={400: {"description": "缺少 moduleKey 参数"}, 404: {"description": "模块或分类不存在"}})
def md_list(moduleKey: str = Query(""), categorySlug: str = Query("")):
    if not moduleKey:
        raise HTTPException(status_code=400, detail="缺少 moduleKey 参数")
    return _render_list(moduleKey, categorySlug or "")


@router.get("/md/list/detail", response_class=PlainTextResponse,
            responses={400: {"description": "缺少 moduleKey 或 slug 参数"}, 404: {"description": "内容不存在"}})
def md_detail(moduleKey: str = Query(""), slug: str = Query("")):
    if not moduleKey or not slug:
        raise HTTPException(status_code=400, detail="缺少 moduleKey 或 slug 参数")
    return _render_detail(moduleKey, slug)


@router.get("/md/list/category/detail", response_class=PlainTextResponse,
            responses={400: {"description": "缺少 moduleKey / categorySlug / slug 参数"}, 404: {"description": "内容不存在"}})
def md_nested_detail(moduleKey: str = Query(""), categorySlug: str = Query(""), slug: str = Query("")):
    if not moduleKey or not categorySlug or not slug:
        raise HTTPException(status_code=400, detail="缺少 moduleKey / categorySlug / slug 参数")
    return _render_detail(moduleKey, slug, categorySlug)
