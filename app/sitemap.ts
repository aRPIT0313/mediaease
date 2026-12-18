export const dynamic = 'force-static';
export const revalidate = false;

import type { MetadataRoute } from 'next';
import { tools } from '@/lib/tools';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://mediaease.example';
  return [
    { url: base, changeFrequency: 'weekly', priority: 1 },
    ...tools.map((tool) => ({
      url: `${base}/${tool.slug}/`,
      changeFrequency: 'monthly' as const,
      priority: tool.popular ? 0.9 : 0.7,
    })),
    ...['privacy', 'terms', 'about', 'contact'].map((page) => ({
      url: `${base}/${page}/`,
      changeFrequency: 'yearly' as const,
      priority: 0.3,
    })),
  ];
}
