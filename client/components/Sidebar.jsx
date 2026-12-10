import React from 'react';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Layers,
  ToggleLeft,
  SlidersHorizontal,
  Megaphone,
  ArrowLeftRight,
  LifeBuoy,
  ScrollText,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  X,
} from 'lucide-react';
import { hasPermission } from '../utils/rbac';

export const NAV_GROUPS = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, permission: 'dashboard.view' },
      { id: 'institutes', label: 'Institutes', icon: Building2, permission: 'institutes.view' },
      { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard, permission: 'subscriptions.view' },
    ],
  },
  {
    id: 'platform',
    label: 'Platform',
    items: [
      { id: 'plans', label: 'Plans', icon: Layers, permission: 'plans.view' },
      { id: 'features', label: 'Features', icon: ToggleLeft, permission: 'features.view' },
      { id: 'app-config', label: 'App Config', icon: SlidersHorizontal, permission: 'app_config.view' },
      { id: 'announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements.view' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { id: 'data-transfer', label: 'Data Transfer', icon: ArrowLeftRight, permission: 'data_transfer.view' },
      { id: 'support', label: 'Support & Ops', icon: LifeBuoy, permission: 'support.view' },
      { id: 'audit', label: 'Audit Log', icon: ScrollText, permission: 'audit.view' },
      { id: 'admins', label: 'Administrators', icon: ShieldCheck, permission: 'admins.view' },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, group: group.label }))
);

function formatRole(role) {
  if (!role) return 'Administrator';
  return String(role)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function SidebarContent({
  activeTab,
  onSelectTab,
  user,
  onLogout,
  collapsed,
  onToggleCollapse,
  mobile = false,
  onCloseMobile,
}) {
  const displayName = user?.name || user?.email?.split('@')[0] || 'Admin';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div className="flex flex-col h-full bg-surface border-r border-line select-none">
      {/* Brand Header */}
      <div className="h-14 px-3.5 border-b border-line flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className="flex items-center gap-2.5 min-w-0 text-left group"
        >
          <img
            src="/public/images/app_icon.png"
            alt="RyuBreed Academia"
            className="w-7 h-7 rounded-lg object-cover shrink-0 border border-line"
          />
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-display font-bold tracking-tight text-ink truncate leading-none">
                RyuBreed
              </p>
              <p className="text-[11px] text-ink-muted truncate mt-0.5 leading-none">
                Admin Console
              </p>
            </div>
          )}
        </button>

        {mobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-hover transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-hover transition-colors shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => hasPermission(user, item.permission));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.id}>
              {!collapsed && (
                <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-ink-muted">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        if (mobile) onCloseMobile?.();
                      }}
                      title={collapsed ? item.label : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center ${
                        collapsed ? 'justify-center px-2' : 'px-2.5'
                      } py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                        isActive
                          ? 'bg-brand/12 text-brand'
                          : 'text-ink-secondary hover:text-ink hover:bg-hover'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-brand' : 'text-ink-muted'
                        }`}
                      />
                      {!collapsed && <span className="ml-2.5 truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-2.5 border-t border-line shrink-0">
        {collapsed ? (
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="w-full flex items-center justify-center p-2 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        ) : (
          <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-subtle/60 border border-line/70">
            <div className="w-8 h-8 rounded-lg bg-brand/15 text-brand font-display font-semibold text-xs flex items-center justify-center shrink-0">
              {initials || 'A'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink truncate leading-snug">
                {displayName}
              </p>
              <p className="text-[11px] text-ink-muted truncate leading-snug">
                {formatRole(user?.role)}
              </p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-md text-ink-muted hover:text-danger hover:bg-danger/10 transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Sidebar({
  activeTab,
  onSelectTab,
  user,
  onLogout,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  return (
    <>
      {/* Desktop Rail */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        <SidebarContent
          activeTab={activeTab}
          onSelectTab={onSelectTab}
          user={user}
          onLogout={onLogout}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[65] lg:hidden flex console-fade">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-modal">
            <SidebarContent
              activeTab={activeTab}
              onSelectTab={onSelectTab}
              user={user}
              onLogout={onLogout}
              collapsed={false}
              mobile
              onCloseMobile={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
