import { Minus, Plus } from "lucide-react";
import type { Product, CartLine, Recipe } from "../lib/types";
import { money } from "../lib/domain";
import { recipeText } from "../lib/crafting";
import { Photo } from "./ui";

export default function OrderCatalog({
  products,
  cart,
  price,
  recipe,
  maximum,
  change,
  enabled = true,
}: {
  products: Product[];
  cart: CartLine[];
  price: (id: string) => number;
  recipe: (id: string) => Recipe;
  maximum: (id: string) => number;
  change: (id: string, value: number) => void;
  enabled?: boolean;
}) {
  return (
    <div className="product-grid">
      {products.map((p) => {
        const count = cart.find((c) => c.product_id === p.id)?.quantity || 0;
        const max = maximum(p.id);
        const needs = recipeText(recipe(p.id));
        return (
          <article
            className={"product-card " + (count ? "in-cart" : "")}
            key={p.id}
          >
            <div className="product-image" aria-hidden="true">
              <Photo path={p.image_path} name={p.name} />
            </div>
            <div className="product-content">
              <h3 title={p.name}>{p.name}</h3>
              {needs && (
                <small className="recipe-note" title={needs}>
                  {needs}
                </small>
              )}
              <div className="product-bottom">
                <div className="unit-price">
                  <strong>{money(price(p.id))}</strong>
                  <span>/ u.</span>
                </div>
                <div className="stepper">
                  <button
                    aria-label={`Quitar ${p.name}`}
                    disabled={!enabled || !count}
                    onClick={() => change(p.id, count - 1)}
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    aria-label={`Cantidad ${p.name}`}
                    type="number"
                    min="0"
                    max={max}
                    disabled={!enabled}
                    value={count}
                    onChange={(e) => change(p.id, Number(e.target.value) || 0)}
                  />
                  <button
                    aria-label={`Agregar ${p.name}`}
                    disabled={!enabled || count >= max}
                    onClick={() => change(p.id, count + 1)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
