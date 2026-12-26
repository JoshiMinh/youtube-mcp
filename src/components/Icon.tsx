// Interface icons from Lucide. Brand marks live in Logo.tsx.
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
  Check,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  LayoutGrid,
  Link,
  ListVideo,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipForward,
  ThumbsUp,
  Wrench,
  type LucideIcon,
} from "lucide-react";

const icons = {
  arrow: ArrowRight,
  book: BookOpen,
  chart: ChartNoAxesColumn,
  check: Check,
  clock: Clock,
  comment: MessageSquare,
  copy: Copy,
  external: ExternalLink,
  grid: LayoutGrid,
  key: KeyRound,
  like: ThumbsUp,
  link: Link,
  list: ListVideo,
  next: SkipForward,
  pause: Pause,
  play: Play,
  plus: Plus,
  replay: RotateCcw,
  search: Search,
  shield: ShieldCheck,
  tools: Wrench,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

// Transport controls read better solid, as on YouTube.
const solid = new Set<IconName>(["play", "pause", "next"]);

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const Glyph = icons[name];
  return (
    <Glyph
      size={size}
      strokeWidth={1.75}
      fill={solid.has(name) ? "currentColor" : "none"}
      aria-hidden="true"
    />
  );
}
