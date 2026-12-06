import logo from '@/assets/umkendari-fakultas-hukum-logo.png.asset.json';
import { cn } from '@/lib/utils';
import { useLoaderData } from '@tanstack/react-router';

export function PortalLogo({ className, src }: { className?: string; src?: string | null }) {
  const data = useLoaderData({ from: '__root__' });
  const source = (src === undefined ? data.portal.identity?.logo_url : src) || logo.url;
  return <img src={source} alt="Universitas Muhammadiyah Kendari — Fakultas Hukum" className={cn('block h-auto max-h-20 w-4/5 object-contain object-left', className)} />;
}