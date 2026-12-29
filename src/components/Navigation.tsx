"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  ["/account", "Account"],
  ["/tools", "Tools"],
  ["/docs", "Docs"],
] as const;

export function Navigation() {
  const path = usePathname();
  // Approvals and jobs are reached from the account page.
  const current = /^\/(approvals|jobs)\//.test(path) ? "/account" : path;
  return (
    <nav aria-label="Main navigation" className="site-nav">
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          className={current === href ? "active" : ""}
          aria-current={path === href ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
