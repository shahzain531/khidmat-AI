import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  Building2,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  HandHeart,
  LayoutDashboard,
  ListChecks,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  Package,
  PlusCircle,
  ShieldCheck,
  TrendingUp,
  UserCog,
  X,
} from 'lucide-react';
import { ROLE_LABELS, type UserProfile, type UserRole } from '../types/khidmat';
import type { NotificationRecord } from '../types/domain';
import { BrandIcon, BrandLogo } from './BrandLogo';

export interface NavItem {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  beneficiary: [
    { id: 'overview', label: 'My Requests', icon: LayoutDashboard },
    { id: 'submit', label: 'Submit Request', icon: PlusCircle },
    { id: 'organizations', label: 'Organizations', icon: Building2 },
    { id: 'assistant', label: 'AI Assistant', icon: MessageSquareText },
    { id: 'alerts', label: 'Alerts & Inbox', icon: Bell },
    { id: 'profile', label: 'My Profile', icon: UserCog },
  ],
  volunteer: [
    { id: 'overview', label: 'Available Tasks', icon: HandHeart },
    { id: 'activity', label: 'My Activity', icon: BarChart3 },
    { id: 'alerts', label: 'Alerts & Inbox', icon: Bell },
    { id: 'profile', label: 'Volunteer Profile', icon: UserCog },
  ],
  organization: [
    { id: 'overview', label: 'Incoming Queue', icon: ClipboardList },
    { id: 'resources', label: 'Inventory Stock', icon: Package },
    { id: 'distribution', label: 'Distribution', icon: BarChart3 },
    { id: 'donations', label: 'Donations', icon: HandHeart },
    { id: 'alerts', label: 'Alerts & Inbox', icon: Bell },
  ],
  admin: [
    { id: 'overview', label: 'Analytics Overview', icon: LayoutDashboard },
    { id: 'impact', label: 'Impact Analytics', icon: BarChart3 },
    { id: 'forecasting', label: 'Demand & Shortages', icon: TrendingUp },
    { id: 'waitlist', label: 'Waiting List', icon: ListChecks },
    { id: 'map', label: 'Karachi Needs Map', icon: MapPin },
    { id: 'requests', label: 'Request Queue', icon: ClipboardList },
    { id: 'directory', label: 'Orgs & Users', icon: ShieldCheck },
    { id: 'donations', label: 'Donations', icon: HandHeart },
    { id: 'alerts', label: 'Alerts & Audit', icon: Bell },
    { id: 'assistant', label: 'AI Assistant', icon: MessageSquareText },
  ],
};

interface DashboardShellProps {
  profile: UserProfile;
  activeTab: string;
  routeKey?: string;
  signingOut?: boolean;
  notifications?: NotificationRecord[];
  onMarkNotificationRead?: (id: string) => Promise<void>;
  onSelectTab: (tab: string) => void;
  onSignOut: () => void;
  onBackToLanding: () => void;
  children: ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'khidmat_sidebar_collapsed';

export function DashboardShell({
  profile,
  activeTab,
  routeKey,
  signingOut = false,
  notifications = [],
  onMarkNotificationRead,
  onSelectTab,
  onSignOut,
  onBackToLanding,
  children,
}: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const navItems = ROLE_NAV_ITEMS[profile.role];
  const currentTabLabel = navItems.find((i) => i.id === activeTab)?.label ?? 'Dashboard';
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [activeTab, profile.role, routeKey]);

  useEffect(() => {
    if (!notifOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [notifOpen]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const renderSidebar = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed;
    return (
      <div className="flex flex-col h-full bg-[#06101E]/96 backdrop-blur-xl border-r border-white/[0.08] text-[#F8FAFC]">
        <div
          className={`h-16 flex items-center border-b border-white/[0.08] shrink-0 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-5'
          }`}
        >
          <button
            type="button"
            onClick={onBackToLanding}
            className="cursor-pointer whitespace-nowrap shrink-0 flex items-center"
            aria-label="Khidmat AI home"
          >
            {isCollapsed ? (
              <BrandIcon variant="light" className="w-8 h-8" />
            ) : (
              <BrandLogo variant="light" size="md" />
            )}
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {!isCollapsed ? (
          <div className="mx-3 mt-4 p-3.5 rounded-xl bg-gradient-to-br from-[#10243D]/80 to-[#0B1B30]/80 border border-white/[0.08] shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#12B8A6] to-[#42D9E8] text-[#081426] font-bold text-sm flex items-center justify-center shrink-0">
                {profile.displayName.trim().charAt(0).toUpperCase() || 'K'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#F8FAFC] truncate">
                  {profile.displayName}
                </p>
                <p className="text-[11px] font-medium text-[#42D9E8] truncate">
                  {ROLE_LABELS[profile.role]}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] text-slate-400 truncate border-t border-white/[0.07] pt-2">
              {profile.district} District · {profile.email}
            </p>
          </div>
        ) : (
          <div className="mt-4 flex justify-center shrink-0">
            <div
              title={`${profile.displayName} · ${ROLE_LABELS[profile.role]}`}
              className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#12B8A6] to-[#42D9E8] text-[#081426] font-bold text-sm flex items-center justify-center"
            >
              {profile.displayName.trim().charAt(0).toUpperCase() || 'K'}
            </div>
          </div>
        )}

        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto khidmat-scroll">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const showDot = item.id === 'alerts' && unreadCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                title={isCollapsed ? item.label : undefined}
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap relative ${
                  isCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5'
                } ${
                  active
                    ? 'bg-gradient-to-r from-[#12B8A6]/22 to-[#42D9E8]/10 text-[#F8FAFC] border border-[#42D9E8]/30 shadow-sm shadow-[#12B8A6]/15'
                    : 'text-slate-400 hover:bg-white/[0.06] hover:text-[#F8FAFC] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#42D9E8]' : ''}`} />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
                {showDot && (
                  <span
                    className={`${
                      isCollapsed
                        ? 'absolute top-2 right-3 w-2 h-2 rounded-full bg-[#42D9E8]'
                        : 'ml-auto px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#42D9E8] text-[#081426]'
                    }`}
                  >
                    {isCollapsed ? '' : unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-3 py-4 border-t border-white/[0.08] space-y-1.5 shrink-0">
          {!isMobile && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`w-full flex items-center rounded-xl text-xs font-medium text-slate-400 hover:bg-white/[0.06] hover:text-[#F8FAFC] transition-colors cursor-pointer ${
                isCollapsed ? 'justify-center py-2.5' : 'gap-3 px-3.5 py-2'
              }`}
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4 shrink-0" />
              ) : (
                <>
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>Collapse Sidebar</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            disabled={signingOut}
            title={isCollapsed ? 'Sign Out' : undefined}
            onClick={onSignOut}
            className={`w-full flex items-center rounded-xl text-sm font-medium text-slate-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors cursor-pointer disabled:opacity-50 ${
              isCollapsed ? 'justify-center py-2.5' : 'gap-3 px-3.5 py-2.5'
            }`}
          >
            {signingOut ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
            ) : (
              <LogOut className="w-4 h-4 shrink-0" />
            )}
            {!isCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden bg-[#081426] text-[#F8FAFC] flex relative overflow-x-clip">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-40 right-1/4 w-[520px] h-[520px] rounded-full bg-[#12B8A6]/8 blur-[130px]" />
        <div className="absolute bottom-0 right-0 w-[440px] h-[440px] rounded-full bg-[#42D9E8]/7 blur-[120px]" />
      </div>

      <aside
        className={`hidden lg:block shrink-0 z-30 lg:sticky lg:top-0 h-[100dvh] transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex h-[100dvh]">
          <div
            className="fixed inset-0 bg-[#040B16]/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[85vw] h-[100dvh] z-10">{renderSidebar(true)}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col min-h-[100dvh] lg:min-h-0 lg:h-[100dvh] relative z-10">
        <header className="sticky top-0 z-30 w-full h-16 bg-[#081426]/88 backdrop-blur-xl border-b border-white/[0.08] px-4 sm:px-8 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <BrandIcon variant="light" className="w-6 h-6 lg:hidden shrink-0" />
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">{ROLE_LABELS[profile.role]}</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-semibold text-[#F8FAFC] truncate">{currentTabLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-400 truncate max-w-[160px]">
              {profile.district} District
            </span>

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Open notifications"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-lg text-slate-300 hover:text-white bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#42D9E8] text-[#081426] text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-[#0B1B30] border border-white/12 shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F8FAFC]">
                      Notifications ({unreadCount} unread)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectTab('alerts');
                      }}
                      className="text-[11px] font-medium text-[#42D9E8] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400 text-center">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <div
                          key={n.id}
                          className={`p-3.5 text-xs ${
                            n.read ? 'bg-transparent' : 'bg-[#12B8A6]/8'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#F8FAFC] break-words">{n.title}</p>
                            {!n.read && onMarkNotificationRead && (
                              <button
                                type="button"
                                onClick={() => void onMarkNotificationRead(n.id)}
                                title="Mark read"
                                className="text-[#42D9E8] hover:text-white shrink-0 cursor-pointer"
                              >
                                <CheckCheck className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="text-slate-300 mt-1 line-clamp-2 break-words">{n.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={signingOut}
              onClick={onSignOut}
              className="px-3 sm:px-3.5 py-1.5 text-xs font-medium text-[#F8FAFC] bg-white/[0.06] border border-white/12 rounded-lg hover:bg-white/[0.12] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {signingOut ? 'Signing out...' : 'Sign Out'}
            </button>
          </div>
        </header>

        <div ref={mainScrollRef} className="flex-1 min-h-0 lg:overflow-y-auto khidmat-scroll">
          <main className="p-4 sm:p-8 max-w-7xl w-full mx-auto pb-14">{children}</main>
        </div>
      </div>
    </div>
  );
}
