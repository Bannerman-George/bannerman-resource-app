"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { SessionAccountStatus, SessionRole } from "@/lib/auth";
import {
  EMPLOYEE_ROLE_SCOPE_OPTIONS,
  getEmployeeRoleScopeMeta,
  normalizeEmployeeRoleScopes,
  OPERATIONAL_TRACKS,
  type EmployeeRoleScope,
} from "@/lib/content-rollout";

export interface AdminClientOption {
  id: number;
  name: string;
  planTier?: string;
  isArchived?: boolean;
}

export interface AdminUserRow {
  id: number;
  username: string;
  role: SessionRole;
  accountStatus: SessionAccountStatus;
  clientId?: number | null;
  staffTrack?: string | null;
  roleScopes?: EmployeeRoleScope[] | null;
  weeklyCapacityHours?: number;
  unavailableDates?: string[] | null;
  createdAt: string;
}

interface AdminUsersTableProps {
  initialUsers: AdminUserRow[];
  currentAdminId: number;
  clients?: AdminClientOption[];
}

const STATUS_BADGE: Record<SessionAccountStatus, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PENDING_APPROVAL: "border-amber-200 bg-amber-50 text-amber-800",
  REMOVED: "border-rose-200 bg-rose-50 text-rose-700",
};

export function AdminUsersTable({
  initialUsers,
  currentAdminId,
  clients = [],
}: AdminUsersTableProps) {
  const router = useRouter();
  const [prevUsersProp, setPrevUsersProp] = useState(initialUsers);
  const [prevClientsProp, setPrevClientsProp] = useState(clients);
  const [userList, setUserList] = useState<AdminUserRow[]>(initialUsers);
  const [clientOptions, setClientOptions] = useState<AdminClientOption[]>(() =>
    clients.filter((c) => !c.isArchived)
  );
  if (prevUsersProp !== initialUsers) {
    setPrevUsersProp(initialUsers);
    setUserList(initialUsers);
  }
  if (prevClientsProp !== clients) {
    setPrevClientsProp(clients);
    setClientOptions(clients.filter((c) => !c.isArchived));
  }
  const [draftClientByUser, setDraftClientByUser] = useState<
    Record<number, number | "">
  >(() => {
    const map: Record<number, number | ""> = {};
    for (const u of initialUsers) {
      map[u.id] = u.clientId ?? "";
    }
    return map;
  });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(
    null
  );
  const [capacityDraft, setCapacityDraft] = useState<
    Record<
      number,
      {
        staffTrack: string;
        roleScopes: EmployeeRoleScope[];
        weeklyCapacityHours: number;
        unavailableText: string;
      }
    >
  >({});
  const [editingCapacityUserId, setEditingCapacityUserId] = useState<
    number | null
  >(null);
  const [roleFilter, setRoleFilter] = useState<"ALL" | SessionRole>("ALL");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (clients.length > 0) {
      return;
    }

    let cancelled = false;
    fetch("/api/clients", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data.clients)
          ? data.clients
          : [];
        setClientOptions(
          list.filter((c: AdminClientOption) => !c.isArchived)
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [clients.length]);

  function resolveClientIdForUser(user: AdminUserRow): number | null {
    const draft = draftClientByUser[user.id];
    if (typeof draft === "number") return draft;
    return user.clientId ?? null;
  }

  async function saveStaffCapacity(user: AdminUserRow) {
    const draft = capacityDraft[user.id] ?? {
      staffTrack: user.staffTrack ?? "",
      roleScopes: normalizeEmployeeRoleScopes(user.roleScopes, user.staffTrack),
      weeklyCapacityHours: user.weeklyCapacityHours ?? 40,
      unavailableText: (user.unavailableDates ?? []).join(", "),
    };
    const unavailableDates = draft.unavailableText
      .split(",")
      .map((s) => s.trim().slice(0, 10))
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));

    await updateUser(user.id, {
      staffTrack: draft.staffTrack || null,
      roleScopes: draft.roleScopes,
      weeklyCapacityHours: draft.weeklyCapacityHours,
      unavailableDates,
    });
    setEditingCapacityUserId(null);
  }

  async function updateUser(
    userId: number,
    patch: {
      role?: SessionRole;
      accountStatus?: SessionAccountStatus;
      clientId?: number | null;
      staffTrack?: string | null;
      roleScopes?: EmployeeRoleScope[] | null;
      weeklyCapacityHours?: number;
      unavailableDates?: string[] | null;
    }
  ) {
    const targetUser = userList.find((u) => u.id === userId);
    if (!targetUser) return;

    if (patch.role !== undefined && userId === currentAdminId) {
      setFeedback({
        type: "error",
        text: "You cannot change your own admin role.",
      });
      return;
    }

    if (patch.accountStatus === "REMOVED" && userId === currentAdminId) {
      setFeedback({
        type: "error",
        text: "You cannot remove your own active admin account.",
      });
      return;
    }

    const nextRole = patch.role ?? targetUser.role;
    const nextStatus = patch.accountStatus ?? targetUser.accountStatus;
    const nextClientId =
      nextRole === "CLIENT"
        ? patch.clientId !== undefined
          ? patch.clientId
          : resolveClientIdForUser(targetUser)
        : null;

    if (nextRole === "CLIENT" && !nextClientId) {
      setFeedback({
        type: "error",
        text: `Select a linked client workspace before assigning CLIENT role to ${targetUser.username}.`,
      });
      return;
    }

    if (
      nextRole === "CLIENT" &&
      nextStatus === "ACTIVE" &&
      !nextClientId
    ) {
      setFeedback({
        type: "error",
        text: `Cannot activate CLIENT account for ${targetUser.username} without a linked client.`,
      });
      return;
    }

    setBusyId(userId);
    setFeedback(null);
    try {
      const payload: {
        role?: SessionRole;
        accountStatus?: SessionAccountStatus;
        clientId?: number | null;
        staffTrack?: string | null;
        roleScopes?: EmployeeRoleScope[] | null;
        weeklyCapacityHours?: number;
        unavailableDates?: string[] | null;
      } = { ...patch };

      if (nextRole === "CLIENT") {
        payload.clientId = nextClientId;
      } else if (patch.role !== undefined || targetUser.role === "CLIENT") {
        payload.clientId = null;
      }

      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Could not update user.",
        });
        return;
      }

      const updatedUser = data.user ?? {};
      const resolvedRole: SessionRole = updatedUser.role ?? nextRole;
      const resolvedStatus: SessionAccountStatus =
        updatedUser.accountStatus ?? nextStatus;
      const resolvedClientId: number | null =
        resolvedRole === "CLIENT"
          ? updatedUser.clientId ?? nextClientId
          : null;

      setUserList((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                role: resolvedRole,
                accountStatus: resolvedStatus,
                clientId: resolvedClientId,
                staffTrack:
                  updatedUser.staffTrack !== undefined
                    ? updatedUser.staffTrack
                    : u.staffTrack,
                roleScopes:
                  updatedUser.roleScopes !== undefined
                    ? updatedUser.roleScopes
                    : u.roleScopes,
                weeklyCapacityHours:
                  updatedUser.weeklyCapacityHours !== undefined
                    ? updatedUser.weeklyCapacityHours
                    : u.weeklyCapacityHours,
                unavailableDates:
                  updatedUser.unavailableDates !== undefined
                    ? updatedUser.unavailableDates
                    : u.unavailableDates,
              }
            : u
        )
      );
      setDraftClientByUser((prev) => ({
        ...prev,
        [userId]: resolvedClientId ?? "",
      }));

      const linkedClientName =
        resolvedClientId !== null
          ? clientOptions.find((c) => c.id === resolvedClientId)?.name
          : undefined;

      setFeedback({
        type: "success",
        text: `Updated ${
          updatedUser.username ?? targetUser.username
        } (${resolvedStatus} · ${resolvedRole}${
          linkedClientName ? ` · ${linkedClientName}` : ""
        }).`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while updating user.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteUser(user: AdminUserRow) {
    if (user.id === currentAdminId) {
      setFeedback({
        type: "error",
        text: "You cannot delete your own active admin account.",
      });
      return;
    }

    setBusyId(user.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Could not delete user.",
        });
        return;
      }

      setUserList((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteUserId(null);
      setFeedback({
        type: "success",
        text: `Permanently deleted user "${user.username}".`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while deleting user.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const roleSections: Array<{
    role: SessionRole;
    eyebrow: string;
    title: string;
    subtitle: string;
    eyebrowColor: string;
    badgeClass: string;
    emptyText: string;
    rows: AdminUserRow[];
  }> = [
    {
      role: "ADMIN",
      eyebrow: "System Governance",
      title: "Administrators (ADMIN)",
      subtitle: "Full workspace access, approvals, client onboarding, and Final Out sign-off.",
      eyebrowColor: "text-[#4C499E]",
      badgeClass: "bg-[#EEF2FF] text-[#4C499E] border-[#4C499E]/25",
      emptyText: "No administrator accounts found.",
      rows: userList.filter((u) => u.role === "ADMIN"),
    },
    {
      role: "USER",
      eyebrow: "Agency Production Team",
      title: "Internal Staff (USER)",
      subtitle: "Staff scoped to assigned clients and tasks, plus pending staff registrations.",
      eyebrowColor: "text-[#9A6B00]",
      badgeClass: "bg-[#F2B705]/15 text-[#9A6B00] border-[#D8BE18]/40",
      emptyText: "No internal staff accounts yet.",
      rows: [...userList.filter((u) => u.role === "USER")].sort((a, b) => {
        if (a.accountStatus === "PENDING_APPROVAL" && b.accountStatus !== "PENDING_APPROVAL") {
          return -1;
        }
        if (b.accountStatus === "PENDING_APPROVAL" && a.accountStatus !== "PENDING_APPROVAL") {
          return 1;
        }
        return a.id - b.id;
      }),
    },
    {
      role: "CLIENT",
      eyebrow: "Single-Tenant Portal",
      title: "Client Portal Accounts (CLIENT)",
      subtitle: "External client logins isolated strictly to their linked company workspace.",
      eyebrowColor: "text-[#B5472F]",
      badgeClass: "bg-[#E06D53]/12 text-[#B5472F] border-[#E06D53]/30",
      emptyText: "No client portal accounts linked yet.",
      rows: userList.filter((u) => u.role === "CLIENT"),
    },
  ];

  const visibleSections =
    roleFilter === "ALL"
      ? roleSections
      : roleSections.filter((s) => s.role === roleFilter);

  function renderUsersTable(sectionRows: AdminUserRow[], emptyText: string) {
    if (sectionRows.length === 0) {
      return <p className="text-sm text-[#64748B]">{emptyText}</p>;
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              <th className="py-3 pr-4">User</th>
              <th className="py-3 px-4">Role &amp; Client</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 pl-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sectionRows.map((u) => {
              const isSelf = u.id === currentAdminId;
              const isBusy = busyId === u.id;
              const selectedClientId = draftClientByUser[u.id] ?? "";

              return (
                <tr key={u.id} className="align-middle hover:bg-[#F8F9FC]/70">
                  <td className="py-3.5 pr-4 font-semibold text-[#1E2433]">
                    {u.username}
                    {isSelf && (
                      <span className="ml-2 rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#4C499E]">
                        You
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Role for ${u.username}`}
                        value={u.role}
                        disabled={isBusy || isSelf}
                        onChange={(e) => {
                          const nextRole = e.target.value as SessionRole;
                          if (nextRole === "CLIENT") {
                            const existingClientId = resolveClientIdForUser(u);
                            if (!existingClientId) {
                              setUserList((prev) =>
                                prev.map((row) =>
                                  row.id === u.id
                                    ? { ...row, role: "CLIENT" }
                                    : row
                                )
                              );
                              setFeedback({
                                type: "error",
                                text: `Select a client workspace for ${u.username} to save CLIENT access.`,
                              });
                              return;
                            }
                            updateUser(u.id, {
                              role: "CLIENT",
                              clientId: existingClientId,
                            });
                            return;
                          }

                          updateUser(u.id, {
                            role: nextRole,
                            clientId: null,
                          });
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E2433] outline-none focus:border-[#4C499E] disabled:opacity-50"
                      >
                        <option value="USER">USER</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="CLIENT">CLIENT</option>
                      </select>

                      {u.role !== "CLIENT" && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#525B6E]">
                          <span>
                            Cap: <strong>{u.weeklyCapacityHours ?? 40}h/wk</strong>
                          </span>
                          {normalizeEmployeeRoleScopes(
                            u.roleScopes,
                            u.staffTrack
                          ).map((scope) => {
                            const meta = getEmployeeRoleScopeMeta(scope);
                            return (
                              <span
                                key={scope}
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  meta?.badgeStyle ??
                                  "border-slate-200 bg-[#EEF2FF] text-[#4C499E]"
                                }`}
                              >
                                {meta?.shortLabel ?? scope}
                              </span>
                            );
                          })}
                          {(u.unavailableDates?.length ?? 0) > 0 && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Leave: {u.unavailableDates!.join(", ")}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (editingCapacityUserId === u.id) {
                                setEditingCapacityUserId(null);
                              } else {
                                setCapacityDraft((prev) => ({
                                  ...prev,
                                  [u.id]: {
                                    staffTrack: u.staffTrack ?? "",
                                    roleScopes: normalizeEmployeeRoleScopes(
                                      u.roleScopes,
                                      u.staffTrack
                                    ),
                                    weeklyCapacityHours:
                                      u.weeklyCapacityHours ?? 40,
                                    unavailableText: (
                                      u.unavailableDates ?? []
                                    ).join(", "),
                                  },
                                }));
                                setEditingCapacityUserId(u.id);
                              }
                            }}
                            className="font-semibold text-[#4C499E] hover:underline"
                          >
                            {editingCapacityUserId === u.id
                              ? "Close"
                              : "Edit Roles & Capacity"}
                          </button>
                        </div>
                      )}
                      {u.role !== "CLIENT" && editingCapacityUserId === u.id && (
                        <div className="mt-2 space-y-2.5 rounded-xl border border-slate-200 bg-[#F8F9FC] p-3">
                          <div>
                            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                              Multi-Role Scopes (select all that apply)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {EMPLOYEE_ROLE_SCOPE_OPTIONS.map((opt) => {
                                const currentScopes =
                                  capacityDraft[u.id]?.roleScopes ??
                                  normalizeEmployeeRoleScopes(
                                    u.roleScopes,
                                    u.staffTrack
                                  );
                                const active = currentScopes.includes(opt.code);
                                return (
                                  <button
                                    key={opt.code}
                                    type="button"
                                    title={opt.description}
                                    onClick={() =>
                                      setCapacityDraft((prev) => {
                                        const cur = prev[u.id] ?? {
                                          staffTrack: u.staffTrack ?? "",
                                          roleScopes: normalizeEmployeeRoleScopes(
                                            u.roleScopes,
                                            u.staffTrack
                                          ),
                                          weeklyCapacityHours:
                                            u.weeklyCapacityHours ?? 40,
                                          unavailableText: (
                                            u.unavailableDates ?? []
                                          ).join(", "),
                                        };
                                        const nextScopes = active
                                          ? cur.roleScopes.filter(
                                              (s) => s !== opt.code
                                            )
                                          : [...cur.roleScopes, opt.code];
                                        return {
                                          ...prev,
                                          [u.id]: {
                                            ...cur,
                                            roleScopes: nextScopes,
                                          },
                                        };
                                      })
                                    }
                                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                                      active
                                        ? "border-[#4C499E] bg-[#4C499E] text-white"
                                        : "border-slate-300 bg-white text-[#525B6E] hover:border-[#4C499E]"
                                    }`}
                                  >
                                    {active ? "✓ " : "+ "}
                                    {opt.shortLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-3">
                          <select
                            aria-label={`Track for ${u.username}`}
                            value={capacityDraft[u.id]?.staffTrack ?? ""}
                            onChange={(e) =>
                              setCapacityDraft((prev) => ({
                                ...prev,
                                [u.id]: {
                                  ...(prev[u.id] ?? {
                                    staffTrack: "",
                                    roleScopes: [],
                                    weeklyCapacityHours: 40,
                                    unavailableText: "",
                                  }),
                                  staffTrack: e.target.value,
                                },
                              }))
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                          >
                            <option value="">General Track</option>
                            {OPERATIONAL_TRACKS.map((t) => (
                              <option key={t.key} value={t.key}>
                                {t.shortLabel}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`Weekly hours for ${u.username}`}
                            value={
                              capacityDraft[u.id]?.weeklyCapacityHours ?? 40
                            }
                            onChange={(e) =>
                              setCapacityDraft((prev) => ({
                                ...prev,
                                [u.id]: {
                                  ...(prev[u.id] ?? {
                                    staffTrack: "",
                                    roleScopes: [],
                                    weeklyCapacityHours: 40,
                                    unavailableText: "",
                                  }),
                                  weeklyCapacityHours:
                                    Number(e.target.value) || 0,
                                },
                              }))
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                          />
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              aria-label={`Leave dates for ${u.username}`}
                              placeholder="Leave YYYY-MM-DD, ..."
                              value={capacityDraft[u.id]?.unavailableText ?? ""}
                              onChange={(e) =>
                                setCapacityDraft((prev) => ({
                                  ...prev,
                                  [u.id]: {
                                    ...(prev[u.id] ?? {
                                      staffTrack: "",
                                      roleScopes: [],
                                      weeklyCapacityHours: 40,
                                      unavailableText: "",
                                    }),
                                    unavailableText: e.target.value,
                                  },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void saveStaffCapacity(u)}
                              className="shrink-0 rounded-lg bg-[#4C499E] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#3F3C87]"
                            >
                              Save
                            </button>
                          </div>
                          </div>
                        </div>
                      )}
                      {u.role === "CLIENT" && (
                        <select
                          aria-label={`Client workspace for ${u.username}`}
                          value={selectedClientId}
                          disabled={isBusy || clientOptions.length === 0}
                          onChange={(e) => {
                            const rawVal = e.target.value;
                            const parsedId = rawVal ? Number(rawVal) : "";
                            setDraftClientByUser((prev) => ({
                              ...prev,
                              [u.id]: parsedId,
                            }));
                            if (typeof parsedId === "number") {
                              updateUser(u.id, {
                                role: "CLIENT",
                                clientId: parsedId,
                              });
                            }
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E2433] outline-none focus:border-[#4C499E] disabled:opacity-50"
                        >
                          <option value="">
                            {clientOptions.length === 0
                              ? "No active clients"
                              : "Select client..."}
                          </option>
                          {clientOptions.map((client) => (
                            <option key={client.id} value={client.id}>
                              {client.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_BADGE[u.accountStatus]
                      }`}
                    >
                      {u.accountStatus}
                    </span>
                  </td>
                  <td className="py-3.5 pl-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      {u.accountStatus !== "ACTIVE" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateUser(u.id, { accountStatus: "ACTIVE" })
                          }
                          className="rounded-full bg-[#4C499E] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#3F3C87] disabled:opacity-50"
                        >
                          Approve
                        </button>
                      )}
                      {!isSelf && u.accountStatus !== "REMOVED" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateUser(u.id, { accountStatus: "REMOVED" })
                          }
                          className="rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                        >
                          Remove
                        </button>
                      )}
                      {!isSelf &&
                        (confirmDeleteUserId === u.id ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => deleteUser(u)}
                              className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#525B6E] transition hover:bg-slate-100 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteUserId(u.id)}
                            className="rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Role Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "ALL", label: "All Accounts", count: userList.length },
            {
              id: "ADMIN",
              label: "Admins",
              count: userList.filter((u) => u.role === "ADMIN").length,
            },
            {
              id: "USER",
              label: "Internal Staff",
              count: userList.filter((u) => u.role === "USER").length,
            },
            {
              id: "CLIENT",
              label: "Clients",
              count: userList.filter((u) => u.role === "CLIENT").length,
            },
          ] as const
        ).map((tab) => {
          const active = roleFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-[#4C499E] bg-[#4C499E] text-white shadow-xs"
                  : "border-slate-200 bg-white text-[#525B6E] hover:border-[#4C499E] hover:text-[#4C499E]"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-[#F8F9FC] text-[#1E2433]"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {visibleSections.map((section) => (
        <section
          key={section.role}
          className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_4px_20px_rgba(15,23,42,0.05)] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p
                className={`text-[11px] font-bold uppercase tracking-wider ${section.eyebrowColor}`}
              >
                {section.eyebrow}
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-[#1E2433]">
                {section.title}
              </h2>
              <p className="text-xs text-[#525B6E]">{section.subtitle}</p>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold ${section.badgeClass}`}
            >
              {section.rows.length}{" "}
              {section.rows.length === 1 ? "account" : "accounts"}
            </span>
          </div>

          {renderUsersTable(section.rows, section.emptyText)}
        </section>
      ))}
    </div>
  );
}