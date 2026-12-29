import {rewardWorkbook} from "@/lib/leaf-export";
import { odooApi } from "@/lib/odoo";
import { getPriceSnapshot } from "@/lib/odoo-prices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function leafPolicy(excel=false) {
  const headers = { "Cache-Control": "no-store" };
  const unavailable = () => Response.json({policy: null}, {status: 503, headers});
  try {
    const api = odooApi(process.env.ODOO_PRICES_API_KEY?.trim() || undefined);
    if (!api) return unavailable();
    const levels = [1, 2, 3, 4];
    const fields = ["x_guo_leaf_unit", "x_guo_leaf_min", "x_guo_leaf_days",
      ...levels.flatMap(i => ["x_guo_cost_" + i, "x_guo_value_" + i])];
    const res = await fetch(new URL("/json/2/res.company/search_read", api.site), {
      method: "POST", headers: api.headers, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(6500),
      body: JSON.stringify({domain: [["x_guo_leaf_unit", ">", 0]], fields, limit: 2})
    });
    if (!res.ok) return unavailable();
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length !== 1) return unavailable();
    const row = rows[0] as Record<string, number>;
    if (!fields.every(k => Number.isSafeInteger(row[k]) && row[k] >= (k === "x_guo_leaf_min" ? 0 : 1))) {
      return unavailable();
    }
    const rewards = levels.map(i => [row["x_guo_cost_" + i], row["x_guo_value_" + i]]);
    if (row.x_guo_leaf_days > 365 || rewards.some(([cost, value], i) => i > 0 &&
        (cost <= rewards[i - 1][0] || value <= rewards[i - 1][1]))) return unavailable();
    const policy = {unit: row.x_guo_leaf_unit, minimum: row.x_guo_leaf_min,
      days: row.x_guo_leaf_days, rewards};
    if(excel)return new Response(rewardWorkbook(policy),{headers:{...headers,
      "Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":'attachment; filename="GUO-La-Voucher.xlsx"',"X-Content-Type-Options":"nosniff"}});
    return Response.json({policy}, {headers});
  } catch {
    return unavailable();
  }
}

export async function GET(request: Request) {
  if (request?.url && new URL(request.url).searchParams.get("view") === "leaves") return leafPolicy(new URL(request.url).searchParams.get("format")==="xlsx");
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
