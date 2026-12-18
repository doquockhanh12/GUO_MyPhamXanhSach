import LiveShop from "@/components/LiveShop";
import { getPriceSnapshot } from "@/lib/odoo-prices";

export const dynamic = "force-dynamic";

function customerPortalOrigin() {
  const fallback = "https://edu-uit-crm-guo-ec213.odoo.com";
  const configured = process.env.ODOO_URL?.trim();
  if (!configured || !URL.canParse(configured)) return fallback;
  const site = new URL(configured);
  // Only send the public HTTPS origin to the client, never a path, token or credentials.
  if (site.protocol !== "https:" || site.username || site.password) return fallback;
  return site.origin;
}

export default async function Page() {
  const {catalogue, status} = await getPriceSnapshot();
  return <LiveShop initial={catalogue} enabled={status.checkedAt !== null} portalOrigin={customerPortalOrigin()} />;
}
