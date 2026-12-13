'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { USER_ACCOUNTS, type PublicUser } from '@/lib/accounts'
import { emptyWorkspace, type Role, type Workspace } from '@/lib/bizops'
import { loginAction, logoutAction, readWorkspace, runCommand } from './actions'
import { Badge, button, Icon, input, Modal } from './ui'
import { getRoleTabs, Operations } from './workspaces'

const roles = [
  {
    id: 'requester',
    name: 'DC Requester',
    icon: 'building',
    subtitle: 'SITE PO & LOCAL BUDGET',
    description: 'View your data center’s budget ledger, raise PO requests, and track approvals.',
    features: 'DC Budget Ledger · Raise PO Request',
    scope: 'Single data center',
    palette: 'bg-[#eaf4ff] text-[#0062a6]',
  },
  {
    id: 'country',
    name: 'Country Budget Lead',
    icon: 'chart',
    subtitle: 'MULTI-DC CONSOLIDATION',
    description: 'Consolidate country budgets across sites and reconcile CFO allocations.',
    features: 'FY27 Consolidation · CFO Reconciliation',
    scope: 'Country-level',
    palette: 'bg-[#eef0ff] text-[#4338a1]',
  },
  {
    id: 'buy',
    name: 'Buy Desk Team',
    icon: 'cart',
    subtitle: 'PROCUREMENT & EXCEPTIONS',
    description: 'Review purchasing exceptions and commit POs through simulated RPA.',
    features: 'Exception Review · PO & RPA',
    scope: 'APAC-wide',
    palette: 'bg-[#e6f5f1] text-[#096650]',
  },
  {
    id: 'finance',
    name: 'Finance Team',
    icon: 'shield',
    subtitle: 'APPROVALS & GOVERNANCE',
    description: 'Approve PO requests, lock the CFO baseline, and export MANTIS budgets.',
    features: 'PO Approvals · Budget & MANTIS',
    scope: 'APAC-wide',
    palette: 'bg-[#fff2e5] text-[#9a4c0a]',
  },
] as const

function defaultTab(role?: Role) {
  return role === 'buy' ? 'pos' : 'budget'
}
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export default function Portal({
  initialUser,
  initialWorkspace,
}: {
  initialUser: PublicUser | null
  initialWorkspace: Workspace
}) {
  const [user, setUser] = useState<PublicUser | null>(initialUser)
  const [workspace, setWorkspace] = useState<Workspace>(initialWorkspace)
  const [view, setView] = useState(() => defaultTab(initialUser?.role))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [showHint, setShowHint] = useState(false)
  const [previewRole, setPreviewRole] = useState<Role>('requester')
  const [selectedAccountId, setSelectedAccountId] = useState<string>(USER_ACCOUNTS[0].id)
  const [loginError, setLoginError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [bell, setBell] = useState(false)
  const [seen, setSeen] = useState(0)

  const active = roles.find((r) => r.id === user?.role)
  const previewRoleMeta = roles.find((r) => r.id === previewRole) ?? roles[0]
  const previewAccount =
    USER_ACCOUNTS.find((a) => a.id === selectedAccountId && a.role === previewRole) ??
    USER_ACCOUNTS.find((a) => a.role === previewRole) ??
    USER_ACCOUNTS[0]

  useEffect(() => {
    if (!user) return
    let mounted = true
    async function refresh() {
      try {
        const result = await readWorkspace()
        if (!mounted) return
        if ('state' in result) {
          setUser(result.user)
          setWorkspace((current) => (current.revision <= result.state.revision ? result.state : current))
        } else if (result.unauthenticated) {
          setUser(null)
          setWorkspace(emptyWorkspace)
          setLoginError(result.error)
        } else {
          setFailure(result.error)
        }
      } catch {
        if (mounted) setFailure('Could not connect to the shared simulation.')
      }
    }
    const timer = window.setInterval(refresh, 5000)
    return () => {
      mounted = false
      window.clearInterval(timer)
    }
  }, [user?.id])

  function chooseAccount(accountId: string) {
    const account = USER_ACCOUNTS.find((a) => a.id === accountId)
    if (!account) return
    setPreviewRole(account.role)
    setSelectedAccountId(account.id)
    setEmail(account.email)
    setPassword(account.password)
    setLoginError('')
  }

  function chooseRoleOption(roleId: Role) {
    const firstForRole = USER_ACCOUNTS.find((a) => a.role === roleId)
    if (firstForRole) {
      chooseAccount(firstForRole.id)
    } else {
      setPreviewRole(roleId)
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    if (authBusy) return
    setAuthBusy(true)
    setLoginError('')
    setFailure('')
    setMessage('')
    try {
      const result = await loginAction(email, password, rememberMe)
      if ('error' in result) {
        setLoginError(result.error)
        return
      }
      setUser(result.user)
      setWorkspace(result.state)
      setView(defaultTab(result.user.role))
      setSeen(0)
      setPassword('')
      setShowHint(false)
      window.scrollTo(0, 0)
    } catch {
      setLoginError('Unable to sign in right now. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleLogout() {
    if (authBusy || busy) return
    setAuthBusy(true)
    try {
      await logoutAction()
    } finally {
      setUser(null)
      setWorkspace(emptyWorkspace)
      setView('budget')
      setMessage('')
      setFailure('')
      setLoginError('')
      setBell(false)
      setSeen(0)
      setAuthBusy(false)
      window.scrollTo(0, 0)
    }
  }

  async function command(name: string, values: Record<string, unknown>, success: string) {
    if (!user || busy) return false
    setBusy(true)
    setFailure('')
    setMessage('')
    try {
      const result = await runCommand(name, values)
      if ('error' in result) {
        if (result.unauthenticated) {
          setUser(null)
          setWorkspace(emptyWorkspace)
          setLoginError(result.error)
        } else {
          setFailure(result.error)
        }
        return false
      }
      setWorkspace((current) => (current.revision <= result.state.revision ? result.state : current))
      setMessage(success)
      return true
    } catch {
      setFailure('Could not save the update. Try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  const unread = workspace.notices.filter((n) => n.id > seen).length
  const sidebarTabs = user ? getRoleTabs(user.role, workspace) : []
  const currentTab = sidebarTabs.find((t) => t.id === view)?.id ?? sidebarTabs[0]?.id ?? 'budget'
  const currentTabLabel = sidebarTabs.find((t) => t.id === currentTab)?.label ?? 'Budget'

  if (!user) {
    return (
      <div className="grid min-h-screen grid-cols-1 bg-white text-sm text-ink lg:grid-cols-2">
        <section className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
          <div className="flex items-center gap-2.5 text-slate-700">
            <span aria-hidden="true" className="grid size-[18px] grid-cols-2 gap-[2px]">
              <i className="bg-[#f25022]" />
              <i className="bg-[#7fba00]" />
              <i className="bg-[#00a4ef]" />
              <i className="bg-[#ffb900]" />
            </span>
            <span className="font-semibold tracking-tight text-slate-900">Microsoft BizOps</span>
            <span className="text-slate-300">·</span>
            <span className="text-xs font-medium text-slate-500">APAC Budget &amp; P2P</span>
          </div>

          <div className="mx-auto my-8 w-full max-w-[390px]">
            <div className="mb-7 text-center">
              <div
                aria-hidden="true"
                className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-gradient-to-br from-[#0078d4] via-[#3b5bdb] to-[#4f46e5] text-white shadow-md"
              >
                <span className="grid size-5 grid-cols-2 gap-[3px]">
                  <i className="rounded-[1px] bg-white/95" />
                  <i className="rounded-[1px] bg-white/75" />
                  <i className="rounded-[1px] bg-white/75" />
                  <i className="rounded-[1px] bg-white/95" />
                </span>
              </div>
              <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Welcome Back !</h1>
              <p className="mt-1.5 text-sm text-slate-500">Please enter your details</p>
            </div>

            <form onSubmit={handleLogin} className="grid gap-4">
              {loginError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900">
                  {loginError}
                </div>
              )}

              <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                Email Address
                <input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="Enter your work email"
                  className={`${input} rounded-lg border-slate-200 bg-white focus:border-[#4f46e5]`}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>

              <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                Password
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className={`${input} rounded-lg border-slate-200 bg-white focus:border-[#4f46e5]`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>

              <div className="flex items-center justify-between text-xs">
                <label className="flex cursor-pointer items-center gap-2 text-slate-600 select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="size-4 rounded border-slate-300 accent-[#4f46e5]"
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="font-medium text-slate-500 hover:text-[#4f46e5] hover:underline"
                >
                  Forgot Password?
                </button>
              </div>

              {showHint && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2.5 text-xs leading-5 text-slate-700">
                  Select any of the <strong>4 role options</strong> on the right (or below on mobile) to auto-fill that account&apos;s credentials, then click <strong>Login</strong>.
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="mt-1 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#5046e5] to-[#4338ca] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-[#4338ca] hover:to-[#3730a3] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {authBusy ? 'Signing in…' : 'Login'}
                <Icon name="arrow" size={16} />
              </button>
            </form>

            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 lg:hidden">
              <p className="text-xs font-semibold text-slate-700">Quick-fill a role account (4 options)</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {roles.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => chooseRoleOption(r.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition ${
                      previewRole === r.id
                        ? 'border-[#4f46e5] bg-indigo-50 text-[#4338ca]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Icon name={r.icon} size={15} />
                    <span className="truncate">{r.name}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {USER_ACCOUNTS.filter((a) => a.role === previewRole).map((acct) => (
                  <button
                    key={acct.id}
                    type="button"
                    onClick={() => chooseAccount(acct.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      selectedAccountId === acct.id
                        ? 'border-[#4f46e5] bg-[#4f46e5] text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {acct.scope} · {acct.name}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-6 text-center text-xs leading-5 text-slate-500">
              Single unified sign-in routes each user straight to their assigned APAC workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Microsoft BizOps · FY27 Simulation</span>
            <span>APAC Operations</span>
          </div>
        </section>

        <section
          aria-label="Workspace role options"
          className="relative hidden flex-col justify-center overflow-hidden bg-gradient-to-br from-[#6a63f6] via-[#5145e5] to-[#3730a3] p-10 text-white lg:flex xl:p-14"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-white/10 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-sky-300/15 blur-3xl" />

          <div className="relative mx-auto flex w-full max-w-[560px] flex-col justify-between rounded-[28px] border border-white/25 bg-white/10 p-7 shadow-2xl backdrop-blur-md">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold tracking-wider uppercase">
                  <Icon name="globe" size={13} />
                  APAC Role Workspaces
                </span>
                <span className="text-xs font-medium text-white/80">Click an option to preview &amp; fill</span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                {roles.map((r) => {
                  const isSelected = previewRole === r.id
                  const accountsForRole = USER_ACCOUNTS.filter((a) => a.role === r.id)
                  return (
                    <div
                      key={r.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => chooseRoleOption(r.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          chooseRoleOption(r.id)
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        isSelected
                          ? 'border-white bg-white text-slate-900 shadow-lg'
                          : 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`grid size-9 place-items-center rounded-lg ${
                            isSelected ? r.palette : 'bg-white/15 text-white'
                          }`}
                        >
                          <Icon name={r.icon} size={18} />
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isSelected ? 'bg-slate-100 text-slate-700' : 'bg-white/15 text-white/90'
                          }`}
                        >
                          {accountsForRole.length > 1 ? `${accountsForRole.length} logins` : 'APAC'}
                        </span>
                      </div>
                      <h2 className="mt-3 text-sm font-bold">{r.name}</h2>
                      <p className={`mt-1 text-xs leading-4 ${isSelected ? 'text-slate-600' : 'text-white/80'}`}>
                        {r.features}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1">
                        {accountsForRole.map((acct) => {
                          const activePill = isSelected && selectedAccountId === acct.id
                          return (
                            <button
                              key={acct.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                chooseAccount(acct.id)
                              }}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                                activePill
                                  ? 'bg-[#4f46e5] text-white'
                                  : isSelected
                                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    : 'bg-white/15 text-white/90 hover:bg-white/25'
                              }`}
                            >
                              {acct.scope}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-white/20 bg-slate-950/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-base font-semibold">
                    {previewRoleMeta.name} · {previewAccount.scope}
                  </p>
                  <p className="mt-0.5 text-xs text-white/85">{previewRoleMeta.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => chooseAccount(previewAccount.id)}
                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#4338ca] shadow-sm hover:bg-indigo-50"
                >
                  Fill {previewAccount.scope} login
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/15 pt-2.5 text-xs text-white/90">
                <span>
                  User: <strong>{previewAccount.name}</strong>
                </span>
                <span className="font-mono">{previewAccount.email}</span>
                <span className="font-mono">Pass: {previewAccount.password}</span>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-center gap-2">
              {roles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-label={`Preview ${r.name}`}
                  onClick={() => chooseRoleOption(r.id)}
                  className={`h-2 rounded-full transition-all ${
                    previewRole === r.id ? 'w-7 bg-white' : 'w-2 bg-white/40 hover:bg-white/65'
                  }`}
                />
              ))}
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-sm text-ink">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 sm:px-7">
        <div className="flex min-h-11 items-center gap-3 text-left">
          <span aria-hidden="true" className="grid size-[21px] grid-cols-2 gap-[2px]">
            <i className="bg-[#f25022]" />
            <i className="bg-[#7fba00]" />
            <i className="bg-[#00a4ef]" />
            <i className="bg-[#ffb900]" />
          </span>
          <span className="text-[17px] font-semibold tracking-[-.025em]">Microsoft BizOps</span>
          <span className="hidden h-5 border-l border-slate-200 lg:block" />
          <span className="hidden font-medium text-slate-600 lg:block">APAC Budget &amp; P2P Operations</span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden sm:inline-flex">
            <Badge tone="blue">
              <Icon name={active?.icon ?? 'shield'} size={13} />
              {user.scope}
            </Badge>
          </span>
          <button
            aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            onClick={() => {
              setBell(true)
              setSeen(workspace.notices[0]?.id ?? 0)
            }}
            className="relative grid size-11 place-items-center rounded-md text-slate-600 hover:bg-slate-100"
          >
            <Icon name="bell" />
            {unread > 0 && <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-biz ring-2 ring-white" />}
          </button>
          <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pr-3 pl-1 sm:flex">
            <span className="grid size-7 place-items-center rounded-full bg-blue-100 text-xs font-bold text-[#005b9d]">
              {initials(user.name)}
            </span>
            <span className="font-medium text-slate-800">{user.name}</span>
          </div>
          <button className={button} disabled={authBusy || busy} onClick={handleLogout}>
            <Icon name="exit" size={16} />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <div className="mx-auto grid min-h-[calc(100dvh-64px)] grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)]">
        <aside className="hidden border-r border-slate-200 bg-white lg:block">
          <div className="sticky top-16 flex h-[calc(100dvh-64px)] flex-col justify-between overflow-y-auto p-4">
            <nav aria-label="Workspace navigation">
              <p className="px-3 pt-3 pb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                {active?.name ?? 'Workspace'}
              </p>
              <div className="space-y-1">
                {sidebarTabs.map((tab) => {
                  const isActive = currentTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setView(tab.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border-l-[3px] px-3 text-left transition ${
                        isActive
                          ? 'border-l-biz bg-[#eaf4ff] font-semibold text-[#005a9e]'
                          : 'border-l-transparent text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon name={tab.icon} size={18} />
                        <span>{tab.label}</span>
                      </span>
                      {tab.count !== undefined && (
                        <Badge tone={isActive ? 'blue' : 'neutral'}>{tab.count}</Badge>
                      )}
                    </button>
                  )
                })}
              </div>
            </nav>

            <div className="mt-6 border-t border-slate-200 px-3 pt-4 pb-2">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <span className="size-2 rounded-full bg-emerald-600" />
                  {user.name}
                </div>
                <p className="truncate text-xs text-slate-600" title={user.email}>
                  {user.email}
                </p>
                <p className="text-xs font-medium text-slate-700">Scope: {user.scope}</p>
                <button
                  type="button"
                  className={`${button} mt-2 w-full justify-center`}
                  disabled={authBusy || busy}
                  onClick={handleLogout}
                >
                  <Icon name="exit" size={16} />
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </aside>

        <main id="main-content" className="min-w-0 px-4 pt-5 pb-6 sm:px-8 lg:px-9">
          <div className="mx-auto max-w-[1250px]">
            <div className="mb-4 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
              <Icon name="globe" size={16} />
              <span>APAC Operations</span>
              <Icon name="chevron" size={13} />
              <span>{active ? `${active.name} (${user.scope})` : user.title}</span>
              <Icon name="chevron" size={13} />
              <span className="font-semibold text-ink">{currentTabLabel}</span>
            </div>

            <nav aria-label="Mobile workspace tabs" className="mb-4 flex flex-wrap gap-2 lg:hidden">
              {sidebarTabs.map((tab) => {
                const isActive = currentTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setView(tab.id)}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold ${
                      isActive
                        ? 'border-biz bg-[#eaf4ff] text-[#005a9e]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <Icon name={tab.icon} size={16} />
                    <span>{tab.label}</span>
                    {tab.count !== undefined && <Badge tone={isActive ? 'blue' : 'neutral'}>{tab.count}</Badge>}
                  </button>
                )
              })}
            </nav>

            {active && (
              <>
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-3xl font-semibold tracking-tight">{active.name}</h1>
                    <p className="mt-1.5 text-slate-600">{active.description}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 lg:hidden">
                    <button className={button} disabled={authBusy || busy} onClick={handleLogout}>
                      <Icon name="exit" size={17} />
                      Sign out
                    </button>
                  </div>
                </div>

                {failure && (
                  <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                    {failure}
                    <button onClick={() => setFailure('')} className="ml-2 min-h-11 rounded px-2 font-semibold underline">
                      Dismiss
                    </button>
                  </div>
                )}
                {message && (
                  <div role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900">
                    {message}
                  </div>
                )}

                <Operations
                  key={user.id}
                  workspace={workspace}
                  profile={user.profile}
                  view={currentTab}
                  setView={setView}
                  busy={busy}
                  command={command}
                />
              </>
            )}

            <footer className="mt-5 flex flex-wrap justify-between gap-1 border-t border-slate-200 pt-3 text-sm text-slate-600">
              <span>Microsoft BizOps · APAC Operations</span>
              <span>FY27 Planning Cycle</span>
            </footer>
          </div>
        </main>
      </div>

      {bell && (
        <Modal title="Notifications" onClose={() => setBell(false)}>
          {workspace.notices.length ? (
            <ul className="divide-y divide-slate-200">
              {workspace.notices.map((n) => (
                <li key={n.id} className="py-3">
                  <p className="font-medium">{n.message}</p>
                  <time className="text-slate-600" dateTime={n.date}>
                    {new Date(n.date).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-600">No notifications for this account yet.</p>
          )}
        </Modal>
      )}
    </div>
  )
}
