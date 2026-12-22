// Render the original supplied screenshots through an SVG viewport.
// Pixels and silhouettes remain unchanged; the viewport excludes the game UI labels.
export function catalogPhoto(path: string | null | undefined) {
  const match = /^catalog:([123]):([0-4]):([01])$/.exec(path || "");
  if (!match) return null;
  const [, image, row, column] = match;
  if (image === "3" && row !== "0") return null;
  const dimensions = { "1": [292, 795], "2": [283, 775], "3": [291, 168] }[
    image
  ]!;
  const x = Number(column) === 0 ? 22 : image === "2" ? 156 : 163;
  const y = (image === "2" ? 16 : 27) + Number(row) * 158;
  return {
    src: `${import.meta.env.BASE_URL}catalog/crafting-${image}.png`,
    width: dimensions[0],
    height: dimensions[1],
    viewBox: `${x} ${y} 100 90`,
  };
}
