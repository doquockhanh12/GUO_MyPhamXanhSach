export type Variant = {
  id: string;
  name: string;
  price: number;
  originalPrice: number | null;
  status: 'Còn hàng' | 'Hết hàng' | 'Cần kiểm tra';
  image: string;
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  images: string[];
  variants: Variant[];
};

export type CartLine = {
  product: Product;
  variant: Variant;
  quantity: number;
};
