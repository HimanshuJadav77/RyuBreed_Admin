import React from 'react';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Sliders,
  ToggleLeft,
  Settings,
  Megaphone,
  FileSpreadsheet,
  LifeBuoy,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { PERMISSIONS, hasPermission } from '../utils/rbac.js';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, permission: PERMISSIONS.VIEW_DASHBOARD },
  { id: 'institutes', label: 'Institutes', icon: Building2, permission: PERMISSIONS.VIEW_INSTITUTES },
  { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard, permission: PERMISSIONS.VIEW_SUBSCRIPTIONS },
  { id: 'plans', label: 'Plans', icon: Sliders, permission: PERMISSIONS.VIEW_PLANS },
  { id: 'features', label: 'Features', icon: ToggleLeft, permission: PERMISSIONS.VIEW_PLANS },
  { id: 'app-config', label: 'App config', icon: Settings, permission: PERMISSIONS.VIEW_DASHBOARD },
  { id: 'announcements', label: 'Announcements', icon: Megaphone, permission: PERMISSIONS.VIEW_DASHBOARD },
  { id: 'data-transfer', label: 'Import / export', icon: FileSpreadsheet, permission: PERMISSIONS.EXPORT_DATA },
  { id: 'support', label: 'Support', icon: LifeBuoy, permission: PERMISSIONS.VIEW_SUPPORT },
  { id: 'audit', label: 'Audit log', icon: ShieldAlert, permission: PERMISSIONS.VIEW_AUDIT },
  { id: 'admins', label: 'Admins', icon: Users, permission: PERMISSIONS.MANAGE_ADMINS },
];

export default function Sidebar({ user, currentTab, onSelectTab, mobileOpen, onCloseMobile }) {
  const visibleItems = NAV_ITEMS.filter((item) => hasPermission(user, item.permission));
  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden"
        />
      )}

      <aside
        className={`fixed md:sticky top-14 bottom-0 left-0 z-30 w-60 bg-zinc-950/95 backdrop-blur border-r border-zinc-800/80 flex flex-col justify-between py-4 transition-transform duration-300 ease-out md:translate-x-0 ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
        style={{ height: 'calc(100vh - 3.5rem)' }}
      >
        <nav aria-label="Admin navigation" className="px-3 space-y-1 flex-1 min-h-0 overflow-y-auto scroll-smooth">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 ${
                  isActive
                    ? 'bg-zinc-900 text-zinc-100 border border-zinc-800/80 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
                }`}
              >
                <span
                  className={`absolute left-0 top-1/2 -translate-y-1/2 h-5 w-0.5 rounded-full bg-indigo-500 transition-opacity duration-200 ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                  aria-hidden="true"
                />
                <Icon size={16} className={isActive ? 'text-indigo-400' : 'text-zinc-500 group-hover:text-zinc-400 transition-colors'} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

