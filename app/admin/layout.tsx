"use client";

import { usePathname } from "next/navigation";
import { HiCog, HiShieldCheck } from "react-icons/hi";
import NavigationBar from "../components/layout/Navbar";
import MorphingPillNav from "../components/ui/MorphingPillNav";
import { PermissionsProvider, usePermissions } from "../contexts/PermissionsContext";

const ADMIN_PAGES = [
    {
        href: "/admin/dashboard",
        label: "Dashboard",
        title: "Admin Dashboard",
        description: "Set up the league, players and scoring.",
        icon: HiCog,
    },
    {
        href: "/admin/permissions",
        label: "Permissions",
        title: "User Permissions",
        description: "Choose who is an admin and who can edit scores.",
        icon: HiShieldCheck,
    },
];

function AdminHeader() {
    const pathname = usePathname();
    const { isAdmin } = usePermissions();
    const current = ADMIN_PAGES.find((page) => pathname?.startsWith(page.href));

    return (
        <div className="mb-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{current?.title ?? "Admin"}</h1>
                    {current && <p className="text-sm text-gray-500">{current.description}</p>}
                </div>

                {isAdmin && (
                    <MorphingPillNav
                        ariaLabel="Admin pages"
                        items={ADMIN_PAGES}
                        activeHref={current?.href}
                    />
                )}
            </div>
        </div>
    );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return (
        <PermissionsProvider>
            <NavigationBar />
            <main className="min-h-screen bg-gray-50">
                <div className="container mx-auto px-4 py-6">
                    <AdminHeader />
                    {children}
                </div>
            </main>
        </PermissionsProvider>
    );
}
