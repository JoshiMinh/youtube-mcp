"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
const links = [
  ["/dashboard", "grid", "Overview"],
  ["/connect", "link", "Connect an assistant"],
  ["/credentials", "key", "API credentials"],
  ["/usage", "chart", "Usage"],
  ["/tools", "tools", "Tool directory"],
  ["/docs", "book", "Documentation"],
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
