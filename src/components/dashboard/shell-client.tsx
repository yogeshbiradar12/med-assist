'use client'

import { Fragment, Suspense, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { Heart, ChevronLeft, ChevronRight, Menu, X, LogOut, Bell } from 'lucide-react'
import { logoutAction } from '@/lib/auth/actions'
import { ROLE_META, ROLE_NAV, type NavItem } from '@/lib/rbac/config'
import type { UserRole } from '@/types/database'

// ─── Active Route Matcher (Pathname + Query-Aware) ───────────────────────────

function isNavItemActive(
  href: string,
  pathname: string,
  searchParams: URLSearchParams,
  dashboardRootPath: string,
  allNavItems: NavItem[]
): boolean {
  const [itemPath, itemQueryString] = href.split('?')

  if (itemQueryString) {
    if (pathname !== itemPath) return false
    const itemParams = new URLSearchParams(itemQueryString)
    const itemTab = itemParams.get('tab')
    const itemAction = itemParams.get('action')
    const currentTab = searchParams.get('tab')
    const currentAction = searchParams.get('action')

    if (itemAction) {
      return currentTab === itemTab && currentAction === itemAction
    }

    // Prevent Receive Stock (?tab=batches&action=receive) from also lighting up Inventory Batches (?tab=batches)
    if (currentAction === 'receive') {
      return false
    }

    if (itemTab === 'catalog') {
      return currentTab === 'catalog' || !currentTab
    }

    return currentTab === itemTab
  }

  // Exact match for role dashboard overview roots so sub-routes don't double-highlight Overview
  if (itemPath === dashboardRootPath) {
    return pathname === itemPath
  }

  const matchesPath =
    pathname === itemPath ||
    (itemPath !== '/dashboard' && pathname.startsWith(`${itemPath}/`))

  if (!matchesPath) return false

  // Highlight only the most specific matching nav item (e.g., /invoices/new over /invoices)
  const hasMoreSpecificMatch = allNavItems.some((other) => {
    if (other.href === href || other.comingSoon || other.disabled) return false
    const [otherPath, otherQuery] = other.href.split('?')
    if (otherQuery) return false
    if (otherPath.length <= itemPath.length) return false
    return pathname === otherPath || pathname.startsWith(`${otherPath}/`)
  })

  return !hasMoreSpecificMatch
}

// ─── Sidebar Nav Item ────────────────────────────────────────────────────────

function SidebarNavItem({
  item,
  allNavItems,
  collapsed,
  dashboardRootPath,
}: {
  item: NavItem
  allNavItems: NavItem[]
  collapsed: boolean
  dashboardRootPath: string
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const Icon = item.icon
  const isActive = isNavItemActive(
    item.href,
    pathname,
    searchParams,
    dashboardRootPath,
    allNavItems
  )

  if (item.disabled || item.comingSoon) {
    return (
      <li>
        <span
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/50 cursor-not-allowed ${
            collapsed ? 'justify-center' : ''
          }`}
          title={collapsed ? item.label : undefined}
        >
          <Icon className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <span className="flex-1 flex items-center justify-between">
              {item.label}
              {item.comingSoon && (
                <span className="text-[9px] font-semibold bg-white/10 text-white/50 px-1.5 py-0.5 rounded">
                  Soon
                </span>
              )}
            </span>
          )}
        </span>
      </li>
    )
  }

  return (
    <li>
      <Link
        href={item.href}
        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium smooth-interaction focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 ${
          collapsed ? 'justify-center' : ''
        } ${
          isActive
            ? 'bg-teal-700 text-white shadow-sm ring-1 ring-inset ring-white/10'
            : 'text-white/70 hover:bg-white/10 hover:text-white'
        }`}
        title={collapsed ? item.label : undefined}
        aria-label={collapsed ? item.label : undefined}
        aria-current={isActive ? 'page' : undefined}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {!collapsed && <span>{item.label}</span>}
        {!collapsed && item.badge && (
          <span className="ml-auto bg-[#DC2626] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
            {item.badge}
          </span>
        )}
      </Link>
    </li>
  )
}

// ─── Sidebar ─────────────────────────────────────────────────────────────────

function Sidebar({
  role,
  navItems,
  userName,
  collapsed,
  onCollapse,
}: {
  role: UserRole
  navItems: NavItem[]
  userName: string
  collapsed: boolean
  onCollapse: (v: boolean) => void
}) {
  const meta = ROLE_META[role]

  return (
    <aside
      className={`hidden md:flex print:hidden sticky top-0 h-screen flex-col bg-[#0F172A] transition-[width] duration-200 motion-reduce:transition-none ${
        collapsed ? 'w-16' : 'w-64'
      } flex-shrink-0`}
    >
      {/* Logo */}
      <div className={`flex items-center border-b border-white/10 h-16 ${collapsed ? 'justify-center px-2' : 'px-5 gap-2'}`}>
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-teal-800 shadow-sm shrink-0">
          <Heart className="h-4 w-4 text-white" strokeWidth={2.5} />
        </div>
        {!collapsed && (
          <span className="text-base font-bold text-white">
            MED<span className="text-teal-300">ASSIST</span>
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-3 px-2">
        <Suspense fallback={null}>
          <ul className="space-y-1">
            {navItems.map((item, idx) => {
              const prevSection = idx > 0 ? navItems[idx - 1]?.section : undefined
              const showSectionHeader =
                !collapsed && Boolean(item.section) && item.section !== prevSection
              return (
                <Fragment key={item.href}>
                  {showSectionHeader && (
                    <li
                      role="presentation"
                      className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40"
                    >
                      {item.section}
                    </li>
                  )}
                  <SidebarNavItem
                    item={item}
                    allNavItems={navItems}
                    collapsed={collapsed}
                    dashboardRootPath={meta.dashboardPath}
                  />
                </Fragment>
              )
            })}
          </ul>
        </Suspense>
      </nav>

      {/* Role badge */}
      {!collapsed && (
        <div className="px-3 py-2">
          <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-3 shadow-sm">
            <div className="flex items-center gap-2">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${meta.bg} ${meta.color}`}>
                {meta.emoji}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{userName}</p>
                <p className="text-[10px] text-white/50 truncate">{meta.label}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapse toggle */}
      <div className="border-t border-white/10 p-2">
        <button
          onClick={() => onCollapse(!collapsed)}
          className="w-full flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm text-white/60 hover:text-white hover:bg-white/10 smooth-interaction focus-visible:outline-2 focus-visible:outline-teal-300"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /><span className="text-xs">Collapse</span></>}
        </button>
      </div>
    </aside>
  )
}

// ─── Mobile Drawer ────────────────────────────────────────────────────────────

function MobileDrawerNavList({
  navItems,
  dashboardRootPath,
  onClose,
}: {
  navItems: NavItem[]
  dashboardRootPath: string
  onClose: () => void
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <ul className="space-y-1">
      {navItems.map((item, idx) => {
        const Icon = item.icon
        const prevSection = idx > 0 ? navItems[idx - 1]?.section : undefined
        const showSectionHeader =
          Boolean(item.section) && item.section !== prevSection
        const isActive = isNavItemActive(
          item.href,
          pathname,
          searchParams,
          dashboardRootPath,
          navItems
        )
        if (item.comingSoon || item.disabled) {
          return (
            <Fragment key={item.href}>
              {showSectionHeader && (
                <li
                  role="presentation"
                  className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40"
                >
                  {item.section}
                </li>
              )}
              <li>
                <span className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/50 cursor-not-allowed">
                  <Icon className="h-4 w-4" />
                  <span className="flex-1">{item.label}</span>
                  <span className="text-[9px] font-semibold bg-white/10 text-white/50 px-1.5 py-0.5 rounded">Soon</span>
                </span>
              </li>
            </Fragment>
          )
        }
        return (
          <Fragment key={item.href}>
            {showSectionHeader && (
              <li
                role="presentation"
                className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40"
              >
                {item.section}
              </li>
            )}
            <li>
              <Link
                href={item.href}
                onClick={onClose}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium smooth-interaction focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 ${
                  isActive ? 'bg-teal-700 text-white shadow-sm ring-1 ring-inset ring-white/10' : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            </li>
          </Fragment>
        )
      })}
    </ul>
  )
}

function MobileDrawer({
  role,
  navItems,
  userName,
  open,
  onClose,
}: {
  role: UserRole
  navItems: NavItem[]
  userName: string
  open: boolean
  onClose: () => void
}) {
  const meta = ROLE_META[role]

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={onClose}
          aria-hidden
        />
      )}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-xl bg-[#0F172A] flex flex-col md:hidden transition-transform duration-200 motion-reduce:transition-none ${
          open ? 'translate-x-0' : '-translate-x-full invisible'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Heart className="h-5 w-5 text-[#0F766E]" strokeWidth={2.5} />
            <span className="font-bold text-white">MED<span className="text-teal-300">ASSIST</span></span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close menu" className="rounded-xl p-2 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-teal-300">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-2">
          <Suspense fallback={null}>
            <MobileDrawerNavList
              navItems={navItems}
              dashboardRootPath={meta.dashboardPath}
              onClose={onClose}
            />
          </Suspense>
        </nav>

        <div className="px-3 pb-4">
          <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-3 shadow-sm mb-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">{meta.emoji}</span>
              <div>
                <p className="text-xs font-semibold text-white">{userName}</p>
                <p className="text-[10px] text-white/50">{meta.label}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

// ─── Breadcrumb ───────────────────────────────────────────────────────────────

const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function formatBreadcrumbSegment(seg: string, prevSeg?: string): string {
  if (UUID_SEGMENT_RE.test(seg)) {
    const shortId = seg.slice(0, 8).toUpperCase()
    if (prevSeg === 'dispensing' || prevSeg === 'prescriptions') {
      return `RX-${shortId}`
    }
    if (prevSeg === 'emergency') {
      return `EMF-${shortId}`
    }
    if (prevSeg === 'invoices') {
      return `INV-${shortId}`
    }
    return `#${shortId}`
  }
  return seg.replace(/-/g, ' ')
}

function Breadcrumb({ role }: { role: UserRole }) {
  const pathname = usePathname()
  const meta = ROLE_META[role]
  const segments = pathname.replace('/dashboard/', '').split('/').filter(Boolean)

  return (
    <nav className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
      <span className="text-foreground font-medium">{meta.label}</span>
      {segments.slice(1).map((seg, i) => {
        const isUuid = UUID_SEGMENT_RE.test(seg)
        const formatted = formatBreadcrumbSegment(seg, segments[i])
        return (
          <span key={i} className="flex items-center gap-1.5">
            <ChevronRight className="h-3 w-3" />
            <span className={isUuid ? 'font-mono font-semibold text-foreground' : 'capitalize'}>
              {formatted}
            </span>
          </span>
        )
      })}
    </nav>
  )
}

// ─── DashboardShell (main export) ─────────────────────────────────────────────

export function DashboardShell({
  role,
  userName,
  children,
}: {
  role: UserRole
  userName: string
  userEmail?: string
  children: React.ReactNode
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const meta = ROLE_META[role]
  const navItems = ROLE_NAV[role]

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <Sidebar
        role={role}
        navItems={navItems}
        userName={userName}
        collapsed={collapsed}
        onCollapse={setCollapsed}
      />

      {/* Mobile drawer */}
      <MobileDrawer
        role={role}
        navItems={navItems}
        userName={userName}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="sticky top-0 z-30 print:hidden bg-card/95 backdrop-blur-sm shadow-sm border-b border-border h-16 flex items-center justify-between px-4 md:px-6">
          <div className="flex items-center gap-3">
            {/* Mobile menu button */}
            <button
              className="md:hidden rounded-xl p-2 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              aria-expanded={drawerOpen}
            >
              <Menu className="h-5 w-5" />
            </button>
            <Breadcrumb role={role} />
          </div>

          <div className="flex items-center gap-2">
            {/* Notifications placeholder */}
            <button
              className="relative p-2.5 rounded-xl text-muted-foreground opacity-60 cursor-not-allowed"
              disabled
              aria-label="Notifications (coming soon)"
              title="Notifications — coming soon"
            >
              <Bell className="h-5 w-5" />
            </button>

            {/* User menu */}
            <div className="flex items-center gap-2 pl-2 border-l border-border">
              <div className={`w-9 h-9 rounded-xl ring-1 ring-border shadow-sm flex items-center justify-center text-sm font-semibold ${meta.bg} ${meta.color}`}>
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold text-foreground leading-none">{userName}</p>
                <p className={`text-[10px] font-medium mt-0.5 ${meta.color}`}>{meta.label}</p>
              </div>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="ml-1 p-2.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring text-muted-foreground hover:text-[#DC2626] hover:bg-red-500/10 smooth-interaction"
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 p-4 md:p-6 print:p-0 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  )
}

