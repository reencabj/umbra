// Keep the existing catalog references so changing the artwork needs no data migration.
const weapons: Record<string, string> = {
  "catalog:1:0:0": "WEAPON_PISTOL",
  "catalog:1:1:0": "WEAPON_PISTOL_MK2",
  "catalog:1:2:0": "WEAPON_PISTOL50",
  "catalog:1:3:0": "WEAPON_SNSPISTOL",
  "catalog:1:4:0": "WEAPON_SNSPISTOL_MK2",
  "catalog:2:0:0": "WEAPON_HEAVYPISTOL",
  "catalog:2:1:0": "WEAPON_DP9",
  "catalog:2:2:0": "WEAPON_CERAMICPISTOL",
  "catalog:2:3:0": "WEAPON_PISTOLXM3",
  "catalog:2:4:0": "WEAPON_REVOLVER",
  "catalog:2:4:1": "WEAPON_REVOLVER_MK2",
  "catalog:3:0:0": "WEAPON_DOUBLEACTION",
  "catalog:3:0:1": "WEAPON_NAVYREVOLVER",
};

export function catalogPhoto(path: string | null | undefined) {
  if (!path) return null;
  const asset =
    weapons[path] ||
    (/^catalog:(1:[0-4]|2:[0-3]):1$/.test(path) ? "cargador_pistol" : "");
  if (!asset) return null;
  return {
    src: `${import.meta.env.BASE_URL}catalog/originals/${asset}.png`,
  };
}
