'use client';

import { useState } from 'react';
import { getImageUrl } from '@/lib/utils';

type Props = {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  naturalRatio?: boolean;
  priority?: boolean;
  className?: string;
  fit?: 'cover' | 'contain';
  onUnavailable?: () => void;
};

export default function SiteImage({
  src, alt, width = 640, height = 360, naturalRatio = false, priority = false, className = '', fit = 'contain', onUnavailable,
}: Props) {
  const url = getImageUrl(src);
  const [failed, setFailed] = useState<string | null>(null);
  const ratio = naturalRatio ? undefined : (width > 0 && height > 0 ? width + ' / ' + height : '16 / 9');
  if (!url || failed === url) {
    return (
      <span role={alt ? 'img' : undefined} aria-hidden={alt ? undefined : true} aria-label={alt || undefined} style={{ aspectRatio: ratio }}
        className={'flex items-center justify-center bg-slate-50 px-4 text-slate-600 ' + className}>
        <span className="truncate">{alt}</span>
      </span>
    );
  }
  return (
    <img src={url} alt={alt} width={naturalRatio ? undefined : width} height={naturalRatio ? undefined : height} className={className}
      style={priority ? undefined : { aspectRatio: ratio, objectFit: fit }}
      loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'}
      decoding="async" onError={() => { setFailed(url); onUnavailable?.(); }} />
  );
}
