import { NextResponse } from "next/server";
import { jsonError, KassServerError } from "@/lib/kass/errors";
import { updateStocktakeDraft } from "@/lib/kass/store";
import { readJsonBody } from "@/lib/kass/validation";

export const runtime = "nodejs";

interface StocktakeParams {
  params: Promise<{ id: string }>;
}

interface StocktakePatchBody {
  note?: unknown;
  counts?: unknown;
}

async function readStocktakeId(context: StocktakeParams) {
  const { id } = await context.params;
  const stocktakeId = id.trim();
  if (!stocktakeId) throw new KassServerError("validation_error", "Тооллогын ID буруу байна.", 400);
  return stocktakeId;
}

export async function PATCH(request: Request, context: StocktakeParams) {
  try {
    const stocktakeId = await readStocktakeId(context);
    const body = await readJsonBody<StocktakePatchBody>(request);
    if (!Array.isArray(body.counts)) {
      throw new KassServerError("validation_error", "Тоолсон барааны мэдээлэл дутуу байна.", 400);
    }

    const counts = body.counts.map((value, index) => {
      const item = value as Record<string, unknown>;
      const productId = Number(item.product_id);
      const rawCount = item.counted_quantity;
      const countedQuantity = rawCount === null || rawCount === "" ? null : Number(rawCount);

      if (!Number.isInteger(productId) || productId <= 0) {
        throw new KassServerError("validation_error", `counts[${index}] барааны ID буруу байна.`, 400);
      }
      if (countedQuantity !== null && (!Number.isFinite(countedQuantity) || countedQuantity < 0)) {
        throw new KassServerError("validation_error", `counts[${index}] тоо 0 эсвэл түүнээс их байна.`, 400);
      }

      return {
        product_id: productId,
        counted_quantity: countedQuantity === null ? null : Math.round(countedQuantity * 1000) / 1000,
      };
    });
    const note =
      body.note === undefined
        ? undefined
        : typeof body.note === "string" && body.note.trim()
          ? body.note.trim()
          : null;
    const stocktake = updateStocktakeDraft(stocktakeId, { counts, note });

    return NextResponse.json({ stocktake });
  } catch (error) {
    return jsonError(error);
  }
}

