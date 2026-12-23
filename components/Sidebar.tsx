'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { memo, useEffect, useMemo, useState } from 'react';
import {
    Building2, FileText, Home, CheckCircle, FileSpreadsheet,
    Package, Layers, X, User, LogOut, Users, ClipboardList, TrendingUp, Landmark, BarChart3,
    Shield, MapPin, ChevronRight, BookOpen, ListTodo, Clock, GraduationCap, Route, Activity
} from 'lucide-react';
import { ROLE_LABELS } from '@/lib/roles';
import { MODULES, canAccessModule } from '@/lib/access';

interface SidebarProps {
    isOpen?: boolean;
    onClose?: () => void;
}

interface SessionUser {
    role?: string;
    roles?: string[];
    roleLabel?: string;
    modules?: string[];
    name?: string;
    username?: string;
}

interface NavItem {
    name: string;
    href: string;
    icon: typeof Home;
    moduleKey?: string;
}

interface MenuGroup {
    id: string;
    label: string;
    icon: typeof Home;
    items: NavItem[];
    isActive: boolean;
}

const MODULE_ICONS: Record<string, typeof Home> = {
    dashboard: Home,
    tasks: ListTodo,
    f1: FileSpreadsheet,
    'approved-works': CheckCircle,
    'technical-sanctions': Layers,
    packages: Package,
    committee: Landmark,
    tenders: FileText,
    agreements: ClipboardList,
    bills: FileText,
    'excess-proposals': TrendingUp,
    'time-limit-proposals': Clock,
    contractors: User,
    'road-registry': Route,
    'progress-roads': Route,
    'progress-buildings': Building2,
    knowledge: GraduationCap,
    reports: BarChart3,
};

const ADMIN_LINKS: NavItem[] = [
    { name: 'User Management', href: '/admin/users', icon: Users },
    { name: 'Roles', href: '/admin/roles', icon: Shield },
    { name: 'Jurisdictions', href: '/admin/jurisdictions', icon: MapPin },
];

const isDesktopViewport = () => typeof window !== 'undefined' && window.innerWidth >= 768;

export default memo(function Sidebar({ isOpen, onClose }: SidebarProps) {
    const pathname = usePathname();
    const { data: session } = useSession();
    const sessionUser = session?.user as SessionUser | undefined;

    // Server-side identity is the source of truth for access. The client JWT
    // freezes roles/modules at sign-in and next-auth never refreshes them, so
    // reconcile with /api/me (DB-backed, keyed by the stable token sub) on
    // every mount. This lets access changes — including newly granted modules
    // — appear without forcing a re-login.
    const [serverIdentity, setServerIdentity] = useState<SessionUser | null>(null);
    useEffect(() => {
        if (!sessionUser) return;
        let cancelled = false;
        fetch('/api/me')
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (!cancelled && data && (data.role || (Array.isArray(data.roles) && data.roles.length > 0))) {
                    setServerIdentity(data);
                }
            })
            .catch(() => null);
        return () => { cancelled = true; };
    }, [sessionUser]);

    const user = useMemo(
        () => (serverIdentity ? { ...sessionUser, ...serverIdentity } : sessionUser),
        [sessionUser, serverIdentity],
    );

    // Main navigation is driven by the modules granted to the user's role.
    const filteredNavigation = useMemo(
        () =>
            MODULES.filter((m) => m.key !== 'admin' && m.key !== 'f1').map((m) => ({
                name: m.label,
                href: m.href,
                icon: MODULE_ICONS[m.key] ?? FileText,
                moduleKey: m.key,
            })).filter((item) => canAccessModule(user, item.moduleKey)),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [user?.role, JSON.stringify(user?.modules)],
    );

    const showAdmin = useMemo(() => canAccessModule(user, 'admin'), [user]);

    // Stale session (minted before roles/modules existed in the token) —
    // every module check fails and the nav renders empty. Surface an
    // actionable message instead of a blank sidebar.
    const hasSessionIdentity = !!user && (
        !!user.role ||
        (Array.isArray(user.roles) && user.roles.length > 0) ||
        (Array.isArray(user.modules) && user.modules.length > 0)
    );

    const isPathActive = (href: string) =>
        pathname === href || (href !== '/' && pathname.startsWith(href));

    // PB group: F1 + Road Registry + Approved Work + TS
    const PB_KEYS = ['f1', 'road-registry', 'approved-works', 'technical-sanctions'];
    // Tender group: Package + Committee + Tender + Agreement + Contractor List
    const TENDER_KEYS = ['packages', 'committee', 'tenders', 'agreements', 'contractors'];
    // Bill group: Bill + Excess Proposal + Time Limit Proposal
    const BILL_KEYS = ['bills', 'excess-proposals', 'time-limit-proposals'];
    // Progress group: Roads + Buildings
    const PROGRESS_KEYS = ['progress-roads', 'progress-buildings'];
    const pbNavigation = PB_KEYS.flatMap((key) => filteredNavigation.filter((item) => item.moduleKey === key));
    const tenderNavigation = filteredNavigation.filter((item) => TENDER_KEYS.includes(item.moduleKey));
    const billNavigation = filteredNavigation.filter((item) => BILL_KEYS.includes(item.moduleKey));
    const progressNavigation = PROGRESS_KEYS.flatMap((key) => filteredNavigation.filter((item) => item.moduleKey === key));
    const restNavigation = filteredNavigation.filter((item) => !PB_KEYS.includes(item.moduleKey) && !TENDER_KEYS.includes(item.moduleKey) && !BILL_KEYS.includes(item.moduleKey) && !PROGRESS_KEYS.includes(item.moduleKey));
    const groupItemsActive = (items: NavItem[]) => items.some((item) => isPathActive(item.href));

    const menuGroups: MenuGroup[] = [];
    if (pbNavigation.length > 0) {
        menuGroups.push({ id: 'pb', label: 'PB', icon: BookOpen, items: pbNavigation, isActive: groupItemsActive(pbNavigation) });
    }
    if (tenderNavigation.length > 0) {
        menuGroups.push({ id: 'tender', label: 'Tender', icon: FileText, items: tenderNavigation, isActive: groupItemsActive(tenderNavigation) });
    }
    if (billNavigation.length > 0) {
        menuGroups.push({ id: 'bill', label: 'Bill', icon: FileSpreadsheet, items: billNavigation, isActive: groupItemsActive(billNavigation) });
    }
    if (progressNavigation.length > 0) {
        menuGroups.push({ id: 'progress', label: 'Progress', icon: Activity, items: progressNavigation, isActive: groupItemsActive(progressNavigation) });
    }
    if (showAdmin) {
        menuGroups.push({ id: 'admin', label: 'Admin', icon: Shield, items: ADMIN_LINKS, isActive: groupItemsActive(ADMIN_LINKS) });
    }

    const [activeMenu, setActiveMenu] = useState<{ id: string; top: number } | null>(null);
    const activeGroup = menuGroups.find((g) => g.id === activeMenu?.id) || null;

    useEffect(() => { setActiveMenu(null); }, [pathname]);
    useEffect(() => { if (isOpen === false) setActiveMenu(null); }, [isOpen]);
    useEffect(() => {
        if (!activeMenu) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setActiveMenu(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activeMenu]);

    // ICDS users are restricted to /progress/buildings only — hide all other nav links.
    const isIcdsOnly = useMemo(() => {
        const roles = [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])].filter(Boolean);
        return roles.includes('ICDS') && !roles.includes('ADMIN');
    }, [user?.role, user?.roles]);

    // Human-readable role label for sidebar footer
    const roleLabel = user?.roleLabel || (user?.role ? (ROLE_LABELS[user.role] || user.role) : 'No Role');

    const closeMenu = () => {
        setActiveMenu(null);
        onClose?.();
    };

    const openMenu = (id: string, el: HTMLElement) => {
        const top = Math.max(8, Math.min(el.getBoundingClientRect().top - 6, window.innerHeight - 260));
        setActiveMenu({ id, top });
    };

    const renderNavItem = (item: NavItem) => {
        const isActive = isPathActive(item.href);
        return (
            <Link
                key={item.name}
                href={item.href}
                onClick={closeMenu}
                className={`group flex items-center px-3 py-2 text-sm font-medium rounded-xl transition-all ${isActive
                    ? 'bg-emerald-600 text-white shadow-sm font-semibold'
                    : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
            >
                <item.icon
                    className={`mr-3 flex-shrink-0 h-5 w-5 transition-colors ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-emerald-600'
                        }`}
                />
                {item.name}
            </Link>
        );
    };

    const renderGroupButton = (group: MenuGroup) => {
        const isOpenMenu = activeMenu?.id === group.id;
        return (
            <button
                key={group.id}
                type="button"
                onClick={(e) => {
                    if (isOpenMenu) setActiveMenu(null);
                    else openMenu(group.id, e.currentTarget);
                }}
                onMouseEnter={(e) => { if (isDesktopViewport()) openMenu(group.id, e.currentTarget); }}
                aria-expanded={isOpenMenu}
                aria-haspopup="true"
                className={`group flex w-full items-center px-3 py-2 text-sm font-medium rounded-xl transition-all ${isOpenMenu
                    ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 font-semibold'
                    : group.isActive
                        ? 'bg-emerald-600 text-white shadow-sm font-semibold'
                        : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
            >
                <group.icon
                    className={`mr-3 flex-shrink-0 h-5 w-5 transition-colors ${isOpenMenu
                        ? 'text-emerald-600'
                        : group.isActive ? 'text-white' : 'text-slate-400 group-hover:text-emerald-600'
                        }`}
                />
                <span className="flex-1 text-left">{group.label}</span>
                <ChevronRight className={`h-4 w-4 transition-transform ${isOpenMenu ? 'rotate-90' : ''}`} />
            </button>
        );
    };

    return (
        <>
            {/* Backdrop for mobile */}
            {isOpen && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden transition-opacity duration-300 screen-only"
                    onClick={closeMenu}
                />
            )}

            {/* Click-away layer for the desktop submenu */}
            {activeMenu && (
                <div
                    className="fixed inset-0 z-40 hidden md:block"
                    onClick={() => setActiveMenu(null)}
                />
            )}

            {/* Sidebar drawer */}
            <aside className={`fixed inset-y-0 left-0 bg-white border-r border-gray-200 w-64 z-50 transform transition-transform duration-300 ease-in-out md:translate-x-0 ${isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'} md:flex md:flex-col screen-only`}>
                {/* Logo Section */}
                <div className="flex items-center justify-center h-10 border-b border-gray-200 px-4 relative whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                        <div className="bg-emerald-600 p-1 rounded-lg shadow-sm">
                            <Building2 className="h-5 w-5 text-white" />
                        </div>
                        <span className="font-bold text-sm text-gray-900 leading-tight">Panchayat R&B</span>
                        <span className="text-[11px] text-emerald-600 font-semibold">Bhavnagar</span>
                    </div>

                    {/* Close button for mobile */}
                    <button
                        onClick={closeMenu}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-500 md:hidden"
                        aria-label="Close sidebar"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Navigation Links */}
                <div className="flex-1 flex flex-col overflow-y-auto pt-5 pb-4">
                    <nav className="mt-5 flex-1 px-4 space-y-1" aria-label="Main navigation">
                        {isIcdsOnly ? null : user && !hasSessionIdentity ? (
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm">
                                <p className="font-bold text-amber-800">Session outdated</p>
                                <p className="text-amber-700 mt-1">Your login predates the latest access update, so no menu can be shown.</p>
                                <button
                                    onClick={() => signOut({ callbackUrl: '/login' })}
                                    className="mt-3 w-full px-3 py-2 bg-amber-600 text-white text-sm font-bold rounded-lg hover:bg-amber-700 transition-colors"
                                >
                                    Sign out & sign in again
                                </button>
                            </div>
                        ) : (
                            <>
                                {restNavigation.filter((item) => item.href === '/').map(renderNavItem)}
                                {menuGroups.filter((g) => g.id !== 'admin').map(renderGroupButton)}
                                {restNavigation.filter((item) => item.href !== '/' && item.moduleKey !== 'tasks').map(renderNavItem)}
                            </>
                        )}
                    </nav>
                    {/* Admin group */}
                    {showAdmin && !isIcdsOnly && (
                        <div className="mt-6 px-4 space-y-1">
                            {menuGroups.filter((g) => g.id === 'admin').map(renderGroupButton)}
                        </div>
                    )}
                </div>

                {/* User Profile / Footer */}
                <div className="flex-shrink-0 flex flex-col border-t border-gray-200 p-4 space-y-2">
                    {!isIcdsOnly && (
                    <Link
                        href="/profile"
                        onClick={onClose}
                        className={`flex items-center gap-3 p-2 rounded-xl transition-colors ${
                            pathname === '/profile' ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700 hover:bg-emerald-50'
                        }`}
                    >
                        <div className="h-8 w-8 bg-emerald-100 rounded-lg flex items-center justify-center">
                            <User className="h-5 w-5 text-emerald-600" />
                        </div>
                        <div className="flex-1 overflow-hidden">
                            <p className="text-sm font-bold truncate text-slate-800">{user?.name || 'Guest User'}</p>
                            <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider truncate">{roleLabel}</p>
                        </div>
                    </Link>
                    )}
                    <button
                        onClick={() => signOut({ callbackUrl: '/login' })}
                        className="flex items-center gap-3 p-2 w-full text-red-600 hover:bg-red-50 rounded-lg transition-colors text-sm font-semibold"
                    >
                        <LogOut className="h-5 w-5" />
                        Sign Out
                    </button>
                </div>
            </aside>

            {/* Simple hover submenu list */}
            {activeGroup && (
                <div
                    style={{ top: activeMenu?.top ?? 0 }}
                    onMouseLeave={() => { if (isDesktopViewport()) setActiveMenu(null); }}
                    className="fixed left-0 w-64 bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1.5 overflow-y-auto max-h-[calc(100vh-2rem)] md:left-64 md:w-56 screen-only"
                >
                    <div className="flex items-center justify-between px-3 py-1 md:hidden">
                        <span className="text-xs font-bold text-slate-700">{activeGroup.label}</span>
                        <button
                            type="button"
                            onClick={() => setActiveMenu(null)}
                            className="p-1 text-slate-400"
                            aria-label="Close submenu"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    {activeGroup.items.map((item) => {
                        const isActive = isPathActive(item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={closeMenu}
                                className={`flex items-center mx-1.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${isActive
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                                    }`}
                            >
                                <item.icon className={`mr-2.5 flex-shrink-0 h-4 w-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                                {item.name}
                            </Link>
                        );
                    })}
                </div>
            )}
        </>
    );
});
