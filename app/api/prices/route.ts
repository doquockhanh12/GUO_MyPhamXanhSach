import { getPriceSnapshot } from "@/lib/odoo-prices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { catalogue, status } = await getPriceSnapshot();
  // Only published storefront attributes, never raw Odoo records or credentials.
  const prices = catalogue.flatMap(product => product.variants.map(
    ({id, price, originalPrice, status}) => ({id, price, originalPrice, status})
  ));
  const {source, synced, stockReadable, stockStateReadable, stockSynced, total, checkedAt} = status;
  return Response.json({source, synced, stockReadable, stockStateReadable, stockSynced, total, checkedAt, prices}, {
    headers: { "Cache-Control": "no-store" },
  });
}
