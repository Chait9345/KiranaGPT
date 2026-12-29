import { ShopAssistantChat } from "@/components/features/ShopAssistantChat";
import { pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("nav.ask");

export default function AssistantPage() {
  return <ShopAssistantChat />;
}
