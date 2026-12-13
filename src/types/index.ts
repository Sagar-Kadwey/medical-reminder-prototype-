// Medical Reminder — Firebase Edition (v2.0.0)
export type Language = 'en' | 'hi';

export type NavSection =
  | 'dashboard'
  | 'customers'
  | 'refills'
  | 'orders'
  | 'stock'
  | 'returns'
  | 'analytics'
  | 'import'
  | 'settings'
  | 'legal';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  provider: 'password' | 'google';
}

export interface StoreProfile {
  id: string;
  ownerUid: string;
  name: string;
  phone: string;
  address: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreSettings {
  id: string;
  storeId: string;
  reminderLeadDays: number;
  expiringSoonDays: number;
  expiringDays: number;
  whatsappRefillTemplate: string;
  whatsappOrderReadyTemplate: string;
  language: Language;
  updatedAt: string;
}

export interface Customer {
  id: string;
  storeId: string;
  fullName: string;
  phone: string;
  whatsappNumber: string;
  reminderConsent: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  lastPurchase?: {
    medicineName: string;
    purchaseDate: string;
  } | null;
  nextRefillDate?: string | null;
}

export type ReminderStatus = 'due' | 'reminded' | 'purchased';

export interface Purchase {
  id: string;
  storeId?: string;
  customerId: string;
  medicineName: string;
  quantity: number;
  purchaseDate: string;
  daysOfSupply: number;
  refillDate: string;
  reminderStatus: ReminderStatus;
  remindedAt: string | null;
  purchasedAt: string | null;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
  customerName?: string;
  customerPhone?: string;
  whatsappNumber?: string;
  reminderConsent?: boolean;
  daysUntilRefill?: number;
  isWithinLeadWindow?: boolean;
  isOverdue?: boolean;
}

export type OrderStatus = 'new' | 'confirmed' | 'ready' | 'delivered' | 'cancelled';

export interface OrderItem {
  medicineName: string;
  quantity: number;
}

export interface Order {
  id: string;
  storeId?: string;
  customerId: string;
  items: OrderItem[];
  notes: string;
  status: OrderStatus;
  prescriptionFileId: string | null;
  createdAt: string;
  updatedAt?: string;
  customerName?: string;
  customerPhone?: string;
  whatsappNumber?: string;
  reminderConsent?: boolean;
}

export type BatchStatus = 'active' | 'return_to_distributor' | 'returned' | 'discarded';
export type ExpiryCategory = 'expired' | 'expiring_soon' | 'expiring' | 'safe';

export interface Batch {
  id: string;
  storeId: string;
  medicineId: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  status: BatchStatus;
  returnReason: string;
  returnedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
  expiryCategory?: ExpiryCategory;
  daysUntilExpiry?: number;
}

export interface Medicine {
  id: string;
  storeId: string;
  name: string;
  barcode: string;
  minStockQty: number;
  unitPrice: number;
  activeStock: number;
  isLowStock: boolean;
  batches: Batch[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ReturnBatchItem {
  id: string;
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  status: BatchStatus;
  returnReason: string;
  returnedAt: string | null;
  updatedAt: string;
  expiryCategory?: ExpiryCategory;
  daysUntilExpiry?: number;
}

export interface DashboardData {
  summary: {
    totalCustomers: number;
    totalMedicines?: number;
    refillsDue: number;
    pendingOrders: number;
    expiringBatches: number;
    lowStockMedicines: number;
  };
  upcomingRefills: Purchase[];
  recentOrders: Order[];
  expiringBatches: Array<
    Batch & {
      medicineName: string;
      unitPrice: number;
      expiryCategory: ExpiryCategory;
      daysUntilExpiry: number;
    }
  >;
  lowStockAlerts: Array<{
    id: string;
    name: string;
    barcode: string;
    availableQty: number;
    minStockQty: number;
    deficit: number;
    stockStatus: 'out_of_stock' | 'low_stock';
  }>;
  analytics: {
    ordersPerWeek: Array<{ week: string; orders: number; delivered: number }>;
    refillConversion: {
      due: number;
      reminded: number;
      purchased: number;
      conversionRate: number;
    };
    stockValueNearExpiry: Array<{ bucket: string; value: number; key: string }>;
  };
}
