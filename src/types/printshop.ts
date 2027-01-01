export type ProductCategory =
  | 'Mugs'
  | 'Apparel'
  | 'Textile & Caps'
  | 'Desk & Gifts'
  | 'Awards & Decor'
  | 'Custom';

export interface PriceTier {
  minQty: number;
  maxQty?: number | null;
  unitPrice: number;
  label?: string;
}

export type MasterSectionId =
  | 'mugs_drinkware'
  | 'apparel_caps'
  | 'accessories_textiles'
  | 'cardboard_ceramics_metal'
  | 'glass_plaques';

export interface MasterCostAssumptions {
  inkPerUnit: number;
  paperPerUnit: number;
  elecPerUnit: number;
  laborPerUnit: number;
  packPerUnit: number;
  drinkwareBuffer: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  category: ProductCategory;
  unitLabel: string;
  cost: number;
  blankCost?: number;
  defaultQty: number;
  manualPrice: number | null;
  priceTiers?: PriceTier[];
  masterSection?: MasterSectionId;
  directRetail?: number;
  directMinFloor?: number;
  resellerBuy1_9?: number;
  resellerBuy10_50?: number;
  resellerBuy51Plus?: number;
  resellerMinFloor?: number;
  mandatoryMsrp?: number;
  stockQty: number;
  lowStockThreshold: number;
  soldCount: number;
  isCustom?: boolean;
}

export interface CustomerDetails {
  name: string;
  contact: string;
  orderDate: string;
  dueDate: string;
  deliveryMethod: 'Pickup (Cebu Studio)' | 'Lalamove / Maxim' | 'GrabExpress' | 'LBC / J&T Nationwide';
  notes: string;
}

export type PricingCustomerType = 'direct' | 'reseller';

export interface PricingSettings {
  customerType?: PricingCustomerType;
  useMsrpRetail?: boolean;
  retailMarkup: number;
  bulkMarkup: number;
  bulkThreshold: number;
  bulkDiscount10?: number;
  bulkDiscount50?: number;
  layoutFee: number;
  downpaymentPercent: number;
  rushEnabled: boolean;
  rushPercent: number;
  includePaymentInCopy: boolean;
}

export interface ComputedLineItem {
  item: CatalogItem;
  qty: number;
  isBulk: boolean;
  isManualPrice: boolean;
  tierLabel?: string;
  discountApplied?: string;
  unitPrice: number;
  lineCost: number;
  lineSubtotal: number;
  lineProfit: number;
}

export interface ChartBreakdownLine {
  id: string;
  name: string;
  cost: number;
  profit: number;
  total: number;
}

export interface QuoteTotals {
  lines: ComputedLineItem[];
  chartLines: ChartBreakdownLine[];
  itemCount: number;
  totalUnits: number;
  itemsSubtotal: number;
  layoutFee: number;
  subtotalBeforeRush: number;
  rushFeeAmount: number;
  grandTotal: number;
  requiredDownpayment: number;
  balanceDue: number;
  totalCost: number;
  netProfit: number;
  profitMarginPercent: number;
}

export type OrderStatus =
  | 'Quoted (Pending DP)'
  | '50% DP Paid — In Production'
  | 'Fully Paid — In Production'
  | 'Ready for Pickup / Delivery'
  | 'Fully Paid — Completed'
  | 'Cancelled';

export interface SavedOrder {
  id: string;
  invoiceNumber: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customer: CustomerDetails;
  quantities: Record<string, number>;
  stockDeducted?: Record<string, number>;
  catalogSnapshot: CatalogItem[];
  pricing: PricingSettings;
  totals: QuoteTotals;
  dpPaidAmount: number;
  downpaymentPaid?: number;
  deliveryPaidAmount?: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ShopProfile {
  businessName: string;
  subBrand: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  accountName: string;
  gcashNumber: string;
  mayaNumber: string;
  leadTimeNote: string;
  invoicePrefix: string;
  customLogoDataUrl: string | null;
  customBannerDataUrl?: string | null;
}

export type ActiveTab =
  | 'calculator'
  | 'invoice'
  | 'orders'
  | 'inventory'
  | 'supplies'
  | 'master'
  | 'budget'
  | 'settings';

export type SupplyCategory =
  | 'Printer Ink'
  | 'Sublimation Paper'
  | 'Thermal Tape & Press Tools'
  | 'Blank Stock (Cartons / Packs)'
  | 'Packaging & Shipping'
  | 'Cleaning & Maintenance';

export type SupplyPackageType =
  | 'Bottle'
  | 'Pack'
  | 'Ream'
  | 'Pad'
  | 'Carton / Box'
  | 'Roll'
  | 'Set'
  | 'Piece';

export type SupplyInnerUnit =
  | 'ml'
  | 'sheets'
  | 'pcs'
  | 'meters'
  | 'rolls'
  | 'grams';

export type SupplyStatus =
  | 'In Stock (Sealed)'
  | 'In Use (Opened)'
  | 'Low — Buy Soon'
  | 'Finished / Empty';

export interface SupplyItem {
  id: string;
  itemName: string;
  category: SupplyCategory;
  variantColor: string;
  specSize: string;
  packageType: SupplyPackageType;
  packCount: number;
  unitsPerPack: number;
  innerUnit: SupplyInnerUnit;
  remainingUnits: number;
  costPerPack: number;
  supplier: string;
  purchaseDate: string;
  openedDate: string;
  finishedDate: string;
  status: SupplyStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuickOrderInput {
  invoiceNumber?: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customer: CustomerDetails;
  catalogItemId: string; // '' for custom job/item
  customItemName: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  layoutFee: number;
  downpaymentPaid: number;
  deliveryPaidAmount: number;
  status: OrderStatus;
}

export interface OrderDetailsPatch {
  invoiceNumber: string;
  documentType: 'Quotation' | 'Sales Invoice';
  customer: CustomerDetails;
  downpaymentPaid: number;
  deliveryPaidAmount: number;
  status: OrderStatus;
}

export type ExpenseCategory =
  | 'Blank Stock'
  | 'Supplies & Paper'
  | 'Printer Ink'
  | 'Packaging & Boxes'
  | 'Utilities & Rent'
  | 'Delivery & Shipping'
  | 'Equipment & Maintenance'
  | 'Owner Salary'
  | 'Marketing & Misc';

export type ExpensePaymentMethod = 'GCash' | 'Maya' | 'Cash' | 'Bank Transfer';

export type SalaryCadence = 'weekly' | 'semi_monthly' | 'monthly';

export interface ExpenseItem {
  id: string;
  date: string;
  receiptRef: string;
  description: string;
  category: ExpenseCategory;
  paymentMethod: ExpensePaymentMethod;
  amount: number;
  supplier: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}
