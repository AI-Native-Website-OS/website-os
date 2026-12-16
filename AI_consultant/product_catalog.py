"""Resolve category ownership from the published product directory."""
import re
from urllib.parse import urlencode
from sqlalchemy import text
from db import get_db

DIRECTORY = re.compile(r"产品分类|产品类别|几类产品|哪些产品|产品有哪些|产品线|产品目录|产品矩阵|产品归属|产品分为|product (?:groups?|categories|catalog)", re.I)
FOLLOW = re.compile(r"归属|从属|隶属|所属|关系|分不清|还有|属于|分类|哪一类|哪类|which category|what else",re.I)
CLARIFY = {"zh":"请补充产品名称或分类名称，我可以帮您核对官网目录中的归属关系。",
           "en":"Which product or category do you mean? I can check the published catalog."}


def resolve(question, language, sid, question_id):
    directory, follow = DIRECTORY.search(question), FOLLOW.search(question)
    if not directory and not follow:
        return None
    with get_db() as db:
        rows = db.execute(text("""
            SELECT c.name, i.title, i.slug, i.id
            FROM content_items i JOIN core_modules m ON i.module_key=m.module_key
            JOIN content_categories c ON c.id=i.category_id AND c.module_key=i.module_key
            WHERE i.module_key='products' AND m.deleted=0 AND m.status=1
            AND c.status=1 AND c.deleted=0 AND i.status=1 AND i.deleted=0
            ORDER BY c.sort_order,c.id,i.sort_order,i.id
        """)).all()
        groups = {row.name for row in rows if row.name in question}
        named = {row.title for row in rows if row.title in question}
        if not directory and not groups and not named and sid and question_id:
            # Use only an existing public category label from a recent catalog question.
            previous = db.scalars(text("""
                SELECT content #>> '{}' FROM ai_message
                WHERE session_id=:sid AND role='user' AND id<:qid
                ORDER BY id DESC LIMIT 2
            """),{"sid":sid, "qid":question_id})
            for earlier in previous:
                if DIRECTORY.search(earlier or ""):
                    groups = {row.name for row in rows if row.name in earlier}
                    break
                if not FOLLOW.search(earlier or ""):
                    break
    if not groups and not named and not directory:
        if re.search(r"归属|从属|隶属|分类|哪类|哪一类|which category",question,re.I):
            return CLARIFY.get(language,CLARIFY["zh"]), []
        return None
    if not rows:
        return None
    sections, links = {}, []
    for row in rows:
        if (groups and row.name not in groups) or (named and row.title not in named):
            continue
        sections.setdefault(row.name,[]).append(row.title)
        links.append(dict(id=row.id,moduleKey="products",title=row.title,slug=row.slug,
                          url="/list/detail/?"+urlencode({"moduleKey":"products","slug":row.slug})))
    if not links:
        return CLARIFY.get(language,CLARIFY["zh"]), []
    heading = "Published product categories" if language=="en" else "官网已发布的产品分类"
    return heading + "\n\n" + "\n".join("- **"+name+"** · "+"、".join(titles)
                                          for name,titles in sections.items()), links
