import logo from '@/assets/umkendari-fakultas-hukum-logo.png.asset.json';
import { cn } from '@/lib/utils';

export function PortalLogo({ className }: { className?: string }) {
  return <img src={logo.url} alt="Universitas Muhammadiyah Kendari — Fakultas Hukum" className={cn('block h-auto w-4/5 object-contain', className)} />;
}