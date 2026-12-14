import { HomeGate } from "@/components/workspace/home-gate";
import { getAppServiceStatus } from "@/lib/service-status";

export default function HomePage() {
  return <HomeGate serviceStatus={getAppServiceStatus()} />;
}
