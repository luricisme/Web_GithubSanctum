import { Badge } from "@/components/ui/badge";

// The word "New" on an item that came after my previous visit, from somebody else. Text first:
// the colour (the `label-new` role) only backs it up.
export function NewMarker() {
  return (
    <Badge variant="label-new" data-new-marker="">
      New
    </Badge>
  );
}
