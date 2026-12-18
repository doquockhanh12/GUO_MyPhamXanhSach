import Shop from "@/components/Shop";
import { CartProvider } from "@/components/Cart";
import { getCatalog } from "@/lib/odoo-prices";

export const dynamic = "force-dynamic";

export default async function Page() {
  const catalogue = await getCatalog();
  return (
    <CartProvider catalogue={catalogue}>
      <Shop catalogue={catalogue} />
    </CartProvider>
  );
}
