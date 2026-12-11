// A scrolling grid of picture tiles to choose from, used for presets and for
// looks. The layout is set directly on the elements rather than through the
// stylesheet, so a tile can never collapse if the stylesheet is out of date.

const COLUMNS = 2;

// Fill `container` with tiles. `groups` is a list of
//   { label, items: [{ id, name, picture?, swatch? }] }
// where `picture` is an image address and `swatch` a CSS background to show
// when there is no picture. `onPick(id)` is called when a tile is clicked.
export function renderGallery(container, groups, onPick) {
  Object.assign(container.style, {
    display: 'grid',
    gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))`,
    gap: '6px',
    maxHeight: '18rem',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
  });

  const children = [];
  for (const { label, items } of groups) {
    if (items.length === 0) continue;
    if (label) {
      const heading = document.createElement('div');
      heading.className = 'text-lr-faint';
      Object.assign(heading.style, { gridColumn: '1 / -1', fontSize: '10px', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: children.length ? '4px' : '0' });
      heading.textContent = label;
      children.push(heading);
    }

    for (const item of items) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.dataset.id = item.id;
      tile.title = item.name;
      tile.className = 'bg-lr-field';
      Object.assign(tile.style, {
        position: 'relative',
        display: 'block',
        width: '100%',
        padding: '0',
        // Height from the width; the padding does the same job in browsers
        // where a button ignores aspect-ratio
        aspectRatio: '16 / 9',
        minHeight: '56px',
        overflow: 'hidden',
        borderRadius: '4px',
        border: '1px solid transparent',
        cursor: 'pointer',
        backgroundSize: 'cover',
      });
      if (item.picture) {
        const picture = document.createElement('img');
        picture.src = item.picture;
        picture.alt = '';
        picture.draggable = false;
        Object.assign(picture.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', maxWidth: 'none' });
        tile.append(picture);
      } else if (item.swatch) {
        tile.style.backgroundImage = item.swatch;
      }
      const caption = document.createElement('span');
      Object.assign(caption.style, {
        position: 'absolute', left: '0', right: '0', bottom: '0', padding: '3px 6px',
        background: 'rgba(0, 0, 0, 0.62)', color: '#fff', fontSize: '10px', lineHeight: '1.25', textAlign: 'left',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      });
      caption.textContent = item.name;
      tile.append(caption);
      tile.addEventListener('click', () => onPick(item.id));
      children.push(tile);
    }
  }
  container.replaceChildren(...children);
}

// Outline the tile for `id` (and no other), and bring it into view
export function markGallery(container, id, { reveal = false } = {}) {
  for (const tile of container.querySelectorAll('[data-id]')) {
    const isChosen = tile.dataset.id === id;
    tile.dataset.chosen = isChosen ? 'true' : 'false';
    tile.style.borderColor = isChosen ? '#3b8fe8' : 'rgba(255, 255, 255, 0.12)';
    tile.style.boxShadow = isChosen ? '0 0 0 1px #3b8fe8' : 'none';
    if (isChosen && reveal) tile.scrollIntoView({ block: 'nearest' });
  }
}
