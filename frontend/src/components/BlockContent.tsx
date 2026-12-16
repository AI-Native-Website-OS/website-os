'use client';

import { parseBlock, type BlockData, type BlockItem } from '@/lib/renderBlock';
import { useI18n } from '@/i18n/I18nProvider';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import * as LucideIcons from 'lucide-react';
import SiteImage from '@/components/SiteImage';
import { HtmlBlockView } from '@/components/HtmlBlockView';

function IconComp({ name, className = 'w-5 h-5' }: { name?: string; className?: string }) {
  if (!name) return null;
  const C = Object.prototype.hasOwnProperty.call(LucideIcons.icons, name)
    ? LucideIcons.icons[name as keyof typeof LucideIcons.icons] : undefined;
  return C ? <C className={className} /> : null;
}

interface BlockContentProps {
  type: string;
  data: unknown;
}

/**
 * 按展示类型渲染区块内容体（不含外层 section/背景/标题）。
 * 抽取自 BlockRenderer，供首页区块与内容详情页复用。
 */
export function BlockContent({ type, data: raw }: BlockContentProps) {
  const data = parseBlock(type, raw);
  if (!data) return null;
  switch (type) {
    case 'list': return <ListContent data={data} />;
    case 'module': return <ModuleContent data={data} />;
    case 'image_text': return <ImageTextContent data={data} />;
    case 'timeline': return <TimelineContent data={data} />;
    case 'rich_text': return <RichTextContent data={data} />;
    case 'html': return <HtmlContent data={data} />;
    case 'carousel': return <CarouselContent data={data} />;
    default: return null;
  }
}

// ─── 列表（表格展示） ─────────────────────────────────────
function ListContent({ data }: {data: BlockData}) {
  const cols = (data.columns && data.columns.length > 0) ? data.columns : ['key', 'value'];
  const rows = data.rows || [];
  if (rows.length === 0) return null;
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="max-w-6xl mx-auto">
      <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-gray-50">
              {cols.map((col: string, i: number) => (
                <th key={i} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row, i: number) => (
              <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                {cols.map((col: string, ci: number) => {
                  const val = Object.prototype.hasOwnProperty.call(row,col) ? row[col] : null;
                  return (
                    <td key={ci} className="px-4 py-3 text-gray-700 whitespace-nowrap">
                      {val === '' ? '-' : (val ?? '-')}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  );
}

// ─── 模块（支持单模块/多模块） ─────────────────────────────
function ModuleContent({ data }: {data: BlockData}) {
  const items = data.items || [];

  const renderModuleCard = (mod: BlockItem, i: number) => (
    <motion.div
      key={i}
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: i * 0.08 }}
      className="p-6 md:p-8 bg-white rounded-2xl border border-gray-100 shadow-sm text-center"
    >
      {mod.icon && (
        <div className="w-12 h-12 bg-black rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-md">
          <IconComp name={mod.icon} className="w-6 h-6 text-white" />
        </div>
      )}
      {mod.title && <h3 className="text-lg font-semibold text-black mb-2">{mod.title}</h3>}
      {mod.subtitle && <p className="text-sm text-gray-400 mb-3">{mod.subtitle}</p>}
      {mod.description && <p className="text-sm text-gray-600 leading-relaxed">{mod.description}</p>}
    </motion.div>
  );

  if (items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="p-8 md:p-12 bg-white rounded-2xl border border-gray-100 shadow-sm text-center"
        >
          {data.icon && (
            <div className="w-14 h-14 bg-black rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-md">
              <IconComp name={data.icon} className="w-7 h-7 text-white" />
            </div>
          )}
          {data.title && <h3 className="text-xl font-semibold text-black mb-2">{data.title}</h3>}
          {data.subtitle && <p className="text-sm text-gray-400 mb-4">{data.subtitle}</p>}
          {data.description && <p className="text-base text-gray-600 leading-relaxed">{data.description}</p>}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((mod: BlockItem, i: number) => renderModuleCard(mod, i))}
      </div>
    </div>
  );
}

// ─── 图文 ───────────────────────────────────────────────────
function ImageTextContent({ data }: {data: BlockData}) {
  const groups = data.groups || [];
  return (
    <div className="max-w-5xl mx-auto space-y-10">
      {groups.map((g, i: number) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.1 }}
          className={`flex flex-col ${i % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse'} items-center gap-8`}
        >
          <div className="w-full md:w-1/2">
            {g.image && (
              <SiteImage src={g.image} alt={g.alt || g.title || ''} className="w-full h-auto rounded-xl shadow-sm object-cover" />
            )}
          </div>
          <div className="w-full md:w-1/2">
            <p className="text-base text-gray-600 leading-relaxed">{g.description}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

// ─── 时间线 ─────────────────────────────────────────────────
function TimelineContent({ data }: {data: BlockData}) {
  const timeline = data.timeline || [];

  function renderNodeContent(node: BlockItem) {
    return (
      <div className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm">
        {node.date && <span className="text-xs font-bold text-black bg-gray-100 px-3 py-1 rounded-full inline-block mb-2">{node.date}</span>}
        {node.content && <p className="text-sm text-gray-700 leading-relaxed">{node.content}</p>}
        {node.tag && <span className="text-xs text-gray-400 mt-2 inline-block">{node.tag}</span>}
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="relative">
        <div className="absolute left-4 md:left-1/2 top-0 bottom-0 w-px bg-gradient-to-b from-black via-gray-300 to-transparent md:-translate-x-px" />
        <div className="space-y-10">
          {timeline.map((node, i: number) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: i % 2 === 0 ? -20 : 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className={`relative flex flex-col md:flex-row items-start gap-4 md:gap-8 ${i % 2 === 0 ? 'md:flex-row' : 'md:flex-row-reverse'}`}
            >
              <div className="hidden md:flex md:w-1/2 justify-end">
                {i % 2 === 0 && renderNodeContent(node)}
              </div>
              <div className="absolute left-4 md:left-1/2 top-1.5 w-3 h-3 bg-black rounded-full shadow-md md:-translate-x-1.5 z-10" />
              <div className="pl-10 md:pl-0 md:w-1/2">
                {i % 2 !== 0 && renderNodeContent(node)}
                {i % 2 === 0 && <div className="hidden md:block" />}
              </div>
              <div className="md:hidden w-full pl-10 -mt-2">
                {renderNodeContent(node)}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── 富文本 ─────────────────────────────────────────────────
function RichTextContent({ data }: {data: BlockData}) {
  return (
    <div className="max-w-4xl mx-auto">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        className="prose prose-sm md:prose-base max-w-none text-gray-600"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(data.content ?? '') }}
      />
    </div>
  );
}

// ─── HTML 源码（iframe 原样渲染，与后台编辑器预览结构一致） ─────
// 独立 HTML 源码块由 HtmlBlockView 的非同源沙箱隔离。
function HtmlContent({ data }: {data: BlockData}) {
  const html = data.html || '';
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
    >
      <HtmlBlockView html={html} />
    </motion.div>
  );
}

// ─── 轮播图（叠放拖拽） ───────────────────────────────────
function CarouselContent({ data }: {data: BlockData}) {
  const items = data.items || [];
  const n = items.length;
  const [virtualIndex, setVirtualIndex] = useState(0);
  const { t } = useI18n();
  const [paused, setPaused] = useState(false);
  const current = n ? ((virtualIndex % n) + n) % n : 0;
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPaused(true);
  }, []);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const autoPlay = data.autoPlay !== false;
  const interval = (data.interval || 3) * 1000;
  const startXRef = useRef(0);
  const trackDragRef = useRef(false);
  const trackRef = useRef<HTMLDivElement>(null);

  const playing = autoPlay && n > 1 && !paused && !hovered && !keyboardFocus && !isDragging;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setVirtualIndex(prev => prev + 1), interval);
    return () => clearInterval(timer);
  }, [playing, interval]);

  if (n === 0) return null;

  const goTo = (v: number) => setVirtualIndex(v);

  const handleDragStart = (clientX: number) => {
    trackDragRef.current = true;
    startXRef.current = clientX;
    setIsDragging(true);
    setDragOffset(0);
  };

  const handleDragMove = (clientX: number) => {
    if (!trackDragRef.current) return;
    const width = trackRef.current?.clientWidth || 1;
    const delta = (clientX - startXRef.current) / width;
    setDragOffset(delta);
  };

  const handleDragEnd = () => {
    if (!trackDragRef.current) return;
    trackDragRef.current = false;
    setIsDragging(false);

    const threshold = 0.25;
    if (dragOffset < -threshold) {
      goTo(virtualIndex + 1);
    } else if (dragOffset > threshold) {
      goTo(virtualIndex - 1);
    }
    setDragOffset(0);
  };

  const getSlideStyle = (i: number) => {
    const nextIdx = (current + 1) % n;
    const prevIdx = (current - 1 + n) % n;

    let pos;
    if (i === current) {
      pos = dragOffset;
    } else if (i === nextIdx) {
      pos = 1 + dragOffset;
    } else if (i === prevIdx) {
      pos = -1 + dragOffset;
    } else {
      return {
        transform: 'translateX(150%) scale(0.7)',
        opacity: 0,
        zIndex: 0,
        pointerEvents: 'none' as const,
      };
    }

    if (Math.abs(pos) > 1.5) {
      return {
        transform: `translateX(${pos > 0 ? 150 : -150}%) scale(0.7)`,
        opacity: 0,
        zIndex: 0,
        pointerEvents: 'none' as const,
      };
    }

    const translateX = pos * 20;
    const scale = 1 - Math.abs(pos) * 0.18;
    const zIndex = 10 - Math.abs(Math.round(pos));
    const opacityVal = Math.abs(pos) > 1 ? 1 - (Math.abs(pos) - 1) * 2 : 1;

    return {
      transform: `translateX(${translateX}%) scale(${Math.max(0.7, scale)})`,
      zIndex,
      opacity: Math.max(0, opacityVal),
    };
  };

  return (
    <motion.div role="region" aria-label={t('publicComp.carousel')}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocus={event => setKeyboardFocus(event.target.matches(':focus-visible'))}
      onBlur={() => setKeyboardFocus(false)}
      onKeyDown={event => {
        if (n < 2) return;
        setKeyboardFocus(true);
        const targets: Record<string, number> = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: n - 1 };
        if (!Object.prototype.hasOwnProperty.call(targets, event.key)) return;
        event.preventDefault();
        goTo(targets[event.key]);
      }}
      initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} className="block-carousel relative isolate max-w-5xl mx-auto">
      <div className="relative overflow-hidden rounded-2xl aspect-[21/9] bg-transparent select-none"
        onMouseDown={(e) => handleDragStart(e.clientX)}
        onMouseMove={(e) => handleDragMove(e.clientX)}
        onMouseUp={handleDragEnd}
        onMouseLeave={handleDragEnd}
        onTouchStart={(e) => handleDragStart(e.touches[0].clientX)}
        onTouchMove={(e) => handleDragMove(e.touches[0].clientX)}
        onTouchEnd={handleDragEnd}
        onTouchCancel={handleDragEnd}
      >
        <div ref={trackRef} className="w-full h-full">
          {items.map((item, i: number) => (
            <div
              key={i}
              aria-hidden={i !== current}
              className="absolute inset-0 rounded-xl overflow-hidden"
              style={{
                ...getSlideStyle(i),
                transition: isDragging ? 'none' : 'transform 0.45s cubic-bezier(0.25, 0.46, 0.45, 0.94), opacity 0.45s ease-in-out',
              }}
            >
              {item.image && (
                <SiteImage src={item.image} alt={item.alt || item.title || t('publicComp.slidePosition', { current: i + 1, total: n })} className="w-full h-full object-contain pointer-events-none"  />
              )}
            </div>
          ))}
        </div>
      </div>
      {n > 1 && (
        <>
          {autoPlay && (
            <button type="button" className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:bottom-3 focus-visible:left-1/2 focus-visible:z-20 focus-visible:-translate-x-1/2 focus-visible:rounded-full focus-visible:bg-slate-900 focus-visible:px-4 focus-visible:py-2 focus-visible:text-white"
              onClick={() => setPaused(value => !value)}>
              {t(paused ? 'publicComp.playSlides' : 'publicComp.pauseSlides')}
            </button>
          )}
          <button type="button" aria-label={t('publicComp.previousSlide')}
            className="slide-arrow left-3 sm:left-5" onMouseDown={event => event.preventDefault()}
            onClick={() => goTo(current - 1)}>
            <LucideIcons.ChevronLeft size={25} aria-hidden="true" />
          </button>
          <button type="button" aria-label={t('publicComp.nextSlide')}
            className="slide-arrow right-3 sm:right-5" onMouseDown={event => event.preventDefault()}
            onClick={() => goTo(current + 1)}>
            <LucideIcons.ChevronRight size={25} aria-hidden="true" />
          </button>
          <span className="sr-only" aria-live={playing ? 'off' : 'polite'}>
            {t('publicComp.slidePosition', { current: current + 1, total: n })}
          </span>
        </>
      )}
    </motion.div>
  );
}