import type { Metadata } from "next";

import AtelierExperience from "../atelier/AtelierExperience";

export const metadata: Metadata = {
  title: "LUVI — sunset beach study",
  description: "An interactive low-poly 3D material study.",
};

export default function PlayPage() {
  return <AtelierExperience />;
}
