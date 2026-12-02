import { TravelFooter, TravelHeader } from "@/components/travel-shell";
import CabBooking from "@/components/cab-booking";
import { cabsConfig } from "@/lib/providers/tripjack-cabs";
import { canonicalUrl, privatePageMetadata } from "@/lib/seo";
import "@/app/cab-booking.css";

export const dynamic = "force-dynamic";
export const metadata = {...privatePageMetadata("Cabs & airport transfers"), alternates: {canonical: canonicalUrl("/cabs")}};

export default function CabsPage() {
  return <><TravelHeader active="cabs" mobileTitle="Cabs" mobileSubtitle="Airport transfers, outstation and local"/><CabBooking available={Boolean(cabsConfig())}/><TravelFooter/></>;
}
