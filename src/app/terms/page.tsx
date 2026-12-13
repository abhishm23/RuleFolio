import type { Metadata } from "next";
import { TermsClient } from "./TermsClient";

export const metadata: Metadata = {
  title: "Open-Source Terms, MIT License & Browser-Local Privacy",
  description:
    "RuleFolio MIT open-source terms, 100% browser-local privacy guarantee, ₹0-liability notice, non-affiliation disclosures, and direct maintainer contact.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
  return <TermsClient />;
}
