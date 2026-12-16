import { redirect } from "next/navigation";

// FilmRoom opens on the board itself (the group picker that used to be here is gone; groups are in the menu).
export default function Home() {
  redirect("/timeline");
}
