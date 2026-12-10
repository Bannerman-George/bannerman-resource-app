import Image from "next/image";
import Link from "next/link";
import { InactivityGuard } from "@/components/inactivity-guard";
import { NotificationsDrawer } from "@/components/notifications-drawer";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";

export function BannermanMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <Image
      src="/brand/bannerman-icon.png"
      alt="Bannerman"
      width={553}
      height={560}
      priority
      className={`object-contain ${className}`}
    />
  );
}

export function BannermanLogo({ className = "h-8 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/brand/bannerman-logo.png"
      alt="Bannerman"
      width={313}
      height={125}
      priority
      className={`object-contain ${className}`}
    />
  );
}

export type NavSection =
  | "dashboard"
  | "clients"
  | "tasks"
  | "operations"
  | "admin";

interface AppNavbarProps {
  active: NavSection;
  username: string;
  role: "ADMIN" | "USER";
}

export function AppNavbar({ active, username, role }: AppNavbarProps) {
  const isAdmin = role === "ADMIN";
  const links: Array<{ id: NavSection; label: string; href: string }> = [
    { id: "dashboard", label: "Dashboard", href: "/dashboard" },
    { id: "clients", label: "Clients", href: "/clients" },
    { id: "tasks", label: "Tasks", href: "/tasks" },
    { id: "operations", label: "Operations", href: "/operations" },
    ...(isAdmin ? [{ id: "admin" as const, label: "Admin", href: "/admin" }] : []),
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <InactivityGuard />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/dashboard" className="flex items-center gap-2.5 group">
            <span className="inline-flex items-center dark:rounded-lg dark:bg-white/95 dark:px-2 dark:py-0.5">
              <BannermanLogo className="h-8 w-auto transition-transform group-hover:scale-[1.02]" />
            </span>
            <span className="hidden rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#4C499E] sm:inline-block">
              IRM
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1">
            {links.map((item) => {
              const isActive = item.id === active;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-[#4C499E] text-white shadow-xs"
                      : "text-[#525B6E] hover:bg-slate-100 hover:text-[#1E2433]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <NotificationsDrawer />
          <ThemeToggle />
          <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-[#F8F9FC] px-3 py-1.5 sm:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-xs font-semibold text-[#1E2433]">{username}</span>
            <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#4C499E]">
              {role}
            </span>
          </div>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
