"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";
const links: [string, IconName, string][] = [
  ["/dashboard", "grid", "Overview"],
  ["/connect", "link", "Connect"],
  ["/credentials", "key", "Credentials"],
  ["/usage", "chart", "Usage"],
  ["/tools", "tools", "Tools"],
  ["/docs", "book", "Docs"],
];
export function Navigation() {
  const path = usePathname();
  return (
    <nav aria-label="Main navigation" className="side-nav">
      {links.map(([href, icon, label]) => (
        <Link
          key={href}
          href={href}
          className={path === href ? "active" : ""}
          aria-current={path === href ? "page" : undefined}
        >
          <Icon name={icon} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
