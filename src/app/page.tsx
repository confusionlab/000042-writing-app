import { getAppServiceStatus } from "@/lib/service-status";
import { LandingPage } from "@/components/marketing/landing-page";

export default function HomePage() {
  return <LandingPage clerkEnabled={getAppServiceStatus().clerk} />;
}
