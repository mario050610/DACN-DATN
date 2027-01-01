import {lifecycle,LifecycleError,type LifecycleState} from "./lifecycleApi";
import {stampOrderChanges, type OrderEvent} from './orderEvents';
import { encodeStoredDemoState, decodeStoredDemoState } from './demoStateStorage';
import { seedDailyHistory, advanceDemoSales, addOrdersToHistory, type SalesSimulation } from './demoSalesSimulation';
import catalogue from "./data/catalogue.json";
import { authApi, type Account } from "./services/authApi";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback, type Dispatch, type SetStateAction } from "react";
import { demoForecastApi } from "./services/forecastApi";
import { campaignIsOrderable, effectiveNow, evaluateCampaignOutcome, remainingDays } from "./services/businessRules";

export type DemoRole = "customer" | "seller" | "admin" | "partner";
export type CampaignStatus = "Bản nháp" | "Chờ duyệt" | "Bị từ chối" | "Đã lên lịch" | "Đang hoạt động" | "Thành công" | "Không đạt MOQ" | "Đã hủy";

export type StoreProduct = {
  franchise?: string;
  id: number;
  sellerId: string;
  name: string;
  category: string;
  price: number;
  image: string;
  description: string;
  manufacturingDays: number;
  status: "Bản nháp" | "Đang bán";
};

export type StoreCampaign = {
  events?: {status:string;at:string}[];
  id: string;
  sellerId: string;
  productId: number;
  name: string;
  description: string;
  status: CampaignStatus;
  rejectionReason?: string;
  startDate: string;
  endDate: string;
  moq: number;
  target: number;
  currentOrders: number;
  price: number;
  dailyObservations?: { date: string; quantity: number }[];
  salesSimulation?: SalesSimulation;
};

export type CartItem = {
  productId: number;
  campaignId: string;
  variant: string;
  quantity: number;
  unitPrice: number;
};

export type StoreOrder = {
  shippingContact?:{name:string;phone:string;address:string};
  receivedAt?:string;
  events?: OrderEvent[];
  discount?: number;
  id: string;
  customerId: string;
  sellerId: string;
  campaignId: string;
  productId: number;
  quantity: number;
  unitPrice: number;
  total: number;
  variant: string;
  createdAt: string;
  orderStatus: "Chờ kết quả chiến dịch" | "Đang sản xuất" | "Đang vận chuyển" | "Đã giao" | "Đã hủy" | "Đang hoàn tiền" | "Đã hoàn tiền";
  paymentStatus: "Chờ thanh toán" | "Đã thanh toán" | "Đang hoàn tiền" | "Đã hoàn tiền";
};

export type StoreForecast = {
  id: string;
  campaignId: string;
  createdAt: string;
  predictedDemand: number;
  lowerBound: number;
  upperBound: number;
  successProbability: number;
  modelVersion: string;
  warnings: string[];
  observedOrders: number;
  provider: "DEMO" | "ML_API";
  observedSeries: { date: string; cumulative: number }[];
  predictedSeries: { date: string; cumulative: number; lower: number; upper: number }[];
};

export type ProductionRequest = {
  createdAt?:string;
  history?: { status: string; progress: number; at: string; note?: string; previousCompletion?: string; estimatedCompletion?: string }[];
  id: string;
  campaignId: string;
  sellerId: string;
  partnerId: string;
  quantity: number;
  status: "Chờ tiếp nhận" | "Đã tiếp nhận" | "Đang sản xuất" | "Đang vận chuyển" | "Hoàn thành";
  progress: number;
  estimatedCompletion: string;
  updatedAt: string;
};

export type DemoState = {
  version: 2;
  sampleRevision?: number;
  salesSimulationEnabled?: boolean;
  demoNow: string | null;
  session: { role: DemoRole; userId: string; demo: true } | null;
  users: { id: string; role: DemoRole; name: string; email: string; notificationEmail: boolean }[];
  sellers: { id: string; name: string; verified: boolean }[];
  products: StoreProduct[];
  campaigns: StoreCampaign[];
  orders: StoreOrder[];
  payments: { id: string; orderId: string; amount: number; status: StoreOrder["paymentStatus"] }[];
  forecasts: StoreForecast[];
  productionRequests: ProductionRequest[];
  cart: CartItem[];
  checkoutGroups: { id: string; orderIds: string[]; total: number; createdAt: string }[];
};

const DAY = 86_400_000;
const ACTIVE_CAMPAIGN_END_DATE = "2027-06-30";
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const shiftDay = (days: number) => isoDay(new Date(Date.now() + days * DAY));
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`.toUpperCase();
export const getEffectiveNow = (state: Pick<DemoState, "demoNow">) => effectiveNow(state.demoNow);
export const getRemainingDays = (campaign: StoreCampaign, state: Pick<DemoState, "demoNow">) => {
  return remainingDays(campaign.endDate, state.demoNow);
};
export const isCampaignOrderable = (campaign: StoreCampaign, state: Pick<DemoState, "demoNow">) => {
  return campaignIsOrderable(campaign, state.demoNow);
};

const initialProducts: StoreProduct[] = [
  { id: 1, sellerId: "seller-aurora", name: "Bàn phím cơ Aurora K75", category: "Công nghệ", price: 1290000, image: "/products/preora-1.jpg", description: "Bàn phím cơ thiết kế tại Việt Nam.", manufacturingDays: 45, status: "Đang bán" },
  { id: 2, sellerId: "seller-auralis", name: "Tai nghe không dây Auralis One", category: "Công nghệ", price: 1890000, image: "https://images.unsplash.com/photo-1572985025058-f27aeca1b8bf?w=900&h=680&fit=crop&auto=format", description: "Tai nghe không dây cao cấp.", manufacturingDays: 40, status: "Đang bán" },
  { id: 3, sellerId: "seller-north", name: "Balo mô-đun Nomad 24L", category: "Đời sống", price: 990000, image: "https://images.unsplash.com/photo-1528921581519-52b9d779df2b?w=900&h=680&fit=crop&auto=format", description: "Balo mô-đun cho đô thị.", manufacturingDays: 35, status: "Đang bán" },
  { id: 4, sellerId: "seller-sora", name: "Đồng hồ tối giản Sora", category: "Phụ kiện", price: 1450000, image: "https://images.unsplash.com/photo-1531522897097-9085662b9e68?w=900&h=680&fit=crop&auto=format", description: "Đồng hồ tối giản.", manufacturingDays: 50, status: "Đang bán" },
  { id: 5, sellerId: "seller-may", name: "Artbook Sài Gòn Ban Mai", category: "Sách & Nghệ thuật", price: 459000, image: "https://images.unsplash.com/photo-1544947950-fa07a98d237f?w=900&h=680&fit=crop&auto=format", description: "Artbook phiên bản giới hạn.", manufacturingDays: 30, status: "Đang bán" },
  { id: 6, sellerId: "seller-lumi", name: "Áo khoác LUMI phiên bản 2026", category: "Thời trang", price: 649000, image: "/products/preora-6.jpg", description: "Áo khoác giới hạn.", manufacturingDays: 28, status: "Đang bán" },
  { id: 7, sellerId: "seller-pico", name: "Máy ảnh bỏ túi Pico", category: "Công nghệ", price: 2390000, image: "https://images.unsplash.com/photo-1630583206477-f232a811f672?w=900&h=680&fit=crop&auto=format", description: "Máy ảnh nhỏ gọn.", manufacturingDays: 60, status: "Đang bán" },
  { id: 8, sellerId: "seller-mono", name: "Bộ phụ kiện bàn làm việc Mono", category: "Đời sống", price: 790000, image: "https://images.unsplash.com/photo-1563048976-a4b782e2b083?w=900&h=680&fit=crop&auto=format", description: "Bộ phụ kiện bàn làm việc.", manufacturingDays: 25, status: "Đang bán" },
  { id: 9, sellerId: "seller-tiny", name: "Mô hình Neko Moon", category: "Sưu tầm", price: 799000, image: "https://images.unsplash.com/photo-1608889825103-eb5ed706fc64?w=900&h=680&fit=crop&auto=format", description: "Mô hình sưu tầm.", manufacturingDays: 45, status: "Đang bán" },
  { id: 10, sellerId: "seller-aurora", name: "Bộ keycap Đà Lạt Mù Sương", category: "Công nghệ", price: 690000, image: "https://images.unsplash.com/photo-1618384887929-16ec33fab9ef?w=900&h=680&fit=crop&auto=format", description: "Keycap cảm hứng Đà Lạt.", manufacturingDays: 35, status: "Đang bán" },
  { id: 11, sellerId: "seller-terra", name: "Sổ tay tái chế Terra", category: "Văn phòng phẩm", price: 219000, image: "https://images.unsplash.com/photo-1531346878377-a5be20888e57?w=900&h=680&fit=crop&auto=format", description: "Sổ tay giấy tái chế.", manufacturingDays: 20, status: "Đang bán" },
  { id: 12, sellerId: "seller-halo", name: "Đèn bàn thông minh Halo", category: "Nhà cửa", price: 1190000, image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=900&h=680&fit=crop&auto=format", description: "Đèn bàn thông minh.", manufacturingDays: 40, status: "Đang bán" },
];

const campaignSeed: Omit<StoreCampaign, "description" | "sellerId" | "productId" | "price">[] = [
  { id: "CD-2408", name: "Aurora K75 — Founders Edition", status: "Đang hoạt động", startDate: shiftDay(-8), endDate: shiftDay(18), moq: 300, target: 500, currentOrders: 184, dailyObservations: [{ date: shiftDay(-8), quantity: 24 }, { date: shiftDay(-5), quantity: 38 }, { date: shiftDay(-2), quantity: 67 }, { date: shiftDay(0), quantity: 55 }] },
  { id: "CD-2412", name: "Auralis One", status: "Thành công", startDate: shiftDay(-60), endDate: shiftDay(-25), moq: 400, target: 650, currentOrders: 426 },
  { id: "CD-2415", name: "Nomad 24L", status: "Chờ duyệt", startDate: shiftDay(2), endDate: shiftDay(32), moq: 250, target: 450, currentOrders: 0 },
  { id: "CD-2418", name: "Sora Minimal", status: "Đã lên lịch", startDate: shiftDay(10), endDate: shiftDay(40), moq: 300, target: 500, currentOrders: 0 },
  { id: "CD-2420", name: "Sài Gòn Ban Mai", status: "Thành công", startDate: shiftDay(-70), endDate: shiftDay(-35), moq: 500, target: 700, currentOrders: 526 },
  { id: "CD-2423", name: "LUMI 2026", status: "Đang hoạt động", startDate: shiftDay(-5), endDate: shiftDay(12), moq: 400, target: 600, currentOrders: 238, dailyObservations: [{ date: shiftDay(-5), quantity: 41 }, { date: shiftDay(-3), quantity: 72 }, { date: shiftDay(-1), quantity: 83 }, { date: shiftDay(0), quantity: 42 }] },
  { id: "CD-2426", name: "Pico Pocket Camera", status: "Không đạt MOQ", startDate: shiftDay(-55), endDate: shiftDay(-20), moq: 200, target: 350, currentOrders: 91 },
  { id: "CD-2430", name: "Terra Notes", status: "Bản nháp", startDate: "", endDate: "", moq: 250, target: 500, currentOrders: 0 },
  { id: "CD-2432", name: "Mono Desk Essentials", status: "Bị từ chối", startDate: shiftDay(5), endDate: shiftDay(35), moq: 220, target: 400, currentOrders: 0, rejectionReason: "Cần bổ sung kế hoạch kiểm định chất lượng." },
];

const baseState: DemoState = {
  version: 2,
  demoNow: null,
  session: null,
  users: [
    { id: "customer-demo", role: "customer", name: "Nguyễn Minh Anh", email: "minhanh@example.com", notificationEmail: true },
    { id: "seller-aurora", role: "seller", name: "Aurora Lab", email: "hello@auroralab.vn", notificationEmail: true },
    { id: "seller-auralis", role: "seller", name: "Auralis Studio", email: "seller.b@preora.demo", notificationEmail: true },
    { id: "admin-demo", role: "admin", name: "Lê Khánh", email: "admin@preora.vn", notificationEmail: true },
    { id: "partner-demo", role: "partner", name: "VietCraft Manufacturing", email: "ops@vietcraft.vn", notificationEmail: true },
  ],
  sellers: [{ id: "seller-aurora", name: "Aurora Lab", verified: true }, { id: "seller-auralis", name: "Auralis Studio", verified: true }, { id: "seller-north", name: "Northbound", verified: true }, { id: "seller-sora", name: "Sora Objects", verified: true }],
  products: initialProducts,
  campaigns: campaignSeed.map((campaign, index) => ({
    ...campaign,
    endDate: campaign.status === "Đang hoạt động" ? ACTIVE_CAMPAIGN_END_DATE : campaign.endDate,
    productId: index === 7 ? 11 : index + 1,
    sellerId: initialProducts[index === 7 ? 10 : index].sellerId,
    price: initialProducts[index === 7 ? 10 : index].price,
    description: "Chiến dịch Pre-order dùng dữ liệu nhu cầu mô phỏng để trải nghiệm PREORA.",
  })),
  orders: [
    { id: "PR-DEMO-04128", customerId: "customer-demo", sellerId: "seller-aurora", campaignId: "CD-2408", productId: 1, quantity: 1, unitPrice: 1290000, total: 1290000, variant: "Xanh Midnight", createdAt: new Date(Date.now() - 2 * DAY).toISOString(), orderStatus: "Chờ kết quả chiến dịch", paymentStatus: "Đã thanh toán" },
    { id: "PR-DEMO-03864", customerId: "customer-demo", sellerId: "seller-may", campaignId: "CD-2420", productId: 5, quantity: 1, unitPrice: 459000, total: 459000, variant: "Bìa cứng", createdAt: new Date(Date.now() - 30 * DAY).toISOString(), orderStatus: "Đang sản xuất", paymentStatus: "Đã thanh toán" },
  ],
  payments: [
    { id: "PAY-DEMO-04128", orderId: "PR-DEMO-04128", amount: 1290000, status: "Đã thanh toán" },
    { id: "PAY-DEMO-03864", orderId: "PR-DEMO-03864", amount: 459000, status: "Đã thanh toán" },
  ],
  forecasts: [],
  productionRequests: [{ id: "MFG-2420", campaignId: "CD-2420", sellerId: "seller-may", partnerId: "partner-demo", quantity: 526, status: "Đang sản xuất", progress: 62, estimatedCompletion: shiftDay(16), updatedAt: new Date().toISOString() }],
  cart: [],
  checkoutGroups: [],
};

// Sample orders are generated from campaign totals so all sample relationships agree.
// Existing browser data is preserved; use Reset demo to load this fixture.
const initialState: DemoState = (() => {
  const sample = structuredClone(baseState);
  const names: Record<string, string> = {
    "seller-aurora": "Aurora Lab", "seller-auralis": "Auralis Studio", "seller-north": "Northbound",
    "seller-sora": "Sora Objects", "seller-may": "Mây Studio", "seller-lumi": "LUMI Wear",
    "seller-pico": "Pico Lab", "seller-mono": "Mono Works", "seller-tiny": "Tiny Planet",
    "seller-terra": "Terra Paper", "seller-halo": "Halo Living",
  };
  sample.users = sample.users.map((user) => ({ ...user, email: user.id === "customer-demo" ? "customer@preora.demo" : user.id === "seller-aurora" ? "seller@preora.demo" : user.id === "admin-demo" ? "admin@preora.demo" : user.id === "partner-demo" ? "partner@preora.demo" : user.email }));
  for (const [id, name] of Object.entries(names)) {
    if (!sample.users.some((user) => user.id === id)) sample.users.push({ id, role: "seller", name, email: `${id}@preora.demo`, notificationEmail: true });
  }
  sample.sellers = Object.entries(names).map(([id, name]) => ({ id, name, verified: id !== "seller-mono" }));
  // Correct the rejected Mono campaign's product ownership.
  const mono = sample.campaigns.find((campaign) => campaign.id === "CD-2432")!;
  mono.productId = 8; mono.sellerId = "seller-mono"; mono.price = sample.products.find((product) => product.id === 8)!.price;
  sample.campaigns.push(
    { id: "CD-SAMPLE-SUCCESS", productId: 10, sellerId: "seller-aurora", name: "Keycap - SUCCESS", description: "Synthetic sample scenario: SUCCESS", status: "Thành công", startDate: shiftDay(-40), endDate: shiftDay(-5), moq: 20, target: 40, currentOrders: 24, price: 690000 },
    { id: "CD-SAMPLE-REFUND", productId: 10, sellerId: "seller-aurora", name: "Keycap - REFUND", description: "Synthetic sample scenario: REFUND", status: "Không đạt MOQ", startDate: shiftDay(-40), endDate: shiftDay(-5), moq: 20, target: 40, currentOrders: 6, price: 690000 },
    { id: "CD-SAMPLE-CANCELLED", productId: 10, sellerId: "seller-aurora", name: "Keycap - CANCELLED", description: "Synthetic sample scenario: CANCELLED", status: "Đã hủy", startDate: shiftDay(-40), endDate: shiftDay(-5), moq: 20, target: 40, currentOrders: 3, price: 690000 },
  );
  const categories: Record<string, string> = { "Công nghệ": "Công nghệ / Phụ kiện điện tử", "Đời sống": "Merchandise", "Phụ kiện": "Merchandise", "Sách & Nghệ thuật": "Merchandise", "Sưu tầm": "Collectible", "Văn phòng phẩm": "Merchandise", "Nhà cửa": "Trang trí nhà cửa" };
  sample.products = sample.products.map((product) => ({ ...product, category: categories[product.category] || product.category }));
  for (const [index, productId] of [1, 6].entries()) {
    const product = sample.products.find((item) => item.id === productId)!;
    Object.assign(product, catalogue[index]);
    const campaign = sample.campaigns.find((item) => item.productId === productId)!;
    campaign.name = product.name; campaign.price = product.price; campaign.description = product.description;
  }
  // Append catalogue entries while keeping the first 200 product/campaign IDs stable.
  const activeStatus = sample.campaigns[0].status;
  for (const [index, entry] of catalogue.slice(2).entries()) {
    const base = sample.products[index % 12];
    const id = 1000 + index;
    const product: StoreProduct = { ...base, ...entry, id, description: `${entry.name}. Sản phẩm và chiến dịch mẫu để trải nghiệm PREORA.`, status: "Đang bán" };
    sample.products.push(product);
    const elapsed = 3 + index % 18;
    const quantity = Math.max((elapsed + 1) * 2, Math.round((40 + (index * 37) % 210) * (.55 + elapsed / 16)));
    sample.campaigns.push({ id: `CD-LIVE-${String(index + 1).padStart(3, "0")}`, productId: id, sellerId: product.sellerId, name: product.name, description: product.description, status: activeStatus, startDate: shiftDay(-elapsed), endDate: ACTIVE_CAMPAIGN_END_DATE, moq: 100 + index % 5 * 50, target: 500, currentOrders: quantity, price: product.price, dailyObservations: [{ date: shiftDay(-elapsed), quantity: Math.floor(quantity / 3) }, { date: shiftDay(-1), quantity: quantity - Math.floor(quantity / 3) }] });
  }
  for (let index = 1; index <= 100; index++) sample.users.push({ id: `customer-sample-${index}`, role: "customer", name: `Khách trải nghiệm ${index}`, email: `customer.sample.${index}@preora.demo`, notificationEmail: false });
  const personalCampaigns = new Set(["CD-2408", "CD-2420", "CD-2412", "CD-2426", "CD-SAMPLE-SUCCESS"]);
  let customerIndex = 0;
  sample.sampleRevision = 13;
  sample.salesSimulationEnabled = true;
  const anchorDate = isoDay(new Date());
  for (const campaign of sample.campaigns) {
    if (campaign.status === "Đang hoạt động" && campaign.startDate && campaign.startDate <= anchorDate) {
      const activeDays = Math.floor((Date.parse(`${anchorDate}T00:00:00Z`) - Date.parse(`${campaign.startDate}T00:00:00Z`)) / DAY) + 1;
      campaign.currentOrders = Math.max(campaign.currentOrders, activeDays * 15);
    }
    const through = campaign.endDate && campaign.endDate < anchorDate ? campaign.endDate : anchorDate;
    if (campaign.currentOrders > 0 && campaign.startDate && campaign.startDate <= through) campaign.dailyObservations = seedDailyHistory(campaign.id, campaign.startDate, through, campaign.currentOrders, campaign.status === "Đang hoạt động" ? 10 : 1);
    if (campaign.status === 'Đang hoạt động' || campaign.status === 'Đã lên lịch') {
      const elapsed = Math.max(1, Math.floor((Date.parse(anchorDate)-Date.parse(campaign.startDate))/DAY)+1);
      campaign.salesSimulation = {anchorDate,lastDate:anchorDate,dailyRate:campaign.currentOrders ? Math.max(1,campaign.currentOrders/elapsed) : Math.max(2,Math.round(campaign.moq/30))};
    }
  }
  sample.orders = [];
  sample.payments = [];
  for (const campaign of sample.campaigns) {
    const observations = campaign.dailyObservations?.length ? campaign.dailyObservations : campaign.currentOrders ? [{ date: campaign.startDate, quantity: campaign.currentOrders }] : [];
    for (const [index, observation] of observations.entries()) {
      let remaining = observation.quantity;
      let batch = 0;
      while (remaining > 0) {
        const quantity = Math.min(remaining, 99);
        const id = `PR-SAMPLE-${campaign.id}-${index}-${batch++}`;
        const refunded = campaign.status === "Đã hủy";
        const refunding = campaign.status === "Không đạt MOQ";
        const production = sample.productionRequests.find((request) => request.campaignId === campaign.id);
        const orderStatus: StoreOrder["orderStatus"] = refunded ? "Đã hoàn tiền" : refunding ? "Đang hoàn tiền" : production ? "Đang sản xuất" : "Chờ kết quả chiến dịch";
        const paymentStatus: StoreOrder["paymentStatus"] = refunded ? "Đã hoàn tiền" : refunding ? "Đang hoàn tiền" : "Đã thanh toán";
        sample.orders.push({ id, customerId: personalCampaigns.has(campaign.id) && index === 0 && batch === 1 ? "customer-demo" : `customer-sample-${customerIndex++ % 100 + 1}`, sellerId: campaign.sellerId, campaignId: campaign.id, productId: campaign.productId, quantity, unitPrice: campaign.price, total: quantity * campaign.price, variant: "Phiên bản mẫu", createdAt: `${observation.date}T00:00:00.000Z`, orderStatus, paymentStatus });
        sample.payments.push({ id: `PAY-${id}`, orderId: id, amount: quantity * campaign.price, status: paymentStatus });
        remaining -= quantity;
      }
    }
  }
  return sample;
})();

type StoreValue = {
  syncDelayed:boolean; serverReady:boolean;
  serverBusy:boolean;
  runLifecycle:(action:string,payload:Record<string,unknown>)=>Promise<any>;
  refreshLifecycle:()=>Promise<void>;
  state: DemoState;
  importShoppingOrders: (orders: StoreOrder[]) => void;
  setSession: (role: DemoRole | null, userId?: string) => Promise<void>;
  acceptAccount: (account: Account) => void;
  authLoading: boolean;
  persistenceError: string;
  setDemoNow: (value: string | null) => void;
  setSalesSimulationEnabled: (enabled: boolean) => void;
  syncCampaignLifecycle: () => void;
  createProduct: (input: Pick<StoreProduct, "name" | "category" | "price" | "description" | "manufacturingDays">) => Promise<StoreProduct>;
  createCampaign: (input: Omit<StoreCampaign, "id" | "sellerId" | "currentOrders" | "status">, submit: boolean) => Promise<StoreCampaign>;
  approveCampaign: (id: string) => void;
  rejectCampaign: (id: string, reason: string) => void;
  activateCampaign: (id: string) => void;
  cancelCampaign: (id: string) => void;
  requestForecast: (campaignId: string) => Promise<StoreForecast>;
  finishCampaign: (id: string) => void;
  createProductionRequest: (campaignId: string) => void;
  changeProductionPlan: (id:string,date:string,reason:string)=>Promise<void>;
  updateProduction: (id: string, progress: number, status: ProductionRequest["status"]) => void;
  completeRefund: (orderId: string) => void;
  setSellerVerification:(id:string,verified:boolean)=>void;
  updateProfile: (name: string, email: string, notificationEmail: boolean) => void;
  resetDemo: () => void;
};

const DemoContext = createContext<StoreValue | null>(null);
const STORAGE_KEY = "preora-demo-state-v2";
const LEGACY_KEY = "preora-demo-state-v1";
function migrateState(raw: unknown): DemoState {
  if (!raw || typeof raw !== "object") return initialState;
  const old = raw as Partial<DemoState> & { version?: number };
  if (old.sampleRevision !== initialState.sampleRevision) {
    const fixtureIds = new Set(initialState.campaigns.map((item) => item.id));
    const protectedCampaignIds = new Set((old.productionRequests || []).filter(r=>r.id!=="MFG-2420").map(r=>r.campaignId));
    const userOrders = (old.orders || []).filter((item) => protectedCampaignIds.has(item.campaignId) || (!item.id.startsWith("PR-SAMPLE-") && !item.id.startsWith("PR-SIM-") && !["PR-DEMO-04128", "PR-DEMO-03864"].includes(item.id)));
    const sampleProducts = new Set(initialState.products.map((item) => item.id));
    const sampleUsers = new Set(initialState.users.map((item) => item.id));
    const orderIds = new Set(userOrders.map((item) => item.id));
    const seedOrders = initialState.orders.filter(o=>!protectedCampaignIds.has(o.campaignId));
    const seedOrderIds = new Set(seedOrders.map(o=>o.id));
    const rebuiltCampaignIds = new Set<string>();
    const campaigns = [...initialState.campaigns, ...(old.campaigns || []).filter(item => !fixtureIds.has(item.id))].map(campaign => {
      if(protectedCampaignIds.has(campaign.id))return (old.campaigns || []).find(c=>c.id===campaign.id) || campaign;
      if(!fixtureIds.has(campaign.id))return campaign;
      const purchases=userOrders.filter(order=>order.campaignId===campaign.id);
      const firstPurchase=purchases.reduce((first,o)=>o.createdAt.slice(0,10)<first?o.createdAt.slice(0,10):first,campaign.startDate);
      if(firstPurchase<campaign.startDate){
        const through=campaign.dailyObservations?.at(-1)?.date || campaign.salesSimulation?.anchorDate || campaign.endDate;
        const days=Math.floor((Date.parse(`${through}T00:00:00Z`)-Date.parse(`${firstPurchase}T00:00:00Z`))/DAY)+1;
        const minimumPerDay=campaign.status==='Đang hoạt động'?10:1;
        const baseOrders=campaign.status==='Đang hoạt động'?Math.max(campaign.currentOrders,days*15):campaign.currentOrders;
        campaign={...campaign,startDate:firstPurchase,currentOrders:baseOrders,dailyObservations:seedDailyHistory(campaign.id,firstPurchase,through,baseOrders,minimumPerDay)};
        rebuiltCampaignIds.add(campaign.id);
      }
      return addOrdersToHistory(campaign,purchases);
    });
    const rebuiltSeedOrders: StoreOrder[] = [];
    for (const campaign of campaigns.filter(item=>rebuiltCampaignIds.has(item.id))) {
      const purchases=userOrders.filter(order=>order.campaignId===campaign.id);
      const purchasedByDate=new Map<string,number>();
      for(const order of purchases){const date=order.createdAt.slice(0,10);purchasedByDate.set(date,(purchasedByDate.get(date)||0)+order.quantity);}
      const template=seedOrders.find(order=>order.campaignId===campaign.id)||{
        id:'',customerId:'customer-sample-1',sellerId:campaign.sellerId,campaignId:campaign.id,productId:campaign.productId,
        quantity:1,unitPrice:campaign.price,total:campaign.price,variant:'Phiên bản mẫu',createdAt:'',
        orderStatus:'Chờ kết quả chiến dịch' as const,paymentStatus:'Đã thanh toán' as const,
      };
      for(const observation of campaign.dailyObservations||[]){
        let remaining=observation.quantity-(purchasedByDate.get(observation.date)||0);
        for(let batch=0;remaining>0;batch++){
          const quantity=Math.min(remaining,99),id=`PR-SAMPLE-${campaign.id}-MIG-${observation.date}-${batch}`;
          rebuiltSeedOrders.push({...template,id,customerId:`customer-sample-${(rebuiltSeedOrders.length%100)+1}`,quantity,unitPrice:campaign.price,total:quantity*campaign.price,createdAt:`${observation.date}T00:00:00.000Z`});
          remaining-=quantity;
        }
      }
    }
    const migratedSeedOrders=[...seedOrders.filter(order=>!rebuiltCampaignIds.has(order.campaignId)),...rebuiltSeedOrders];
    const rebuiltOrderIds=new Set(seedOrders.filter(order=>rebuiltCampaignIds.has(order.campaignId)).map(order=>order.id));
    const migratedSeedPayments=[
      ...initialState.payments.filter(payment=>seedOrderIds.has(payment.orderId)&&!rebuiltOrderIds.has(payment.orderId)),
      ...rebuiltSeedOrders.map(order=>({id:`PAY-${order.id}`,orderId:order.id,amount:order.total,status:order.paymentStatus})),
    ];
    return { ...initialState, ...old, sampleRevision: initialState.sampleRevision, users: [...initialState.users.map((user) => (old.users || []).find((item) => item.id === user.id) || user), ...(old.users || []).filter((item) => !sampleUsers.has(item.id))], sellers: initialState.sellers, products: [...initialState.products, ...(old.products || []).filter((item) => !sampleProducts.has(item.id))], campaigns, orders: [...userOrders, ...migratedSeedOrders], payments: [...(old.payments || []).filter((item) => orderIds.has(item.orderId)), ...migratedSeedPayments], productionRequests: [...(old.productionRequests || []).filter((item) => item.id !== "MFG-2420"), ...initialState.productionRequests] };
  }

  const seedById = new Map(initialState.campaigns.map((campaign) => [campaign.id, campaign]));
  const campaigns = old.version === 2 && Array.isArray(old.campaigns) ? old.campaigns : Array.isArray(old.campaigns) ? old.campaigns.map((campaign) => {
    const seed = seedById.get(campaign.id);
    return seed ? { ...campaign, startDate: seed.startDate, endDate: seed.endDate, status: seed.status, dailyObservations: seed.dailyObservations } : campaign;
  }) : initialState.campaigns;
  return {
    ...initialState,
    ...old,
    version: 2,
    demoNow: old.demoNow || null,
    users: Array.isArray(old.users) ? old.users : initialState.users,
    products: Array.isArray(old.products) ? old.products : initialState.products,
    campaigns,
    orders: Array.isArray(old.orders) ? old.orders : initialState.orders,
    payments: Array.isArray(old.payments) ? old.payments : initialState.payments,
    forecasts: Array.isArray(old.forecasts) ? old.forecasts.map((forecast) => ({ ...forecast, provider: forecast.provider || "DEMO", observedSeries: forecast.observedSeries || [], predictedSeries: forecast.predictedSeries || [] })) : [],
    productionRequests: Array.isArray(old.productionRequests) ? old.productionRequests : initialState.productionRequests,
    cart: Array.isArray(old.cart) ? old.cart : [],
    checkoutGroups: Array.isArray(old.checkoutGroups) ? old.checkoutGroups : [],
  };
}

function reconcileLifecycle(state: DemoState): DemoState {
  const today = isoDay(getEffectiveNow(state));
  state = advanceDemoSales(state, today);
  let changed = false;
  let orders = state.orders;
  let payments = state.payments;
  const campaigns = state.campaigns.map((campaign) => {
    if (campaign.salesSimulation?.closedByClock && campaign.endDate >= today && (campaign.status === 'Thành công' || campaign.status === 'Không đạt MOQ') && !state.productionRequests.some(r=>r.campaignId===campaign.id)) {
      changed=true;
      const restore=new Map((campaign.salesSimulation.clockRefunds||[]).map(row=>[row.id,row]));
      orders=orders.map(order=>{const saved=restore.get(order.id);return saved&&order.paymentStatus==='Đang hoàn tiền' ? {...order,orderStatus:saved.orderStatus,paymentStatus:saved.paymentStatus}:order;});
      payments=payments.map(payment=>{const saved=restore.get(payment.orderId);return saved&&payment.status==='Đang hoàn tiền'?{...payment,status:saved.paymentStatus}:payment;});
      const {closedByClock:_closed,clockRefunds:_refunds,...profile}=campaign.salesSimulation;
      return {...campaign,status:campaign.startDate>today?'Đã lên lịch' as const:'Đang hoạt động' as const,salesSimulation:profile};
    }
    if (campaign.status === "Đã lên lịch" && campaign.startDate && campaign.startDate <= today && campaign.endDate >= today) {
      changed = true;
      return { ...campaign, status: "Đang hoạt động" as CampaignStatus };
    }
    if ((campaign.status === "Đang hoạt động" || (campaign.status === "Đã lên lịch" && campaign.startDate <= today)) && campaign.endDate && campaign.endDate < today) {
      changed = true;
      const success = evaluateCampaignOutcome(campaign) === "Thành công";
      const clockRefunds = !success ? orders.filter(order=>order.campaignId===campaign.id&&order.paymentStatus==='Đã thanh toán').map(order=>({id:order.id,orderStatus:order.orderStatus,paymentStatus:order.paymentStatus})) : [];
      if (!success) {
        orders = orders.map((order) => order.campaignId === campaign.id && order.paymentStatus === "Đã thanh toán" ? { ...order, orderStatus: "Đang hoàn tiền" as const, paymentStatus: "Đang hoàn tiền" as const } : order);
        const refundIds = new Set(clockRefunds.map(order=>order.id));
        payments = payments.map(payment=>refundIds.has(payment.orderId)?{...payment,status:"Đang hoàn tiền" as const}:payment);
      }
      return { ...campaign, status: success ? "Thành công" as const : "Không đạt MOQ" as const, ...(campaign.salesSimulation ? {salesSimulation:{...campaign.salesSimulation,closedByClock:true,clockRefunds}} : {}) };
    }
    return campaign;
  });
  return changed ? { ...state, campaigns, orders, payments } : state;
}

function mergeAccount(current: DemoState, account: Account): DemoState {
  const user = { id: account.id, role: account.role, name: account.name, email: account.email, notificationEmail: current.users.find((item) => item.id === account.id)?.notificationEmail ?? true };
  return { ...current, session: { role: account.role, userId: account.id, demo: true }, users: [...current.users.filter((item) => item.id !== account.id), user], sellers: account.role === "seller" && !current.sellers.some((item) => item.id === account.id) ? [...current.sellers, { id: account.id, name: account.name, verified: false }] : current.sellers };
}

export function DemoStoreProvider({ children }: { children: React.ReactNode }) {
  const [state, rawSetState] = useState<DemoState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
      if(saved&&!localStorage.getItem("preora-before-backend-v1"))localStorage.setItem("preora-before-backend-v1",saved);
      const loaded=saved ? migrateState(decodeStoredDemoState(JSON.parse(saved))) : initialState;
      return stampOrderChanges(loaded,reconcileLifecycle(loaded),new Date().toISOString());
    } catch {
      return initialState;
    }
  });
  const setState: Dispatch<SetStateAction<DemoState>> = useCallback(action => rawSetState(previous => { const next=typeof action==='function'?action(previous):action; return stampOrderChanges(previous,next,new Date().toISOString()); }),[]);
  const receivedStorage = useRef('');
  const [authLoading, setAuthLoading] = useState(true);
  const [persistenceError,setPersistenceError]=useState("");
  const serverRevision=useRef(0),serverIdentity=useRef('');
  const [syncDelayed,setSyncDelayed]=useState(false);
  const [serverReady,setServerReady]=useState(false),[serverBusy,setServerBusy]=useState(false);
  useEffect(() => {
    let active = true;
    authApi("me").then((result) => { if (active) setState((current) => result.user ? mergeAccount(current, result.user) : { ...current, session: null }); }).catch(() => { if (active) setState((current) => ({ ...current, session: null })); }).finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if(serverReady||!authLoading)return;
    try { const encoded=encodeStoredDemoState({...state,session:null}); if(encoded!==receivedStorage.current && encoded!==localStorage.getItem(STORAGE_KEY)) localStorage.setItem(STORAGE_KEY,encoded); receivedStorage.current=''; }
    catch { setPersistenceError('Không lưu được dữ liệu mô phỏng trong trình duyệt. Hãy xuất dữ liệu hoặc giải phóng bộ nhớ trước khi đóng trang.'); }
  }, [state,serverReady,authLoading]);
  useEffect(() => {
    if (state.demoNow || serverReady) return;
    const timer = window.setInterval(() => setState((current) => reconcileLifecycle(current)), 60_000);
    return () => window.clearInterval(timer);
  }, [state.demoNow,serverReady]);

  useEffect(() => {
    const receive = (event: StorageEvent) => {
      if (serverRevision.current) return;
      if (event.key !== STORAGE_KEY || !event.newValue || event.newValue !== localStorage.getItem(STORAGE_KEY)) return;
      try {
        const incoming = migrateState(decodeStoredDemoState(JSON.parse(event.newValue)));
        setState(current => {
          if (encodeStoredDemoState({...current,session:null}) === event.newValue) return current;
          receivedStorage.current=event.newValue!;
          return {...incoming,session:current.session};
        });
      } catch { /* Ignore invalid storage events; retain the current state. */ }
    };
    window.addEventListener('storage',receive);
    return () => window.removeEventListener('storage',receive);
  },[]);

  const identity=state.session?.userId||'guest';serverIdentity.current=identity;
  const applyServer=useCallback((data:LifecycleState)=>{if(!data.state||data.revision<serverRevision.current)return;serverRevision.current=data.revision;rawSetState(old=>({...old,...data.state!,session:old.session,users:[...data.state!.users.filter(u=>u.id!==old.session?.userId),...old.users.filter(u=>u.id===old.session?.userId)]}));setServerReady(true);},[]);
  const refreshLifecycle=useCallback(async()=>{const owner=serverIdentity.current;const d=await lifecycle<LifecycleState>('/state');if(owner===serverIdentity.current)applyServer(d);},[applyServer]);
  useEffect(() => {
    if (authLoading) return;
    try {
      if (!localStorage.getItem("preora-before-backend-v1")) {
        const old = localStorage.getItem(STORAGE_KEY);
        if (old) localStorage.setItem("preora-before-backend-v1", old);
      }
    } catch {}
    let active = true;
    serverRevision.current = 0;
    setServerReady(false);
    setSyncDelayed(false);
    let warning: number | undefined;
    const waitForSync = () => {
      if (warning !== undefined) return;
      warning = window.setTimeout(() => {
        if (active && identity === serverIdentity.current) setSyncDelayed(true);
      }, 12000);
    };
    const connected = () => {
      window.clearTimeout(warning);
      warning = undefined;
      setSyncDelayed(false);
    };
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    let failures = 0;
    const poll = async () => {
      if (polling || document.hidden) return;
      clearTimeout(timer);
      polling = true; waitForSync();
      const revision = serverRevision.current;
      try {
        const data = await lifecycle<LifecycleState>('/state?since=' + revision);
        if (!active || identity !== serverIdentity.current) return;
        if (data.state) {
          if (data.revision < revision && serverRevision.current === revision) serverRevision.current = 0;
          applyServer(data);
        } else if (!data.unchanged || data.revision !== revision) {
          throw new Error('Invalid lifecycle response');
        }
        failures = 0;
        connected();
      } catch (error) {
        failures++;
        if (error instanceof LifecycleError && error.status === 429) failures = Math.max(4, failures);
      } finally {
        polling = false;
        if (active) timer = setTimeout(poll, failures ? Math.min(1000 * 2 ** (failures - 1), 8000) : 4000);
      }
    };
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    void poll();
    window.addEventListener('online', syncWhenVisible);
    document.addEventListener('visibilitychange', syncWhenVisible);
    return () => {
      active = false;
      clearTimeout(timer);
      window.clearTimeout(warning); window.removeEventListener('online', syncWhenVisible);
      document.removeEventListener('visibilitychange', syncWhenVisible);
    };
  }, [identity, authLoading, applyServer]);
  const runLifecycle=useCallback(async(action:string,payload:Record<string,unknown>)=>{
    if(!serverRevision.current)throw new Error('Đang kết nối dữ liệu. Vui lòng thử lại.');
    setServerBusy(true);const owner=serverIdentity.current;
    try{
      let d:LifecycleState|undefined;
      for(let attempt=0;attempt<2;attempt++){
        if(owner!==serverIdentity.current)throw new Error('Tài khoản đã thay đổi. Vui lòng thực hiện lại.');
        try{d=await lifecycle<LifecycleState>('/commands',{action,payload,revision:serverRevision.current});break;}
        catch(e){if(attempt===0&&e instanceof LifecycleError&&e.revisionConflict){await refreshLifecycle();continue;}throw e;}
      }
      if(d&&owner===serverIdentity.current){applyServer(d);setPersistenceError('');}
      return d?.result;
    }catch(e){setPersistenceError((e as Error).message);try{await refreshLifecycle();}catch{}throw e;}
    finally{setServerBusy(false);}
  },[applyServer,refreshLifecycle]);
  const remote=(action:string,payload:Record<string,unknown>)=>{void runLifecycle(action,payload).catch(e=>setPersistenceError(e.message));};
  const value = useMemo<StoreValue>(() => ({
    state,syncDelayed,serverReady,serverBusy,runLifecycle,refreshLifecycle,
    async setSession(_role, _userId) {
      await authApi("logout", {});
      setState((current) => ({ ...current, session: null }));
    },
    importShoppingOrders(orders) {
      if(serverReady){void refreshLifecycle().catch(()=>{});return;}
      setState(current => {
        const known = new Set(current.orders.map(o => o.id));
        const fresh = orders.filter(o => !known.has(o.id));
        if (!fresh.length) return current;
        return { ...current, orders: [...fresh, ...current.orders], payments: [...fresh.map(o => ({id: `PAY-${o.id}`, orderId:o.id,amount:o.total,status:o.paymentStatus})), ...current.payments], campaigns:current.campaigns.map(c => addOrdersToHistory(c,fresh.filter(o=>o.campaignId===c.id))) };
      });
    },
    acceptAccount(account) {
      setState((current) => mergeAccount(current, account));
    },
    authLoading,
    persistenceError,
    setSalesSimulationEnabled(enabled) {
      if(serverReady){setPersistenceError("Doanh số backend tăng theo đơn hàng, không tự tạo giao dịch mô phỏng.");return;}
      if (state.session?.role !== 'admin') return;
      setState(current => {
        const paused = advanceDemoSales({...current,salesSimulationEnabled:false}, isoDay(getEffectiveNow(current)));
        return {...paused,salesSimulationEnabled:enabled};
      });
    },
    setDemoNow(value) {
      if(serverReady)throw new Error("Dữ liệu nghiệp vụ backend dùng thời gian thực. Không thay bằng đồng hồ mô phỏng.");
      const requested = value ? new Date(value) : new Date();
      if (!Number.isFinite(requested.getTime())) throw new Error('Ngày mô phỏng không hợp lệ.');
      const minimum = state.campaigns.reduce((latest,c)=>c.salesSimulation && c.salesSimulation.anchorDate>latest ? c.salesSimulation.anchorDate : latest,'');
      if (state.productionRequests.some(r=>{const c=state.campaigns.find(c=>c.id===r.campaignId);return c?.salesSimulation?.closedByClock&&isoDay(requested)<=c.endDate;})) throw new Error('Đã tạo lệnh sản xuất cho chiến dịch đóng theo đồng hồ. Không lùi về trước lúc đóng để tránh sai số liệu lệnh.');
      if (minimum && isoDay(requested)<minimum) throw new Error(`Số liệu mẫu có mốc gốc ${minimum}; chọn ngày từ mốc này trở đi.`);
      setState((current) => reconcileLifecycle({ ...current, demoNow: value ? new Date(value).toISOString() : null }));
    },
    syncCampaignLifecycle() {
      setState((current) => reconcileLifecycle(current));
    },
    async createProduct(input) {return await runLifecycle('product.create',input);},
    async createCampaign(input,submit) {return await runLifecycle('campaign.create',{...input,submit});},
    approveCampaign(id) {remote("campaign.approve",{id});},
    rejectCampaign(id, reason) {remote("campaign.reject",{id,reason});},
    activateCampaign(id) {remote("campaign.activate",{id});},
    cancelCampaign(id) {remote("campaign.cancel",{id});},
    async requestForecast(campaignId) {
      const campaign = state.campaigns.find((item) => item.id === campaignId);
      if (!campaign || state.session?.role !== "seller" || campaign.sellerId !== state.session.userId) throw new Error("Bạn không có quyền dự báo chiến dịch này.");
      const product = state.products.find((item) => item.id === campaign.productId);
      const elapsedDays = Math.max(0, Math.floor((getEffectiveNow(state).getTime() - new Date(`${campaign.startDate}T00:00:00`).getTime()) / DAY));
      const result = await demoForecastApi.createForecast({ campaignId, productCategory: product?.category || "Chưa xác định", currentOrders: campaign.currentOrders, moq: campaign.moq, target: campaign.target, startDate: campaign.startDate, endDate: campaign.endDate, currentDate: isoDay(getEffectiveNow(state)), elapsedDays, daysRemaining: getRemainingDays(campaign, state), dailyOrderQuantities: campaign.dailyObservations || [] });
      const observedSeries = (campaign.dailyObservations || []).reduce<{ date: string; cumulative: number }[]>((series, item) => [...series, { date: item.date, cumulative: (series.at(-1)?.cumulative || 0) + item.quantity }], []);
      const forecast: StoreForecast = {
        ...result,
        id: makeId("FC"),
        campaignId,
        createdAt: getEffectiveNow(state).toISOString(),
        observedOrders: campaign.currentOrders,
        provider: "DEMO",
        observedSeries,
        predictedSeries: result.series.map((item) => ({ date: item.date, cumulative: item.value, lower: item.lower, upper: item.upper })),
      };
      setState((current) => ({ ...current, forecasts: [forecast, ...current.forecasts] }));
      return forecast;
    },
    finishCampaign(id) {remote("campaign.finish",{id});},
    createProductionRequest(campaignId) {window.location.hash="seller-lifecycle?campaign="+encodeURIComponent(campaignId);},
    async changeProductionPlan(id,date,reason) {await runLifecycle('production.plan',{id,date,reason});},
    updateProduction(id, progress, status) {remote("production.update",{id,progress,status});},
    completeRefund(orderId) {remote("refund.complete",{id:orderId});},
    setSellerVerification(id,verified) {if(state.session?.role!=='admin')return;setState(current=>({...current,sellers:current.sellers.map(s=>s.id===id?{...s,verified}:s)}));},
    updateProfile(name, email, notificationEmail) {
      setState((current) => {
        if (!current.session) return current;
        return { ...current, users: current.users.map((user) => user.id === current.session?.userId ? { ...user, name, email, notificationEmail } : user) };
      });
    },
    resetDemo() {
      if(serverReady){setPersistenceError("Không đặt lại cơ sở dữ liệu backend bằng nút xóa cache demo.");return;}
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_KEY);
      setState(initialState);
    },
  }), [state, authLoading, persistenceError,syncDelayed,serverReady,serverBusy,runLifecycle,refreshLifecycle]);

  return <DemoContext.Provider value={value}>{children}{syncDelayed && !persistenceError && <div role="status" className="fixed bottom-3 right-3 z-40 max-w-[90vw] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-sm dark:bg-slate-900 dark:text-slate-200">{serverReady ? "Đang kết nối lại · Dữ liệu có thể chưa cập nhật" : "Đang tải dữ liệu · Chưa thể lưu thay đổi"}</div>}{persistenceError&&<div role="alert" className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-xl rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{persistenceError}<button aria-label="Đóng lỗi đồng bộ" onClick={()=>setPersistenceError("")} className="float-right ml-3">×</button></div>}</DemoContext.Provider>;
}

export function useDemoStore() {
  const value = useContext(DemoContext);
  if (!value) throw new Error("useDemoStore phải được dùng bên trong DemoStoreProvider.");
  return value;
}
