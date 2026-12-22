import { craftingTotals } from "../lib/crafting";
import type { Recipe } from "../lib/types";

export function CraftingSummary({
  lines,
}: {
  lines: (Partial<Recipe> & { quantity: number })[];
}) {
  const requirements = craftingTotals(lines);
  if (!requirements.length) return null;
  return (
    <section className="crafting-summary" aria-label="Materiales y partes">
      <h3>Materiales y partes</h3>
      {requirements.map((r) => (
        <div key={`${r.kind}:${r.name}`}>
          <span>{r.name}</span>
          <b>{r.quantity.toLocaleString("es-AR")}</b>
        </div>
      ))}
    </section>
  );
}
