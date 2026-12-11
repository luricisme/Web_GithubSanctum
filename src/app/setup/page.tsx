import { redirect } from "next/navigation";
import { SETUP_SECTIONS } from "@/lib/settings/sections";

// One Setup page with sections (decision D10): it opens on the first section in the navigation.
export default function SetupIndex() {
  redirect(SETUP_SECTIONS[0].href);
}
