import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/store/auth";
import { useDB } from "@/store/db";
import { useData } from "@/store/derived";
import { buildNotifications } from "@/lib/notifications";
import { isTicketOpen } from "@/lib/derive";
import { cn, fmtRelative, fullName, initials } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/common";
import { LearnerFormModal } from "@/components/modals/LearnerFormModal";
import { CsvImportModal } from "@/components/modals/CsvImportModal";
import { TicketFormModal } from "@/components/modals/TicketFormModal";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/learners", label: "Learners", icon: Users },
  { to: "/enrolments", label: "Enrolments", icon: GraduationCap },
  { to: "/onboarding", label: "Onboarding", icon: ClipboardCheck },
  { to: "/attendance", label: "Attendance", icon: CalendarCheck },
  { to: "/academics", label: "Academic Performance", icon: BookOpen },
  { to: "/at-risk", label: "At-Risk Learners", icon: AlertTriangle, badgeKey: "highRisk" as const },
  { to: "/tickets", label: "Support Tickets", icon: LifeBuoy, badgeKey: "openTickets" as const },
  { to: "/communications", label: "Communication Centre", icon: Mail },
  { to: "/certifications", label: "Certifications", icon: Award },
  { to: "/reports", label: "Reports", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const { user, signOut } = useAuth();
  const mode = useDB((s) => s.mode);
  const markNotificationsRead = useDB((s) => s.markNotificationsRead);
  const resetDemo = useDB((s) => s.resetDemo);
  const { db, idx } = useData();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [newLearnerOpen, setNewLearnerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) setSearchOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, []);

  const navCounts = useMemo(() => {
    let highRisk = 0;
    for (const s of idx.stats.values()) if (s.risk === "High") highRisk++;
    const openTickets = db.tickets.filter(isTicketOpen).length;
    return { highRisk, openTickets };
  }, [idx.stats, db.tickets]);

  const notifications = useMemo(() => buildNotifications(db, idx), [db, idx]);
  const readSet = useMemo(() => new Set(db.readNotifications), [db.readNotifications]);
  const unreadCount = notifications.filter((n) => !readSet.has(n.id)).length;

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return { learners: [], tickets: [], cohorts: [] };
    const learners = db.learners
      .filter((l) => `${l.id} ${l.firstName} ${l.lastName} ${l.email} ${l.phone}`.toLowerCase().includes(q))
      .slice(0, 6);
    const tickets = db.tickets.filter((t) => `${t.id} ${t.subject} ${t.category}`.toLowerCase().includes(q)).slice(0, 4);
    const cohorts = db.cohorts.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 3);
    return { learners, tickets, cohorts };
  }, [search, db.learners, db.tickets, db.cohorts]);

  const hasResults = searchResults.learners.length + searchResults.tickets.length + searchResults.cohorts.length > 0;

  function renderSidebar(isMobile = false) {
    const narrow = !isMobile && collapsed;
    return (
      <div className={cn("flex h-full flex-col bg-navy-900 text-slate-200 select-none", narrow ? "w-[64px]" : "w-[240px]")}>
        <div className={cn("flex h-14 items-center border-b border-navy-800 px-3.5", narrow ? "justify-center" : "justify-between")}>
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white font-bold text-sm shadow-sm">
              L3
            </div>
            {!narrow && (
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight text-white truncate">Learner360</div>
                <div className="text-[10px] text-navy-200/80 truncate">Lifecycle CRM</div>
              </div>
            )}
          </Link>
          {isMobile ? (
            <button onClick={() => setMobileOpen(false)} className="rounded p-1 text-slate-300 hover:bg-navy-800 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          ) : (
            !narrow && (
              <button
                onClick={() => setCollapsed(true)}
                title="Collapse sidebar"
                className="rounded p-1 text-navy-300 hover:bg-navy-800 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge = item.badgeKey ? navCounts[item.badgeKey] : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={narrow ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                    narrow && "justify-center px-0",
                    isActive ? "bg-blue-600 text-white shadow-sm" : "text-slate-300 hover:bg-navy-800 hover:text-white",
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0 opacity-90" />
                {!narrow && <span className="flex-1 truncate">{item.label}</span>}
                {!narrow && badge > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none",
                      item.badgeKey === "highRisk" ? "bg-red-500/20 text-red-200" : "bg-navy-700 text-slate-200",
                    )}
                  >
                    {badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-navy-800 p-2.5">
          {narrow ? (
            <button
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              className="flex w-full items-center justify-center rounded-md py-1.5 text-navy-300 hover:bg-navy-800 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="rounded-md bg-navy-800/75 px-2.5 py-2 text-[11px] text-navy-200">
              <div className="flex items-center justify-between">
                <span className="font-medium text-white truncate">{db.settings.organisationName}</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-navy-200/80">
                <span className={`h-1.5 w-1.5 rounded-full ${mode === "supabase" ? "bg-emerald-400" : "bg-amber-400"}`} />
                {mode === "supabase" ? "Supabase PostgreSQL" : "Persistent Local Demo"}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block shrink-0 h-full transition-all duration-150">{renderSidebar(false)}</aside>

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full">{renderSidebar(true)}</div>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4">
          <div className="flex items-center gap-2.5 flex-1 max-w-xl">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global search */}
            <div ref={searchBoxRef} className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={search}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search learners, IDs, tickets, cohorts… (Ctrl+K)"
                className="h-9 w-full rounded-md border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {searchOpen && search.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-lg border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[420px] overflow-y-auto">
                  {!hasResults ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">No matches found for &ldquo;{search}&rdquo;</div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {searchResults.learners.length > 0 && (
                        <div className="p-1.5">
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Learners</div>
                          {searchResults.learners.map((l) => {
                            const prog = idx.programById.get(l.programId);
                            const s = idx.stats.get(l.id);
                            return (
                              <button
                                key={l.id}
                                onClick={() => {
                                  setSearchOpen(false);
                                  setSearch("");
                                  navigate(`/learners/${l.id}`);
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-slate-50"
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-slate-900 truncate">
                                    {fullName(l)} <span className="text-xs font-normal text-slate-400">{l.id}</span>
                                  </div>
                                  <div className="text-xs text-slate-500 truncate">
                                    {l.email} · {prog?.code}
                                  </div>
                                </div>
                                {s && s.risk === "High" && <Badge variant="danger">High risk</Badge>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {searchResults.tickets.length > 0 && (
                        <div className="p-1.5">
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Support Tickets</div>
                          {searchResults.tickets.map((t) => (
                            <button
                              key={t.id}
                              onClick={() => {
                                setSearchOpen(false);
                                setSearch("");
                                navigate(`/tickets?open=${t.id}`);
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-slate-50"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-slate-900 truncate">
                                  {t.id} · {t.subject}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {t.category} · {t.status}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.cohorts.length > 0 && (
                        <div className="p-1.5">
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Cohorts</div>
                          {searchResults.cohorts.map((c) => (
                            <button
                              key={c.id}
                              onClick={() => {
                                setSearchOpen(false);
                                setSearch("");
                                navigate(`/learners?cohort=${c.id}`);
                              }}
                              className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left hover:bg-slate-50 text-sm text-slate-800"
                            >
                              <span>{c.name}</span>
                              <span className="text-xs text-slate-400">View learners →</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick-create action */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Quick create</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Create or log</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setNewLearnerOpen(true)}>
                  <UserPlus className="h-4 w-4 text-blue-600" /> Add learner
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setNewTicketOpen(true)}>
                  <LifeBuoy className="h-4 w-4 text-amber-600" /> Support ticket
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setImportOpen(true)}>
                  <Upload className="h-4 w-4 text-slate-600" /> Bulk CSV import
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/attendance")}>
                  <CalendarCheck className="h-4 w-4 text-emerald-600" /> Mark attendance
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/communications")}>
                  <Mail className="h-4 w-4 text-violet-600" /> Prepare communication
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Notifications */}
            <Popover open={notifOpen} onOpenChange={setNotifOpen}>
              <PopoverTrigger asChild>
                <button
                  className="relative flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-96">
                <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Operational alerts</p>
                    <p className="text-[11px] text-slate-500">{unreadCount} unread · live from records</p>
                  </div>
                  {unreadCount > 0 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => markNotificationsRead(notifications.map((n) => n.id))}
                    >
                      <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                    </Button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">All clear — no active alerts.</div>
                  ) : (
                    notifications.slice(0, 15).map((n) => {
                      const unread = !readSet.has(n.id);
                      return (
                        <button
                          key={n.id}
                          onClick={() => {
                            markNotificationsRead([n.id]);
                            setNotifOpen(false);
                            navigate(n.href);
                          }}
                          className={cn(
                            "flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-slate-50",
                            unread && "bg-blue-50/40",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-1.5 h-2 w-2 rounded-full shrink-0",
                              n.severity === "critical" ? "bg-red-500" : n.severity === "warning" ? "bg-amber-500" : "bg-blue-500",
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-900 leading-snug">{n.title}</p>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">{n.detail}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">{fmtRelative(n.date)}</p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* User profile menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1 hover:bg-slate-50">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-800 text-xs font-semibold text-white">
                    {initials(user?.name ?? "U")}
                  </div>
                  <div className="hidden md:block text-left leading-tight pr-1">
                    <div className="text-xs font-semibold text-slate-900">{user?.name}</div>
                    <div className="text-[10px] text-slate-500">{user?.role}</div>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="text-xs font-semibold text-slate-900">{user?.name}</div>
                  <div className="text-[11px] font-normal text-slate-500">{user?.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  <Settings className="h-4 w-4 text-slate-500" /> Workspace settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setResetConfirmOpen(true)}>
                  <RotateCcw className="h-4 w-4 text-slate-500" /> Reset demo dataset
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onClick={async () => {
                    await signOut();
                    navigate("/login");
                  }}
                >
                  <LogOut className="h-4 w-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Global quick-create modals */}
      <LearnerFormModal
        open={newLearnerOpen}
        onOpenChange={setNewLearnerOpen}
        onSaved={(id) => navigate(`/learners/${id}`)}
      />
      <CsvImportModal open={importOpen} onOpenChange={setImportOpen} />
      <TicketFormModal
        open={newTicketOpen}
        onOpenChange={setNewTicketOpen}
        onCreated={(id) => navigate(`/tickets?open=${id}`)}
      />
      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title="Reset demo dataset?"
        description="This restores the original 500 learners, 100 tickets, 1,500 attendance records, and 1,000 assignment records. Any edits made in demo mode will be discarded."
        confirmLabel="Reset data"
        destructive
        onConfirm={() => {
          resetDemo();
          toast.success("Demo dataset restored to initial seed");
        }}
      />
    </div>
  );
}
