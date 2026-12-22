import type { Recipe } from "./types";

export const emptyRecipe: Recipe = {
  material_name: "",
  material_quantity: 0,
  part_name: "",
  part_quantity: 0,
};

export function recipeOf(value?: Partial<Recipe>): Recipe {
  return {
    material_name: value?.material_name || "",
    material_quantity: value?.material_quantity || 0,
    part_name: value?.part_name || "",
    part_quantity: value?.part_quantity || 0,
  };
}

export type Requirement = {
  name: string;
  quantity: number;
  kind: "material" | "part";
};

export function craftingTotals(
  lines: (Partial<Recipe> & { quantity: number })[],
): Requirement[] {
  const grouped = new Map<string, Requirement>();
  for (const line of lines) {
    for (const kind of ["material", "part"] as const) {
      const name = line[`${kind}_name`]?.trim();
      const perUnit = line[`${kind}_quantity`] || 0;
      if (!name || !perUnit || !line.quantity) continue;
      if (
        !Number.isSafeInteger(perUnit) ||
        perUnit < 0 ||
        !Number.isSafeInteger(line.quantity) ||
        line.quantity < 0
      )
        throw Error("Cantidades de crafteo inválidas.");
      const key = `${kind}:${name.toLocaleLowerCase("es")}`;
      const entry = grouped.get(key) || { name, quantity: 0, kind };
      entry.quantity += perUnit * line.quantity;
      if (!Number.isSafeInteger(entry.quantity))
        throw Error("El crafteo supera la cantidad máxima permitida.");
      grouped.set(key, entry);
    }
  }
  return [...grouped.values()].sort(
    (a, b) =>
      a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "es"),
  );
}

export const requirementText = (requirements: Requirement[]) =>
  requirements
    .map((r) => `${r.quantity.toLocaleString("es-AR")} × ${r.name}`)
    .join(", ");

export function recipeText(value: Partial<Recipe>, quantity = 1) {
  return requirementText(craftingTotals([{ ...value, quantity }]));
}
