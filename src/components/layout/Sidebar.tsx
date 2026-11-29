'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  LayoutDashboard,
  Activity,
  Bot,
  Heart,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  Dna,
  ScanLine,
  FlaskConical,
  type LucideIcon,
} from 'lucide-react';

const NAV_ITEMS: {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  badge?: string;
}[] = [
  { id: 'home', label: 'Home', icon: LayoutDashboard, href: '/' },
  { id: 'anatomy', label: 'Explore Body', icon: Activity, href: '/anatomy' },
  { id: 'imaging', label: 'Imaging', icon: ScanLine, href: '/imaging' },
  { id: 'research', label: 'Research', icon: FlaskConical, href: '/research' },
  { id: 'ai', label: 'Medical AI', icon: Bot, href: '/ai' },
  { id: 'health', label: 'My Health', icon: Heart, href: '/health' },
  { id: 'more', label: 'More', icon: MoreHorizontal, href: '/more' },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-[#1e293b] bg-[#0f1629] transition-all duration-300 flex-shrink-0 ${
          collapsed ? 'w-[68px]' : 'w-[220px]'
        }`}
      >
        {/* Logo */}
        <Link
          href="/"
          className="flex items-center gap-3 px-4 h-16 border-b border-[#1e293b] hover:bg-[#131b2e]/50 transition-colors"
        >
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-gradient-to-br from-[#00d4aa] to-[#00b894] flex-shrink-0">
            <Dna className="w-5 h-5 text-[#0a0e1a]" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden">
              <div className="text-sm font-bold text-white tracking-wide">MEDNEXUS</div>
              <div className="text-[10px] text-[#64748b] tracking-widest uppercase">
                Human Intelligence
              </div>
            </div>
          )}
        </Link>

        {/* Navigation */}
        <nav className="flex-1 py-4 px-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== '/' && pathname.startsWith(item.href));
            const Icon = item.icon;

            return (
              <Link
                key={item.id}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all relative ${
                  isActive
                    ? 'bg-[#00d4aa]/10 text-[#00d4aa]'
                    : 'text-[#94a3b8] hover:bg-[#1a2342] hover:text-white'
                }`}
                title={collapsed ? item.label : undefined}
              >
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-[#00d4aa] rounded-r-full" />
                )}
                <Icon className="w-[18px] h-[18px] flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded-full bg-[#1a2342] border border-[#2d3a52] text-[#64748b]">
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Collapse toggle */}
        <div className="p-2 border-t border-[#1e293b]">
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="flex items-center justify-center w-full py-2 rounded-lg text-[#64748b] hover:bg-[#1a2342] hover:text-white transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-[#0f1629]/95 backdrop-blur-md border-t border-[#1e293b] flex items-center justify-around h-14 px-2"
      >
        {NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== '/' && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-medium ${
                isActive ? 'text-[#00d4aa]' : 'text-[#94a3b8]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
