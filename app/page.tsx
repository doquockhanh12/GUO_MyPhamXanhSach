import LiveShop from "@/components/LiveShop";
import { getPriceSnapshot } from "@/lib/odoo-prices";

export const dynamic = "force-dynamic";

export default async function Page() {
  const {catalogue, status} = await getPriceSnapshot();
  return <LiveShop initial={catalogue} enabled={status.checkedAt !== null} />;
}
