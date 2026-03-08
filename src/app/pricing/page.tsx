import { getAppServiceStatus } from "@/lib/service-status";
import { PricingPage } from "@/components/marketing/pricing-page";

export default function PricingRoute() {
  return <PricingPage clerkEnabled={getAppServiceStatus().clerk} />;
}
