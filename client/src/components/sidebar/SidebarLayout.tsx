"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useSelector } from "react-redux";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Menu, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
import type { RootState } from "@/store/store";
import { SidebarNav } from "./SidebarNav";
import { LogoutDialog } from "./LogoutDialog";
import { SidebarAvatar } from "./SidebarAvatar";
import { ProfilePicDialog } from "./ProfilePicDialog";
import { SIDEBAR_ITEMS, isSidebarPath, isSidebarRole } from "./sidebarConfig";

const EASE = { duration: 0.25, ease: "easeOut" } as const;

export function SidebarLayout({ children }: { children: ReactNode }) {
    const { t } = useI18n();
    const pathname = usePathname() ?? "";
    const user = useSelector((s: RootState) => s.auth).user;
    const role = user?.role?.toLowerCase();

    const [drawerOpen, setDrawerOpen] = useState(false);
    const [logoutOpen, setLogoutOpen] = useState(false);
    const [profileOpen, setProfileOpen] = useState(false);
    const closeRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!drawerOpen) return;
        closeRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setDrawerOpen(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [drawerOpen]);

    if (!isSidebarRole(role) || !isSidebarPath(pathname)) {
        return <>{children}</>;
    }

    const items = SIDEBAR_ITEMS[role];

    const openLogout = () => {
        setDrawerOpen(false);
        setLogoutOpen(true);
    };
    const openProfile = () => {
        setDrawerOpen(false);
        setProfileOpen(true);
    };

    const head = (
        <div className="mb-3 flex items-center gap-3 px-2 pt-1">
            <SidebarAvatar
                url={user?.profilePic?.url}
                name={user?.name}
                onClick={openProfile}
            />
            <div className="min-w-0">
                <p
                    className="font-display wrap-break-word text-sm font-semibold"
                    style={{ color: "var(--ink)" }}
                >
                    {user?.name}
                </p>
                <p className="wrap-break-word text-xs" style={{ color: "var(--muted)" }}>
                    {t.sidebar.roles[role]}
                </p>
            </div>
        </div>
    );

    const nav = (onNavigate?: () => void) => (
        <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl" />}>
            <SidebarNav items={items} onNavigate={onNavigate} onLogout={openLogout} />
        </Suspense>
    );

    return (
        <MotionConfig reducedMotion="user">
            <div className="min-h-screen">
                {/* Desktop: fixed left sidebar */}
                <aside
                    className="fixed bottom-4 left-4 top-19 z-30 hidden w-60 overflow-y-auto rounded-3xl border p-3 lg:block"
                    style={{
                        backgroundColor: "var(--surface)",
                        borderColor: "var(--line)",
                        boxShadow: "var(--shadow)",
                    }}
                >
                    {head}
                    {nav()}
                </aside>

                <div className="sidebar-shell min-h-screen">
                    {children}
                </div>

                {/* Mobile: floating menu button */}
                <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={drawerOpen}
                    aria-label={t.sidebar.openMenu}
                    className="btn-primary focus-ring fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 rounded-full px-5 py-3 text-sm lg:hidden"
                    style={{ boxShadow: "var(--shadow)" }}
                >
                    <Menu size={18} strokeWidth={1.8} aria-hidden />
                    {t.sidebar.title}
                </button>

                <AnimatePresence>
                    {drawerOpen && (
                        <motion.div
                            key="sidebar-drawer"
                            className="fixed inset-0 z-70 lg:hidden"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={EASE}
                        >
                            <button
                                type="button"
                                aria-label={t.sidebar.closeMenu}
                                onClick={() => setDrawerOpen(false)}
                                className="absolute inset-0 bg-transparent"
                                tabIndex={-1}
                            />
                            <motion.div
                                role="dialog"
                                aria-modal="true"
                                aria-label={t.sidebar.title}
                                className="absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col overflow-y-auto border-r p-3"
                                style={{
                                    backgroundColor: "var(--surface)",
                                    borderColor: "var(--line)",
                                    boxShadow: "var(--shadow)",
                                }}
                                initial={{ x: "-100%" }}
                                animate={{ x: 0 }}
                                exit={{ x: "-100%" }}
                                transition={EASE}
                            >
                                <div className="mb-2 flex justify-end">
                                    <button
                                        ref={closeRef}
                                        type="button"
                                        onClick={() => setDrawerOpen(false)}
                                        aria-label={t.sidebar.closeMenu}
                                        className="btn-ghost focus-ring grid h-10 w-10 place-items-center rounded-full"
                                    >
                                        <X size={18} strokeWidth={1.8} aria-hidden />
                                    </button>
                                </div>
                                {head}
                                {nav(() => setDrawerOpen(false))}
                            </motion.div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {logoutOpen && <LogoutDialog onClose={() => setLogoutOpen(false)} />}
                {profileOpen && (
                    <ProfilePicDialog
                        currentUrl={user?.profilePic?.url}
                        onClose={() => setProfileOpen(false)}
                    />
                )}
            </div>
        </MotionConfig>
    );
}