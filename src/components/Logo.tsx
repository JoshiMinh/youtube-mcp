import { logos, googleG, type LogoName } from "./brand-logos";

export type { LogoName } from "./brand-logos";

export function Logo({ name, size = 20 }: { name: LogoName; size?: number }) {
  if (name === "google")
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
        {googleG.map(([fill, path]) => (
          <path key={fill} fill={fill} d={path} />
        ))}
      </svg>
    );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={logos[name].color}
      fillRule="evenodd"
      aria-hidden="true"
    >
      {/* The YouTube mark's triangle is a cut-out; this makes it white. */}
      {name === "youtube" && (
        <path d="M8 7h9v10H8z" fill="#fff" stroke="none" />
      )}
      <path d={logos[name].path} />
    </svg>
  );
}
