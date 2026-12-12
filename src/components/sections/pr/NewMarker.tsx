import { Badge } from "@/components/ui/badge";

// The word "New" on an item that came after my previous visit, from somebody else. Text first:
// the colour (the `label-new` role) only backs it up. `label-new` is the role design.md defines for
// "New", so this is no reuse (T103 audit, 2026-12-12).
export function NewMarker() {
  return (
    <Badge variant="label-new" data-new-marker="">
      New
    </Badge>
  );
}
