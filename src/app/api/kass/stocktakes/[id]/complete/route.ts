import { NextResponse } from "next/server";
import { jsonError, KassServerError } from "@/lib/kass/errors";
import { adjustOdooProductStock, fetchOdooProducts } from "@/lib/kass/odoo";
import {
  beginStocktakeCompletion,
  completeStocktake,
  getStocktake,
  markStocktakeLineApplied,
} from "@/lib/kass/store";

export const runtime = "nodejs";

interface StocktakeParams {
  params: Promise<{ id: string }>;
}

async function readStocktakeId(context: StocktakeParams) {
  const { id } = await context.params;
  const stocktakeId = id.trim();
  if (!stocktakeId) throw new KassServerError("validation_error", "Тооллогын ID буруу байна.", 400);
  return stocktakeId;
}

export async function POST(_request: Request, context: StocktakeParams) {
  try {
    const stocktakeId = await readStocktakeId(context);
    const started = beginStocktakeCompletion(stocktakeId);
    if (started.status === "completed") return NextResponse.json({ stocktake: started });

    const response = await fetchOdooProducts({ scope: "stock" });
    const currentById = new Map(response.products.map((product) => [product.id, Number(product.qty_available ?? 0)]));

    for (const line of started.lines) {
      if (line.applied_at) continue;
      const countedQuantity = Number(line.counted_quantity);
      const currentQuantity = currentById.get(line.product_id);
      if (currentQuantity === undefined) {
        throw new KassServerError("product_not_found", `${line.product_name} бараа Odoo дээр олдсонгүй.`, 404);
      }

      const quantityDelta = Math.round((countedQuantity - currentQuantity) * 1000) / 1000;
      await adjustOdooProductStock(line.product_id, quantityDelta);
      markStocktakeLineApplied(stocktakeId, line.product_id, {
        previous_quantity: currentQuantity,
        quantity_delta: quantityDelta,
      });
    }

    const stocktake = completeStocktake(stocktakeId);
    return NextResponse.json({ stocktake });
  } catch (error) {
    return jsonError(error);
  }
}

