"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";

export interface MorphingPillNavItem {
    href: string;
    label: string;
    icon?: React.ComponentType<{ className?: string }>;
}

interface MorphingPillNavProps {
    items: MorphingPillNavItem[];
    activeHref?: string;
    ariaLabel?: string;
}

const MORPH_DURATION_MS = 520;
const MORPH_EASING = "cubic-bezier(0.65, 0, 0.35, 1)";

/**
 * Segmented link switcher with one highlight pill that morphs between items:
 * it stretches to cover both the old and new item, squashes slightly, then
 * settles onto the new one.
 */
export default function MorphingPillNav({ items, activeHref, ariaLabel }: MorphingPillNavProps) {
    const pathname = usePathname();
    const pillRef = useRef<HTMLSpanElement>(null);
    const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
    const lastRect = useRef<{ left: number; width: number } | null>(null);

    // Move the pill as soon as an item is clicked, not when the next page finishes loading.
    // The click only counts while we're still on the page it was made from, so browser
    // back/forward always shows the real page.
    const [pending, setPending] = useState<{ href: string; from: string | null } | null>(null);
    const selectedHref = pending && pending.from === pathname ? pending.href : activeHref;

    useLayoutEffect(() => {
        const pill = pillRef.current;
        const link = selectedHref ? linkRefs.current.get(selectedHref) : undefined;
        if (!pill || !link) return;

        const place = (animate: boolean) => {
            const target = { left: link.offsetLeft, width: link.offsetWidth };
            const from = lastRect.current;
            lastRect.current = target;
            pill.style.left = `${target.left}px`;
            pill.style.width = `${target.width}px`;
            pill.style.opacity = "1";

            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (!animate || !from || reduceMotion || (from.left === target.left && from.width === target.width)) {
                return;
            }

            // Stretch across both items mid-way, then settle on the target
            const spanLeft = Math.min(from.left, target.left);
            const spanRight = Math.max(from.left + from.width, target.left + target.width);
            pill.animate(
                [
                    { left: `${from.left}px`, width: `${from.width}px`, transform: "scaleY(1)" },
                    { left: `${spanLeft}px`, width: `${spanRight - spanLeft}px`, transform: "scaleY(0.82)", offset: 0.45 },
                    { left: `${target.left}px`, width: `${target.width}px`, transform: "scaleY(1.04)", offset: 0.8 },
                    { left: `${target.left}px`, width: `${target.width}px`, transform: "scaleY(1)" },
                ],
                { duration: MORPH_DURATION_MS, easing: MORPH_EASING }
            );
        };

        place(true);

        // Keep the pill aligned if fonts load or the window resizes
        const observer = new ResizeObserver(() => place(false));
        observer.observe(link);
        return () => observer.disconnect();
    }, [selectedHref]);

    return (
        <nav
            aria-label={ariaLabel}
            className="relative inline-flex rounded-lg border border-gray-200 bg-white p-1 shadow-sm"
        >
            <span
                ref={pillRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 rounded-md bg-[#1a748f] opacity-0 shadow"
            />
            {items.map((item) => {
                const isSelected = item.href === selectedHref;
                const Icon = item.icon;
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        ref={(el) => {
                            if (el) linkRefs.current.set(item.href, el);
                            else linkRefs.current.delete(item.href);
                        }}
                        onClick={() => setPending({ href: item.href, from: pathname })}
                        aria-current={item.href === activeHref ? "page" : undefined}
                        className={`relative z-10 inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors duration-300 motion-reduce:transition-none ${
                            isSelected ? "text-white" : "text-gray-600 hover:text-gray-900"
                        }`}
                    >
                        {Icon && <Icon className="size-4" />}
                        {item.label}
                    </Link>
                );
            })}
        </nav>
    );
}
