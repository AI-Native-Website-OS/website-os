'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import SiteImage from '@/components/SiteImage';
import { useI18n } from '@/i18n/I18nProvider';
import { useHomeList, HomeRetry } from '@/components/HomeList';
import { categoryFilterValue, categoryUrl, detailUrl, listUrl, moduleHref } from '@/lib/moduleConfig';
import type { CoreModule, ContentItem, ContentModuleCategory } from '@/types';

// 根据核心模块配置返回首页网格列数类名（默认 4 列）
const moduleColClass = (m?: CoreModule): string => {
  const n = m?.moduleColumns && m.moduleColumns >= 1 && m.moduleColumns <= 6 ? m.moduleColumns : 4;
  const map: Record<number, string> = {
    1: 'lg:grid-cols-1',
    2: 'lg:grid-cols-2',
    3: 'lg:grid-cols-3',
    4: 'lg:grid-cols-4',
    5: 'lg:grid-cols-5',
    6: 'lg:grid-cols-6',
  };
  return map[n] || 'lg:grid-cols-4';
};

// 首页核心模块区块展示条数：与「核心模块管理」配置的列数一致（默认 4 列），不足时不补足
const moduleRowLimit = (m?: CoreModule): number => {
  const n = m?.moduleColumns;
  return n && n >= 1 && n <= 6 ? n : 4;
};

// 首页区块斑马纹背景：按渲染位置奇偶交替
const sectionBg = (i: number): string => (i % 2 === 0 ? 'bg-gray-50' : 'bg-white');

type Source<T> = ReturnType<typeof useHomeList<T>>;
type Card = {id: number; name: string; description?: string; coverImage?: string; href: string};
type Base = {module: CoreModule; index: number};

function CardSection({module:m,index,source,counts,cards,label,href}: Base & {
  source: Source<unknown>; counts?:Source<ContentItem>; cards:Card[]; label:string; href:string;
}) {
  const { t } = useI18n();
  const generic = !['products','solutions','resources','cases'].includes(m.moduleKey);
  return (
    <section aria-busy={source.loading} id={`section-${m.moduleKey}`} className={`py-12 ${sectionBg(index)}`}>
      <div className={"max-w-[95rem] mx-auto px-6"+(generic?" text-center":"")}>
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="section-header">
          <h2 className="section-title">{m.moduleTitle || m.moduleName}</h2>
          {m.moduleDescription && <p className="section-subtitle mx-auto">{m.moduleDescription}</p>}
        </motion.div>
        <HomeRetry source={source} name={m.moduleTitle || m.moduleName} />
        {counts && <HomeRetry source={counts} name={t('publicHome.countsLabel')} />}
        {(cards.length>0 || (!generic && m.moduleKey!=="resources")) && <div className={`grid grid-cols-1 md:grid-cols-2 ${moduleColClass(m)} gap-5 text-left ${m.moduleKey==="resources"?"mb-6":""}`}>
          {cards.map((line, index) => (
            <motion.div key={line.id} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: index * 0.05 }}>
              <Link href={line.href} className="block p-4 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors group h-full">
                {line.coverImage && <SiteImage src={line.coverImage} alt={line.name}
                  naturalRatio={m.moduleKey === 'solutions'} className="w-full h-auto rounded-lg mb-3" />}
                <h3 className="text-lg font-semibold text-black mb-1 group-hover:text-gray-700 line-clamp-2">{line.name}</h3>
                <p className="text-base text-gray-500 leading-relaxed line-clamp-2">{line.description}</p>
              </Link>
            </motion.div>
          ))}
        </div>}
        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} className="mt-8">
          <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-medium text-black hover:text-gray-600 transition-colors">
            {label} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </motion.div>
      </div>
    </section>
  );
}

const labels = {products:'viewAllProducts',solutions:'viewAllSolutions',resources:'viewAllResources'};
const contentCard = (key:string, item:ContentItem):Card => ({
  id:item.id, name:item.title, description:item.summary, coverImage:item.coverImage, href:detailUrl(key,item.slug),
});

export function HomeModule({module:m,index,products,solutions,resources,cases,homeCases,counts,homeProductCounts}: Base & {
  products:Source<ContentModuleCategory>; solutions:Source<ContentModuleCategory>; resources:Source<ContentModuleCategory>;
  cases:Source<ContentItem>; homeCases:ContentItem[]; counts:Source<ContentItem>; homeProductCounts:Record<string,number>;
}) {
  const { t }=useI18n();
  const key=m.moduleKey;
  if (key==='cases') return <CardSection module={m} index={index} source={cases} href={listUrl(key)}
    label={t('publicHome.viewCases')} cards={homeCases.map(c=>contentCard(key,c))} />;
  if (key!=='products' && key!=='solutions' && key!=='resources') return <CustomSection module={m} index={index} />;
  const source={products,solutions,resources}[key];
  const cards=source.items.slice(0,moduleRowLimit(m)).map(line=>({
    id:line.id, name:line.name, coverImage:line.coverImage, href:categoryUrl(key,categoryFilterValue(line)),
    description:key==='resources' ? t('publicHome.viewResource') : line.description || (key==='solutions'
      ? t('publicHome.viewSolution') : counts.ready ? t('publicHome.productCount',{n:homeProductCounts[line.name]||0}) : ''),
  }));
  return <CardSection module={m} index={index} source={source} cards={cards} counts={key==='products'?counts:undefined}
    href={listUrl(key)} label={t('publicHome.'+labels[key])} />;
}

function CustomSection({module:m,index}:Base) {
  const { t }=useI18n();
  const nested=m.moduleType!==2;
  const source=useHomeList<ContentModuleCategory|ContentItem>('/content/'+m.moduleKey+(nested?'/categories':''),nested?0:6);
  const cards=source.items.slice(0,moduleRowLimit(m)).map(item=>'name' in item ? {
    id:item.id,name:item.name,coverImage:item.coverImage,href:categoryUrl(m.moduleKey,categoryFilterValue(item)),
    description:item.description || t('publicHome.viewModule',{name:m.moduleName}),
  } : contentCard(m.moduleKey,item));
  return <CardSection module={m} index={index} source={source} cards={cards}
    href={moduleHref(m)} label={t('publicHome.enterModule',{name:m.moduleName})} />;
}
