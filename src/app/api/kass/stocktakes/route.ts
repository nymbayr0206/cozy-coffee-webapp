import { NextResponse } from "next/server";
import { jsonError, KassServerError } from "@/lib/kass/errors";
import { fetchOdooProducts } from "@/lib/kass/odoo";
import { createStocktake, getStocktakes } from "@/lib/kass/store";
import { readJsonBody } from "@/lib/kass/validation";

export const runtime = "nodejs";

const STOCKTAKE_INTERVAL_DAYS = 15;

function schedule(stocktakes: ReturnType<typeof getStocktakes>) {
  const activeStocktake = stocktakes.find((stocktake) => stocktake.status !== "completed") ?? null;
  const lastCompleted = stocktakes.find((stocktake) => stocktake.status === "completed") ?? null;
  const lastCompletedAt = lastCompleted?.completed_at ?? null;
  const base = lastCompletedAt ? new Date(lastCompletedAt) : new Date();
  const nextDue = lastCompletedAt
    ? new Date(base.getTime() + STOCKTAKE_INTERVAL_DAYS * 24 * 60 * 60 * 1000)
    : base;

  return {
    stocktakes,
    active_stocktake: activeStocktake,
    last_completed_at: lastCompletedAt,
    next_due_at: nextDue.toISOString(),
    interval_days: STOCKTAKE_INTERVAL_DAYS,
  };
}

export async function GET() {
  try {
    return NextResponse.json(schedule(getStocktakes()));
  } catch (error) {
    return jsonError(error);
  }
}

interface CreateStocktakeBody {
  created_by?: unknown;
  note?: unknown;
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody<CreateStocktakeBody>(request);
    const response = await fetchOdooProducts({ scope: "stock" });
    const products = response.products.filter(
      (product) =>
        product.is_storable === true &&
        Number(product.qty_available ?? 0) > 0 &&
        product.has_bom !== true &&
        !(product.available_for_sale !== false && Boolean(product.pos_category_ids?.length || product.pos_categories?.length)),
    );
    if (products.length === 0) {
      throw new KassServerError(
        "validation_error",
        "Тоолох агуулахын бараа алга байна. Эхлээд Агуулах цэснээс бараа нэмнэ үү.",
        400,
      );
    }
    const stocktake = createStocktake({
      created_by: typeof body.created_by === "string" && body.created_by.trim() ? body.created_by.trim() : null,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
      lines: products.map((product) => ({
        product_id: product.id,
        product_name: product.name,
        category: product.category ?? null,
        uom_name: product.uom_name ?? null,
        expected_quantity: Number(product.qty_available ?? 0),
        counted_quantity: null,
      })),
    });

    return NextResponse.json({ stocktake }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

