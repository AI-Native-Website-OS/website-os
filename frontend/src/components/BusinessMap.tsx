import { ArrowUpRight, Network } from 'lucide-react';
import { categoryUrl, listUrl } from '@/lib/moduleConfig';
import { publicBranches } from '@/lib/businessMap.mjs';

export default function BusinessMap({ branches, label }: {
  branches: ReturnType<typeof publicBranches>;
  label: string;
}) {
  if (!branches.length) return null;
  return (
    <nav data-business-map="" aria-label={label} className="business-map">
      <h2><Network aria-hidden="true" size={21} />{label}</h2>
      <ul className="map-branches">
        {branches.map(branch => (
          <li key={branch.key}>
            <a href={listUrl(branch.key)} className="branch-title">
              <span>{branch.label}</span><ArrowUpRight size={18} aria-hidden="true" />
            </a>
            {branch.description && <p>{branch.description}</p>}
            {branch.children.length > 0 && (
              <ul className="map-leaves">
                {branch.children.map(child => (
                  <li key={child.slug}>
                    <a href={categoryUrl(branch.key, child.slug)}>{child.label}</a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
