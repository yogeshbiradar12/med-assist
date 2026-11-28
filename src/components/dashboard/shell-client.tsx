'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Heart, ChevronLeft, ChevronRight, Menu, X, LogOut, Bell } from 'lucide-react'
import { logoutAction } from '@/lib/auth/actions'
import { ROLE_META, ROLE_NAV, type NavItem } from '@/lib/rbac/config'
import type { UserRole } from '@/types/database'

// ─── Sidebar Nav Item ────────────────────────────────────────────────────────

function SidebarNavItem({
  item,
  collapsed,
}: {
  item: NavItem
  collapsed: boolean
}) {
  const pathname = usePathname()
  const Icon = item.icon
  const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))

  if (item.disabled || item.comingSoon) {
    return (
      <li>
        <span
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/40 cursor-not-allowed ${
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
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
          collapsed ? 'justify-center' : ''
        } ${
          isActive
            ? 'bg-white/15 text-white'
            : 'text-white/70 hover:bg-white/10 hover:text-white'
        }`}
        title={collapsed ? item.label : undefined}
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
  userEmail,
  userName,
  collapsed,
  onCollapse,
}: {
  role: UserRole
  navItems: NavItem[]
  userEmail?: string
  userName: string
  collapsed: boolean
  onCollapse: (v: boolean) => void
}) {
  const meta = ROLE_META[role]

  return (
    <aside
      className={`hidden md:flex flex-col bg-[#0F172A] transition-all duration-200 ${
        collapsed ? 'w-16' : 'w-64'
      } min-h-screen flex-shrink-0`}
    >
      {/* Logo */}
      <div className={`flex items-center border-b border-white/10 h-16 ${collapsed ? 'justify-center px-2' : 'px-5 gap-2'}`}>
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-[#0F766E] shrink-0">
          <Heart className="h-4 w-4 text-white" strokeWidth={2.5} />
        </div>
        {!collapsed && (
          <span className="text-base font-bold text-white">
            MED<span className="text-[#0F766E]">ASSIST</span>
          </span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-2">
        <ul className="space-y-0.5">
          {navItems.map((item) => (
            <SidebarNavItem key={item.href} item={item} collapsed={collapsed} />
          ))}
        </ul>
      </nav>

      {/* Role badge */}
      {!collapsed && (
        <div className="px-3 py-2">
          <div className="rounded-lg bg-white/5 border border-white/10 px-3 py-2.5">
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
          className="w-full flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm text-white/50 hover:text-white hover:bg-white/10 transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /><span className="text-xs">Collapse</span></>}
        </button>
      </div>
    </aside>
  )
}

// ─── Mobile Drawer ────────────────────────────────────────────────────────────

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
  const pathname = usePathname()

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={onClose}
          aria-hidden
        />
      )}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#0F172A] flex flex-col md:hidden transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Heart className="h-5 w-5 text-[#0F766E]" strokeWidth={2.5} />
            <span className="font-bold text-white">MED<span className="text-[#0F766E]">ASSIST</span></span>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-2">
          <ul className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
              if (item.comingSoon || item.disabled) {
                return (
                  <li key={item.href}>
                    <span className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/40 cursor-not-allowed">
                      <Icon className="h-4 w-4" />
                      <span className="flex-1">{item.label}</span>
                      <span className="text-[9px] font-semibold bg-white/10 text-white/50 px-1.5 py-0.5 rounded">Soon</span>
                    </span>
                  </li>
                )
              }
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      isActive ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="px-3 pb-4">
          <div className="rounded-lg bg-white/5 border border-white/10 px-3 py-2.5 mb-2">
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

function Breadcrumb({ role }: { role: UserRole }) {
  const pathname = usePathname()
  const meta = ROLE_META[role]
  const segments = pathname.replace('/dashboard/', '').split('/').filter(Boolean)

  return (
    <nav className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
      <span className="text-[#0F172A] font-medium">{meta.label}</span>
      {segments.slice(1).map((seg, i) => (
        <span key={i} className="flex items-center gap-1.5">
          <ChevronRight className="h-3 w-3" />
          <span className="capitalize">{seg.replace(/-/g, ' ')}</span>
        </span>
      ))}
    </nav>
  )
}

// ─── DashboardShell (main export) ─────────────────────────────────────────────

export function DashboardShell({
  role,
  userName,
  userEmail,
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
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* Desktop sidebar */}
      <Sidebar
        role={role}
        navItems={navItems}
        userEmail={userEmail}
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
        <header className="sticky top-0 z-30 bg-white border-b border-border h-16 flex items-center justify-between px-4 md:px-6">
          <div className="flex items-center gap-3">
            {/* Mobile menu button */}
            <button
              className="md:hidden text-muted-foreground hover:text-[#0F172A] transition-colors"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Breadcrumb role={role} />
          </div>

          <div className="flex items-center gap-2">
            {/* Notifications placeholder */}
            <button
              className="relative p-2 rounded-lg text-muted-foreground hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
              aria-label="Notifications"
              title="Notifications — coming soon"
            >
              <Bell className="h-5 w-5" />
            </button>

            {/* User menu */}
            <div className="flex items-center gap-2 pl-2 border-l border-border">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold ${meta.bg} ${meta.color}`}>
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold text-[#0F172A] leading-none">{userName}</p>
                <p className={`text-[10px] font-medium mt-0.5 ${meta.color}`}>{meta.label}</p>
              </div>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="ml-1 p-2 rounded-lg text-muted-foreground hover:text-[#DC2626] hover:bg-red-50 transition-colors"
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
        <main className="flex-1 p-4 md:p-6 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  )
}

