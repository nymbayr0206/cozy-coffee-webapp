import type {
  CategoriesResponse,
  CloseSessionRequest,
  CloseSessionResponse,
  CategoryResponse,
  CategoryFormRequest,
  CreateOrderRequest,
  CreateOrderResponse,
  KassApiErrorShape,
  KassHealthResponse,
  KassReport,
  LoyaltyCustomerLookupResponse,
  LoyaltyStampRulesResponse,
  OdooLoginRequest,
  OdooLoginResponse,
  PartnerDeleteResponse,
  OpenSessionRequest,
  OpenSessionResponse,
  PartnerFormRequest,
  PartnerResponse,
  PartnersResponse,
  ProductFormRequest,
  ProductRecipeRequest,
  ProductRecipeResponse,
  ProductResponse,
  CategoryDeleteResponse,
  FinanceSettlementRequest,
  FinanceSettlementResponse,
  FinanceSettlementsResponse,
  ProductScope,
  ProductStockUsageResponse,
  ProductStockInRequest,
  ProductStockInResponse,
  QpayCheckRequest,
  QpayCheckResponse,
  QpayInvoiceRequest,
  QpayInvoiceResponse,
  ProductsResponse,
  ReturnOrderResponse,
  SalesReportPeriod,
  SalesReportResponse,
  SessionsResponse,
  StockReceiptMutationResponse,
  StockReceiptsResponse,
  StockReceiptUpdateRequest,
  StocktakeResponse,
  StocktakesResponse,
  StocktakeUpdateRequest,
  UpdateOrderPaymentRequest,
  UpdateOrderPaymentResponse,
  UomsResponse,
  UomDeleteResponse,
  UomFormRequest,
  UomResponse,
  WarehouseThresholdsRequest,
  WarehouseThresholdsResponse,
} from "./client-types";

const API_ROOT = "/api/kass";

const errorMessages: Record<string, string> = {
  qpay_invoice_failed: "QPay QR үүсгэхэд алдаа гарлаа. Odoo QPay тохиргоо болон эрхийг шалгана уу.",
  qpay_check_failed: "QPay төлбөр шалгахад алдаа гарлаа.",
  odoo_config_missing: "Odoo тохиргоо дутуу байна. Сервер талын .env файлаа шалгана уу.",
  odoo_auth_failed: "Odoo нэвтрэлт амжилтгүй боллоо. Нэвтрэх нэр эсвэл нууц үг буруу байж магадгүй.",
  odoo_connection_failed: "Odoo сервертэй холбогдож чадсангүй. ODOO_URL болон Odoo үйлчилгээгээ шалгана уу.",
  product_not_found: "Бараа олдсонгүй.",
  product_create_failed: "Бараа нэмэхэд алдаа гарлаа.",
  product_update_failed: "Бараа засахад алдаа гарлаа.",
  product_delete_failed: "Бараа хасахад алдаа гарлаа.",
  category_create_failed: "Ангилал нэмэхэд алдаа гарлаа.",
  category_delete_failed: "Ангилал устгахад алдаа гарлаа.",
  partner_not_found: "Харилцагч олдсонгүй.",
  partner_create_failed: "Харилцагч нэмэхэд алдаа гарлаа.",
  partner_update_failed: "Харилцагч засахад алдаа гарлаа.",
  partner_delete_failed: "Харилцагч устгахад алдаа гарлаа.",
  stock_location_not_found: "Odoo агуулахын байршил олдсонгүй.",
  stock_receive_failed: "Барааны орлого авахад алдаа гарлаа.",
  stock_receipt_not_found: "Орлогын бүртгэл олдсонгүй.",
  stock_receipt_returned: "Энэ орлого аль хэдийн буцаагдсан байна.",
  stocktake_not_found: "Тооллогын бүртгэл олдсонгүй.",
  stocktake_locked: "Баталгаажуулж эхэлсэн тооллогыг засах боломжгүй.",
  order_not_found: "Борлуулалтын бүртгэл олдсонгүй.",
  order_returned: "Энэ борлуулалт аль хэдийн буцаагдсан байна.",
  order_return_failed: "Борлуулалтын буцаалт хийхэд алдаа гарлаа.",
  order_payment_update_failed: "Борлуулалтын төлбөр засахад алдаа гарлаа.",
  recipe_save_failed: "Барааны жор хадгалахад алдаа гарлаа.",
  session_not_found: "Ээлж олдсонгүй. Шинэ ээлж нээгээд дахин оролдоно уу.",
  session_already_open: "Касс дээр ээлж аль хэдийн нээгдсэн байна.",
  session_closed: "Энэ ээлж хаагдсан байна. Шинэ ээлж нээнэ үү.",
  invalid_payment_method: "Төлбөрийн төрөл буруу байна.",
  order_create_failed: "Захиалга үүсгэхэд алдаа гарлаа.",
  validation_error: "Оруулсан мэдээлэл дутуу эсвэл буруу байна.",
};

export class KassApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "unknown_error", status = 500) {
    super(message);
    this.name = "KassApiError";
    this.code = code;
    this.status = status;
  }
}

function parseApiError(payload: unknown, status: number) {
  const apiError = payload as KassApiErrorShape;
  const code = apiError?.error?.code ?? "unknown_error";
  const fallback = errorMessages[code] ?? "API хүсэлт амжилтгүй боллоо.";
  const message = apiError?.error?.message ?? errorMessages[code] ?? fallback;

  return new KassApiError(message, code, status);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const text = await response.text();
  let payload: unknown = null;

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      const isHtml = text.trimStart().startsWith("<!DOCTYPE") || text.trimStart().startsWith("<html");
      const message = isHtml
        ? `${API_ROOT}${path} API зам JSON биш HTML буцаалаа. Backend route ажиллаж байгаа эсэхийг шалгана уу.`
        : `${API_ROOT}${path} API зам JSON хариу буцаасангүй.`;
      throw new KassApiError(message, response.status === 404 ? "api_route_not_found" : "invalid_api_response", response.status);
    }
  }

  if (!response.ok) {
    throw parseApiError(payload, response.status);
  }

  return payload as T;
}

export function getReadableError(error: unknown) {
  if (error instanceof KassApiError) {
    const message = error.message || errorMessages[error.code] || "API хүсэлт амжилтгүй боллоо.";
    return `${message} (${error.code})`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Тодорхойгүй алдаа гарлаа.";
}

export function getHealth() {
  return request<KassHealthResponse>("/health");
}

export function getProducts(scope: ProductScope = "pos") {
  const query = scope === "pos" ? "" : `?scope=${encodeURIComponent(scope)}`;
  return request<ProductsResponse>(`/products${query}`);
}

export function getWarehouseThresholds() {
  return request<WarehouseThresholdsResponse>("/warehouse-thresholds");
}

export function updateWarehouseThresholds(body: WarehouseThresholdsRequest) {
  return request<WarehouseThresholdsResponse>("/warehouse-thresholds", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function getStocktakes() {
  return request<StocktakesResponse>("/stocktakes");
}

export function createStocktake(body: { created_by?: string | null; note?: string | null } = {}) {
  return request<StocktakeResponse>("/stocktakes", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateStocktake(stocktakeId: string, body: StocktakeUpdateRequest) {
  return request<StocktakeResponse>(`/stocktakes/${encodeURIComponent(stocktakeId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function completeStocktake(stocktakeId: string) {
  return request<StocktakeResponse>(`/stocktakes/${encodeURIComponent(stocktakeId)}/complete`, {
    method: "POST",
  });
}

export function getProductCategories() {
  return request<CategoriesResponse>("/categories");
}

export function getWarehouseCategories() {
  return request<CategoriesResponse>("/categories?scope=warehouse");
}

export function createProductCategory(body: CategoryFormRequest) {
  return request<CategoryResponse>("/categories", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateProductCategory(categoryId: number, body: CategoryFormRequest) {
  return request<CategoryResponse>(`/categories/${encodeURIComponent(categoryId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function deleteProductCategory(categoryId: number, scope: "pos" | "warehouse" = "warehouse") {
  const query = new URLSearchParams({ scope });
  return request<CategoryDeleteResponse>(`/categories/${encodeURIComponent(categoryId)}?${query.toString()}`, {
    method: "DELETE",
  });
}

export function getProductUoms() {
  return request<UomsResponse>("/uoms");
}

export function createProductUom(body: UomFormRequest) {
  return request<UomResponse>("/uoms", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteProductUom(uomId: number) {
  return request<UomDeleteResponse>(`/uoms?id=${encodeURIComponent(uomId)}`, {
    method: "DELETE",
  });
}

export function getPartners() {
  return request<PartnersResponse>("/partners");
}

export function createPartner(body: PartnerFormRequest) {
  return request<PartnerResponse>("/partners", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updatePartner(partnerId: number, body: Partial<PartnerFormRequest>) {
  return request<PartnerResponse>(`/partners/${encodeURIComponent(partnerId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function deletePartner(partnerId: number) {
  return request<PartnerDeleteResponse>(`/partners/${encodeURIComponent(partnerId)}`, {
    method: "DELETE",
  });
}

export function createKassProduct(body: ProductFormRequest) {
  return request<ProductResponse>("/products", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateKassProduct(productId: number, body: Partial<ProductFormRequest>) {
  return request<ProductResponse>(`/products/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function getProductRecipe(productId: number) {
  return request<ProductRecipeResponse>(`/products/${encodeURIComponent(productId)}/recipe`);
}

export function getProductStockUsage(productId: number) {
  return request<ProductStockUsageResponse>(`/products/${encodeURIComponent(productId)}/usage`);
}

export function updateProductRecipe(productId: number, body: ProductRecipeRequest) {
  return request<ProductRecipeResponse>(`/products/${encodeURIComponent(productId)}/recipe`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function deleteKassProduct(productId: number) {
  return request<{ ok: boolean; product_id: number; archived: boolean }>(`/products/${encodeURIComponent(productId)}`, {
    method: "DELETE",
  });
}

export function receiveKassProductStock(productId: number, body: ProductStockInRequest) {
  return request<ProductStockInResponse>(`/products/${encodeURIComponent(productId)}/stock-in`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getStockReceipts(options?: {
  start?: string;
  end?: string;
  status?: "active" | "returned" | "all";
}) {
  const query = new URLSearchParams();
  if (options?.start) query.set("start", options.start);
  if (options?.end) query.set("end", options.end);
  if (options?.status) query.set("status", options.status);
  const suffix = query.toString() ? `?${query.toString()}` : "";

  return request<StockReceiptsResponse>(`/stock-receipts${suffix}`);
}

export function updateStockReceipt(receiptId: string, body: StockReceiptUpdateRequest) {
  return request<StockReceiptMutationResponse>(`/stock-receipts/${encodeURIComponent(receiptId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function returnStockReceipt(receiptId: string) {
  return request<StockReceiptMutationResponse>(`/stock-receipts/${encodeURIComponent(receiptId)}`, {
    method: "DELETE",
  });
}

export function getFinanceSettlements(options?: { type?: "payable" | "receivable" }) {
  const query = new URLSearchParams();
  if (options?.type) query.set("type", options.type);
  const suffix = query.toString() ? `?${query.toString()}` : "";

  return request<FinanceSettlementsResponse>(`/finance/settlements${suffix}`);
}

export function createFinanceSettlement(body: FinanceSettlementRequest) {
  return request<FinanceSettlementResponse>("/finance/settlements", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function loginOdooCashier(body: OdooLoginRequest) {
  return request<OdooLoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function openKassSession(body: OpenSessionRequest) {
  return request<OpenSessionResponse>("/session/open", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function createKassOrder(body: CreateOrderRequest) {
  return request<CreateOrderResponse>("/order", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function validateLoyaltyCoupon(body: { qr_token: string; pin: string }) {
  return request<{
    ok: boolean;
    coupon_id: number;
    code: string;
    member_id: number;
    partner_id: number;
    partner_name: string;
    reward_product_id: number;
    reward_product_name: string;
  }>("/loyalty/validate", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function lookupLoyaltyCustomer(phone: string) {
  const query = new URLSearchParams({ phone });
  return request<LoyaltyCustomerLookupResponse>(`/loyalty/customer?${query.toString()}`);
}

export function getLoyaltyStampRules() {
  return request<LoyaltyStampRulesResponse>("/loyalty/stamp-rules");
}

export function returnKassOrder(reference: string | number) {
  return request<ReturnOrderResponse>(`/order/${encodeURIComponent(String(reference))}`, {
    method: "DELETE",
  });
}

export function updateKassOrderPayment(reference: string | number, body: UpdateOrderPaymentRequest) {
  return request<UpdateOrderPaymentResponse>(`/order/${encodeURIComponent(String(reference))}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function createQpayInvoice(body: QpayInvoiceRequest) {
  return request<QpayInvoiceResponse>("/qpay/invoice", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function checkQpayPayment(body: QpayCheckRequest) {
  return request<QpayCheckResponse>("/qpay/check", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getSessionReport(sessionId: string) {
  return request<KassReport>(`/report?session_id=${encodeURIComponent(sessionId)}`);
}

export function getKassSessions(options?: {
  status?: "open" | "closed";
  limit?: number;
  sessionId?: string;
}) {
  const query = new URLSearchParams();
  if (options?.status) query.set("status", options.status);
  if (options?.limit) query.set("limit", String(options.limit));
  if (options?.sessionId) query.set("session_id", options.sessionId);
  const suffix = query.toString() ? `?${query.toString()}` : "";

  return request<SessionsResponse>(`/sessions${suffix}`);
}

export function getSalesReport(period: SalesReportPeriod, start: string, end: string) {
  const query = new URLSearchParams({ period, start, end });
  return request<SalesReportResponse>(`/reports?${query.toString()}`);
}

export function closeKassSession(body: CloseSessionRequest) {
  return request<CloseSessionResponse>("/session/close", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function formatMoney(value: number | null | undefined) {
  const amount = Math.round(Number(value ?? 0));
  const absolute = Math.abs(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${amount < 0 ? "-" : ""}MNT ${absolute}`;
}

const unitLabels: Record<string, string> = {
  unit: "ширхэг",
  units: "ширхэг",
  piece: "ширхэг",
  pieces: "ширхэг",
  pcs: "ширхэг",
  kg: "кг",
  kilogram: "кг",
  kilograms: "кг",
  g: "гр",
  gram: "гр",
  grams: "гр",
  l: "л",
  liter: "л",
  liters: "л",
  litre: "л",
  litres: "л",
  ml: "мл",
  milliliter: "мл",
  milliliters: "мл",
  ton: "тонн",
  tons: "тонн",
  hour: "цаг",
  hours: "цаг",
  day: "өдөр",
  days: "өдөр",
  minute: "минут",
  minutes: "минут",
  kwh: "кВт.ц",
};

export function formatUnitName(value: string | null | undefined) {
  const name = String(value ?? "").trim();
  if (!name) return "нэгж";

  const normalized = name.toLowerCase();
  const packMatch = normalized.match(/^pack of (\d+)$/);
  if (packMatch) return `${packMatch[1]} ширхэгийн багц`;

  return unitLabels[normalized] ?? name;
}

export function paymentMethodLabel(method: string | undefined) {
  if (method === "cash") return "Бэлэн мөнгө";
  if (method === "card") return "Карт";
  if (method === "qpay") return "QPay";
  if (method === "bank") return "Дансаар";
  if (method === "credit") return "Зээлээр";
  if (method === "coupon") return "Купон";
  if (method === "mixed") return "Хуваасан";
  if (method === "other") return "Бусад";
  return "Тодорхойгүй";
}

export function normalizeReport(report: KassReport | null | undefined): KassReport | null {
  if (!report) return null;
  return {
    ...report.report,
    ...report,
  };
}
