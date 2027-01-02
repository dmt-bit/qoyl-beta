import { redirect } from "next/navigation";

// qoyl.live leads with Style Match. The live redirect is in next.config.mjs
// (it keeps query strings and runs before the page renders); this is the
// fallback if that rule is ever removed. The previous home page (hero
// collage, search strip, events strip, footer section) is in git history.
export default function Home() {
  redirect("/style-match");
}
