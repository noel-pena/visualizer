// Ways of dividing the frame into cells, each showing a look of its own.
// Cells are numbered across then down, like reading.
export const LAYOUTS = [
  { id: 'single', name: 'One Look', columns: 1, rows: 1 },
  { id: 'side2', name: 'Two Side by Side', columns: 2, rows: 1 },
  { id: 'stack2', name: 'Two Stacked', columns: 1, rows: 2 },
  { id: 'side3', name: 'Three Side by Side', columns: 3, rows: 1 },
  { id: 'stack3', name: 'Three Stacked', columns: 1, rows: 3 },
  { id: 'grid4', name: 'Four (2 × 2)', columns: 2, rows: 2 },
  { id: 'grid6', name: 'Six (3 × 2)', columns: 3, rows: 2 },
  { id: 'grid9', name: 'Nine (3 × 3)', columns: 3, rows: 3 },
];

export const LAYOUT_KEY = 'look-layout'; // preset key holding the layout's id
export const CELLS_KEY = 'look-cells'; // preset key holding the cells after the first

export const findLayout = (id) => LAYOUTS.find((layout) => layout.id === id);
export const cellCount = (layout) => layout.columns * layout.rows;

// Where cell `index` sits in a frame of `width` x `height` pixels, measured
// from the bottom left as WebGL does. Neighbours share their edges exactly,
// whatever the frame size.
export function cellRect(layout, index, width, height) {
  const column = index % layout.columns;
  const row = Math.floor(index / layout.columns);
  const left = Math.round((column * width) / layout.columns);
  const right = Math.round(((column + 1) * width) / layout.columns);
  const top = Math.round((row * height) / layout.rows);
  const bottom = Math.round(((row + 1) * height) / layout.rows);
  return { x: left, y: height - bottom, width: right - left, height: bottom - top };
}

// The cell under a point, given as fractions across and down the frame
export function cellAt(layout, across, down) {
  const column = Math.min(layout.columns - 1, Math.max(0, Math.floor(across * layout.columns)));
  const row = Math.min(layout.rows - 1, Math.max(0, Math.floor(down * layout.rows)));
  return row * layout.columns + column;
}
