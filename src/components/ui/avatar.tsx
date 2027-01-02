import { avatarOf, type AvatarColour } from "@/lib/pr/avatar";
import { cn } from "@/lib/utils";

// Written out in full so Tailwind sees every class name.
const FILL: Record<AvatarColour, string> = {
  1: "bg-avatar-1",
  2: "bg-avatar-2",
  3: "bg-avatar-3",
  4: "bg-avatar-4",
  5: "bg-avatar-5",
};

// A small circle with the first letter of a login on a pastel. Decorative: the login is always written
// next to it as text, so it is hidden from assistive technology. Near-black text on a pastel fill.
// `cn` only joins class names, so the size is chosen here rather than overridden by a caller.
const SIZE = { xs: "size-5", sm: "size-6", md: "size-7" } as const;

function Avatar({
  login,
  size = "md",
  className,
}: {
  login: string;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const { initial, index } = avatarOf(login);
  return (
    <span
      data-slot="avatar"
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-pill text-xs leading-none font-medium text-on-pastel",
        SIZE[size],
        FILL[index],
        className,
      )}
    >
      {initial}
    </span>
  );
}

export { Avatar };
