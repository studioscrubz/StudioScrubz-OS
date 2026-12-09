"use client";



import Link from "next/link";

import { usePathname } from "next/navigation";

import { useRouter } from "next/navigation";

import { useRef, useState } from "react";

import { useEffect } from "react";

import { StudioScrubzLogo } from "@/components/branding/StudioScrubzLogo";

import { useAuth } from "@/components/auth/AuthProvider";

import { hasPermission, type Permission } from "@/lib/auth/permissions";

import { getAttentionSummary } from "@/lib/services/attention";

import { useAttentionRefresh } from "@/components/attention/useAttentionRefresh";

import { getUnreadDirectMessageCount } from "@/lib/services/messaging";

import { useOperationalRealtime } from "@/components/realtime/OperationalRealtimeProvider";



type NavLink = {

  label: string;

  href: string;

  marker: string;

  permission: Permission;

};



type NavGroup = {

  label: string;

  marker: string;

  permission?: Permission;

  children: NavLink[];

};



const navItems: Array<NavLink | NavGroup> = [
  { label: "Home", href: "/lead-rep", marker: "H", permission: "leadRep.portal" },
  { label: "My Leads", href: "/lead-rep/leads", marker: "L", permission: "leadRep.leads.viewOwn" },
  { label: "Commissions", href: "/lead-rep/commissions", marker: "$", permission: "leadRep.commissions.viewOwn" },
  { label: "Dashboard", href: "/", marker: "D", permission: "dashboard.view" },
  { label: "Work", marker: "W", children: [
    { label: "Schedule", href: "/schedule", marker: "S", permission: "schedule.view" },
    { label: "Jobs", href: "/jobs", marker: "J", permission: "jobs.view" },
    { label: "Job Performance", href: "/job-performance", marker: "R", permission: "reports.view" },
    { label: "Walkthroughs", href: "/field-walkthroughs", marker: "W", permission: "walkthroughs.field" },
    { label: "Porter Hub Overview", href: "/properties/porter", marker: "", permission: "porterVisits.view" },
    { label: "Property Service Plans", href: "/properties/service-plans", marker: "", permission: "propertyServicePlans.manage" },
    { label: "Porter Visits", href: "/properties/porter-visits", marker: "", permission: "porterVisits.view" },
    { label: "Porter Routes", href: "/properties/porter-routes", marker: "", permission: "porterVisits.view" },
    { label: "Property Service Reports", href: "/properties/service-reports", marker: "", permission: "porterVisits.manage" },
  ] },
  { label: "Sales", marker: "S", children: [
    { label: "Estimate Calculator", href: "/estimates", marker: "", permission: "estimates.create" },
    { label: "Open Estimates", href: "/open-estimates", marker: "", permission: "estimates.view" },
    { label: "Proposal Calculator", href: "/proposals", marker: "", permission: "proposals.create" },
    { label: "Open Proposals", href: "/open-proposals", marker: "", permission: "proposals.view" },
    { label: "Assessments", href: "/walkthroughs", marker: "S", permission: "walkthroughs.view" },
    { label: "My Prospects", href: "/my-prospects", marker: "M", permission: "prospects.view" },
    { label: "Prospects", href: "/prospects", marker: "P", permission: "prospects.view" },
    { label: "Marketing Materials", href: "/marketing-materials", marker: "M", permission: "marketingMaterials.send" },
    { label: "Vendor Packets", href: "/vendor-packets", marker: "V", permission: "estimates.create" },
    { label: "Clients", href: "/clients", marker: "C", permission: "clients.view" },
    { label: "Properties", href: "/properties", marker: "P", permission: "properties.view" },
  ] },
  { label: "Contractors", marker: "C", children: [
    { label: "Contractor Dashboard", href: "/contractors", marker: "D", permission: "contractors.view" },
    { label: "Contractor Directory", href: "/contractors/companies", marker: "C", permission: "contractors.view" },
    { label: "Job Opportunities", href: "/contractors/opportunities", marker: "O", permission: "contractors.view" },
    { label: "Scheduled Jobs", href: "/contractors/jobs", marker: "J", permission: "contractors.view" },
    { label: "Partner Network", href: "/contractors/network", marker: "P", permission: "contractors.view" },
    { label: "Contractor Communications", href: "/contractors/messages", marker: "C", permission: "contractors.view" },
    { label: "Invitations & Access", href: "/contractors/invitations", marker: "", permission: "contractors.manage" },
  ] },
  { label: "Billing & Finance", marker: "F", children: [
    { label: "Invoices", href: "/invoices", marker: "I", permission: "invoices.view" },
    { label: "Service Agreements", href: "/agreements", marker: "A", permission: "agreements.view" },
    { label: "Revenue", href: "/revenue", marker: "", permission: "finances.view" },
    { label: "Customer Credits", href: "/customer-credits", marker: "", permission: "customerCredits.manage" },
    { label: "Commission Payouts", href: "/lead-commission-payouts", marker: "", permission: "leadRep.payouts.manage" },
    { label: "Expenses", href: "/expenses", marker: "", permission: "expenses.view" },
    { label: "Vehicles", href: "/vehicles", marker: "", permission: "vehicles.view" },
    { label: "Payroll Preparation", href: "/payroll-prep", marker: "", permission: "payrollPrep.view" },
  ] },
  { label: "Team", marker: "T", children: [
    { label: "Employee Directory", href: "/employees", marker: "", permission: "employees.directory_view" },
    { label: "Scrub Technicians", href: "/employees/scrub-technicians", marker: "", permission: "employees.scrubTechRosterView" },
    { label: "Sales", href: "/employees/sales", marker: "", permission: "employees.view" },
    { label: "Administration / Management", href: "/employees/administration", marker: "", permission: "employees.view" },
    { label: "Time Clock", href: "/time-clock", marker: "", permission: "timeClock.view" },
    { label: "Time Off", href: "/time-off", marker: "", permission: "timeOff.view" },
  ] },
  { label: "Human Resources", marker: "HR", children: [
    { label: "Applications", href: "/applications", marker: "", permission: "jobApplications.manage" },
    { label: "Background Screening", href: "/employees/background-screening", marker: "", permission: "backgroundScreening.manage" },
    { label: "Employee Onboarding", href: "/employees/onboarding", marker: "", permission: "employeeOnboarding.manage" },
  ] },
  { label: "Operations", marker: "O", children: [
    { label: "Inventory & Equipment", href: "/inventory", marker: "I", permission: "inventory.view" },
  ] },
  { label: "Settings", marker: "S", children: [
    { label: "Appearance", href: "/settings", marker: "", permission: "appearance.view" },
    { label: "Email Signature", href: "/settings/email", marker: "", permission: "emailSettings.view" },
    { label: "Notifications", href: "/settings/notifications", marker: "", permission: "attention.view" },
    { label: "Service Catalog", href: "/settings/services", marker: "", permission: "settings.manage" },
    { label: "Business Settings", href: "/settings/business", marker: "", permission: "settings.manage" },
    { label: "Users", href: "/users", marker: "", permission: "users.manage" },
    { label: "Archives", href: "/archives", marker: "", permission: "archives.view" },
  ] },
];

function isGroup(item: NavLink | NavGroup): item is NavGroup {

  return "children" in item;

}



export function Sidebar({ onClose }: { onClose: () => void }) {

  const pathname = usePathname();

  const router = useRouter();

  const auth = useAuth();



  const [signOutError, setSignOutError] = useState<string | null>(null);

  const [{ total: attentionCount, contractorRequests }, setAttentionCounts] = useState({ total: 0, contractorRequests: 0 });

  const [messageCount, setMessageCount] = useState(0);
  const [screeningCount, setScreeningCount] = useState(0);
  const canReviewScreening = hasPermission(auth.profile, "backgroundScreening.manage");
  const viewingScreening = pathname === "/employees/background-screening";
  const profileId = auth.profile?.id;
  useEffect(() => {
    if (!canReviewScreening) return;
    let active = true;
    void fetch("/api/employees/background-screening?summary=1", { cache: "no-store" })
      .then(async response => response.ok ? await response.json() : {needsReview:0})
      .then(summary => { if(active) setScreeningCount(Math.max(0, Number(summary.needsReview) || 0)); })
      .catch(() => { if(active) setScreeningCount(0); });
    return () => { active=false; };
  }, [canReviewScreening, profileId, viewingScreening]);




  const canViewAttention = hasPermission(auth.profile, "attention.view");
  const requestAttentionCount = useRef<() => void>(() => {});
  useEffect(() => {
    if (!profileId || !canViewAttention) return;
    let active = true;
    let pending = false;
    let running = false;
    let timer: number | undefined;
    let lastFetchAt = 0;

    // Badge work is shared by every workspace page. Let the page start first
    // and combine bursts from realtime, focus, and local changes.
    function schedule() {
      pending = true;
      if (running || timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        pending = false;
        running = true;
        lastFetchAt = Date.now();
        void getAttentionSummary()
          .then(summary => { if (active) setAttentionCounts(summary); })
          .catch(cause => { if (active) console.error("Attention badge load failed", cause); })
          .finally(() => {
            running = false;
            if (active && pending) schedule();
          });
      }, Math.max(2_000, lastFetchAt + 15_000 - Date.now()));
    }

    requestAttentionCount.current = schedule;
    schedule();
    return () => {
      active = false;
      window.clearTimeout(timer);
      requestAttentionCount.current = () => {};
    };
  }, [profileId, canViewAttention]);
  useAttentionRefresh(() => requestAttentionCount.current());

  async function loadMessageCount() {

    if (!auth.user || !hasPermission(auth.profile, "messages.view")) {

      return setMessageCount(0);

    }



    try {

      setMessageCount(await getUnreadDirectMessageCount(auth.user.id));

    } catch (error) {

      console.error("Messages badge load failed", error);

    }

  }



  useOperationalRealtime(

    ["conversations", "conversation_members", "messages", "message_read_states"],

    loadMessageCount,

  );



  useEffect(() => {

    const timer = window.setTimeout(() => {

      void loadMessageCount();

    }, 0);



    return () => window.clearTimeout(timer);

  }, [auth.profile, auth.user]);



  const role = auth.profile?.role;
  const fieldRole = role === "Crew Lead" || role === "Scrub Technician";

  const visibleItems = navItems.reduce<Array<NavLink | NavGroup>>(

    (items, item) => {

      if (!isGroup(item)) {

        return hasPermission(auth.profile, item.permission)

          ? [...items, item]

          : items;

      }



      if (

        item.permission &&

        !hasPermission(auth.profile, item.permission)

      ) {

        return items;

      }



      const children = item.children.filter((child) =>

        hasPermission(auth.profile, child.permission),

      );



      if (item.label === "Work" && fieldRole) {
        const isQuickLink = (link: NavLink) => link.href === "/schedule" || link.href === "/jobs";
        items = [...items, ...children.filter(isQuickLink)];
        const remaining = children.filter((link) => !isQuickLink(link));
        return remaining.length ? [...items, { ...item, children: remaining }] : items;
      }

      const label = role === "Lead Representative" && item.label === "Team"
        ? "Employees"
        : item.label;
      return children.length ? [...items, { ...item, label, children }] : items;
    },

    [],

  );



  const initiallyOpen = Object.fromEntries(

    visibleItems

      .filter(isGroup)

      .map((group) => [

        group.label,

        group.children.some((item) => item.href === pathname),

      ]),

  );



  const [openGroups, setOpenGroups] =

    useState<Record<string, boolean>>(initiallyOpen);



  return (

    <div className="flex h-full flex-col overflow-hidden bg-[#143d1a] text-white shadow-2xl shadow-[#07190a]/25 lg:shadow-none">

      <div className="relative flex items-start justify-between border-b border-white/10 px-6 py-5">

        {hasPermission(auth.profile, "attention.view") && (

          <Link

            href="/attention"
            prefetch={false}

            onClick={onClose}

            aria-label="Attention Center"

            title="Attention Center"

            className={`absolute left-3 top-3 grid size-10 place-items-center rounded-lg transition ${

              pathname === "/attention"

                ? "bg-[#d4af37] text-[#143d1a]"

                : "text-white/75 hover:bg-white/10 hover:text-white"

            }`}

          >

            <svg

              aria-hidden="true"

              viewBox="0 0 24 24"

              fill="none"

              stroke="currentColor"

              strokeWidth="1.8"

              className="size-5"

            >

              <path

                strokeLinecap="round"

                strokeLinejoin="round"

                d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"

              />

              <path

                strokeLinecap="round"

                strokeLinejoin="round"

                d="M10 21h4"

              />

            </svg>



            {Boolean(attentionCount) && (

              <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[#d4af37] px-1 text-center text-[10px] font-extrabold leading-5 text-[#143d1a]">

                {attentionCount}

              </span>

            )}

          </Link>

        )}



        {hasPermission(auth.profile, "messages.view") && (

          <Link

            href="/messages"
            prefetch={false}

            onClick={onClose}

            aria-label="Messages"

            title="Messages"

            className={`absolute right-3 top-3 grid size-10 place-items-center rounded-lg transition ${

              pathname === "/messages"

                ? "bg-[#d4af37] text-[#143d1a]"

                : "text-white/75 hover:bg-white/10 hover:text-white"

            }`}

          >

            <svg

              aria-hidden="true"

              viewBox="0 0 24 24"

              fill="none"

              stroke="currentColor"

              strokeWidth="1.8"

              className="size-5"

            >

              <path

                strokeLinecap="round"

                strokeLinejoin="round"

                d="M7.5 18.75 3 21v-4.5A8.25 8.25 0 1 1 7.5 18.75Z"

              />

            </svg>



            {Boolean(messageCount) && (

              <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[#d4af37] px-1 text-center text-[10px] font-extrabold leading-5 text-[#143d1a]">

                {messageCount}

              </span>

            )}

          </Link>

        )}



        <div className="flex-1 text-center">

          <StudioScrubzLogo

            size={112}

            priority

            className="mx-auto drop-shadow-[0_8px_18px_rgba(0,0,0,.24)]"

          />



          <p className="mt-1 text-xs font-bold uppercase tracking-[0.28em] text-[#d4af37]">

            Operations System

          </p>



          <div className="mt-5 border-l-2 border-[#d4af37] pl-3 text-xs leading-relaxed text-white/65">

            <p className="font-bold text-white/90">

              {auth.profile?.role ?? "StudioScrubz User"}

            </p>

            <p>Operations</p>

          </div>

        </div>



        <button

          type="button"

          onClick={onClose}

          aria-label="Close navigation"

          className="absolute right-3 top-14 grid size-9 place-items-center rounded-lg text-xl text-white/70 hover:bg-white/10 lg:hidden"

        >

          ×

        </button>

      </div>



      <nav

        aria-label="Primary navigation"

        className="flex-1 overflow-y-auto px-3 py-4"

      >

        <ul className="space-y-1">

          {visibleItems.map((item) => {

            if (isGroup(item)) {

              const active = item.children.some(

                (child) => child.href === pathname,

              );



              const open =

                active || (openGroups[item.label] ?? false);



              return (

                <li key={item.label}>

                  <button

                    type="button"

                    aria-expanded={open}

                    onClick={() =>

                      setOpenGroups((current) => ({

                        ...current,

                        [item.label]: !open,

                      }))

                    }

                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition ${

                      active

                        ? "bg-white/10 text-white"

                        : "text-white/72 hover:bg-white/[.07] hover:text-white"

                    }`}

                  >

                    <NavMarker value={item.marker} />

                    <span className="flex-1">{item.label}</span>
                    {item.label === "Contractors" && hasPermission(auth.profile, "contractors.view") && contractorRequests > 0 && (
                      <span aria-label={`${contractorRequests} job opportunities need review`} className="min-w-5 rounded-full bg-red-700 px-1.5 text-center text-xs font-bold leading-5 text-white">
                        {contractorRequests}
                      </span>
                    )}



                    <span

                      aria-hidden

                      className={`text-xs text-white/45 transition-transform ${

                        open ? "rotate-180" : ""

                      }`}

                    >

                      ⌄

                    </span>

                  </button>



                  {open && (

                    <ul className="mb-2 ml-[27px] mt-1 space-y-0.5 border-l border-white/15 pl-3">

                      {item.children.map((child) => (

                        <NavItem

                          key={child.href}

                          item={child}

                          active={child.href === pathname}

                          onNavigate={onClose}
                          screeningCount={screeningCount}

                        />

                      ))}

                    </ul>

                  )}

                </li>

              );

            }



            return (

              <NavItem

                key={item.href}

                item={item}

                active={item.href === pathname}

                onNavigate={onClose}

              />

            );

          })}

        </ul>

      </nav>



      <div className="border-t border-white/10 p-3">

        {signOutError && (

          <p

            role="alert"

            className="mb-2 rounded-lg bg-red-950/40 px-3 py-2 text-xs text-red-100"

          >

            {signOutError}

          </p>

        )}



        <div className="mb-2 px-3 text-xs text-white/65">

          <p className="font-bold text-white">

            {auth.profile?.display_name ||

              auth.profile?.email ||

              "StudioScrubz User"}

          </p>

          <p>{auth.profile?.role}</p>

        </div>



        <button

          type="button"

          onClick={() => {

            setSignOutError(null);



            void auth

              .signOut()

              .then(() => router.replace("/login"))

              .catch((error: unknown) => {

                console.error("Sign out failed", error);



                setSignOutError(

                  error instanceof Error

                    ? error.message

                    : "Sign out failed. Please try again.",

                );

              });

          }}

          className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold text-white/65 transition hover:bg-white/[.07] hover:text-white"

        >

          <NavMarker value="↗" />

          Sign Out

        </button>

      </div>

    </div>

  );

}



function NavMarker({ value }: { value: string }) {

  return (

    <span

      aria-hidden

      className="grid size-7 shrink-0 place-items-center rounded-md border border-white/10 bg-white/[.06] text-[10px] font-extrabold text-[#d4af37]"

    >

      {value}

    </span>

  );

}



function NavItem({

  item,

  active,

  onNavigate,

  screeningCount = 0,

}: {

  item: NavLink;

  active: boolean;

  onNavigate: () => void;

  screeningCount?: number;

}) {

  return (

    <li>

      <Link

        href={item.href}
        prefetch={false}

        onClick={onNavigate}

        aria-current={active ? "page" : undefined}

        className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${

          active

            ? "bg-[#d4af37] text-[#143d1a] shadow-sm"

            : "text-white/72 hover:bg-white/[.07] hover:text-white"

        }`}

      >

        {item.marker && <NavMarker value={item.marker} />}

        <span>{item.label}</span>
        {item.href === "/employees/background-screening" && screeningCount > 0 && (
          <span aria-label={`${screeningCount} screenings need review`} className="ml-auto min-w-5 rounded-full bg-red-700 px-1.5 text-center text-xs font-bold leading-5 text-white">{screeningCount}</span>
        )}


      </Link>

    </li>

  );

}
