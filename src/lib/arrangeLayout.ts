/**
 * Layout engine for the "整理" command.
 *
 * The hierarchy is arranged left-to-right: a node sits to the left of its
 * descendant block and is vertically centred on that block. Sibling subtrees
 * are stacked top-to-bottom. Rows of preview nodes (images, text content and
 * notes) are allowed to wrap into a compact local grid instead of forming one
 * very tall column.
 */

export type ArrangeLayoutKind = 'ordinary' | 'file' | 'text' | 'note';

export interface ArrangeLayoutItem {
  id: string;
  kind: ArrangeLayoutKind;
  /** Images, text nodes and notes may be packed into local rows. */
  preview: boolean;
  width: number;
  height: number;
  /** Current top-left, used only to preserve the existing sibling order. */
  x: number;
  y: number;
}

export interface ArrangeLayoutTree {
  item: ArrangeLayoutItem;
  children: ArrangeLayoutTree[];
}

export interface ArrangeLayoutOptions {
  /** Gap between a node and its descendant block. */
  horizontalGap?: number;
  /** Vertical gap between normal sibling subtrees. */
  siblingGap?: number;
  /** Vertical gap between root subtrees. */
  rootGap?: number;
  /** Gaps inside a packed preview group. */
  previewColumnGap?: number;
  previewRowGap?: number;
  /** Upper bound on the number of local preview columns. */
  maxPreviewColumns?: number;
}

export interface ArrangeLayoutResult {
  positions: Map<string, { x: number; y: number }>;
  bounds: { x: number; y: number; width: number; height: number };
}

export const DEFAULT_ARRANGE_LAYOUT_OPTIONS: Required<ArrangeLayoutOptions> = {
  horizontalGap: 80,
  siblingGap: 32,
  rootGap: 64,
  previewColumnGap: 20,
  previewRowGap: 16,
  maxPreviewColumns: 3,
};

interface SectionBlock {
  measured: MeasuredTree;
  x: number;
  y: number;
}

interface Section {
  width: number;
  height: number;
  blocks: SectionBlock[];
}

interface MeasuredTree {
  tree: ArrangeLayoutTree;
  width: number;
  height: number;
  childrenWidth: number;
  childrenHeight: number;
  sections: Section[];
}

function compareTrees(a: ArrangeLayoutTree, b: ArrangeLayoutTree): number {
  return (
    a.item.y - b.item.y ||
    a.item.x - b.item.x ||
    a.item.id.localeCompare(b.item.id)
  );
}

function packPreviewGroup(
  blocks: MeasuredTree[],
  options: Required<ArrangeLayoutOptions>,
): Section {
  if (blocks.length === 0) {
    return { width: 0, height: 0, blocks: [] };
  }
  const columns = Math.max(
    1,
    Math.min(
      options.maxPreviewColumns,
      Math.ceil(Math.sqrt(blocks.length)),
    ),
  );
  const averageWidth =
    blocks.reduce((sum, block) => sum + block.width, 0) / blocks.length;
  const targetRowWidth =
    columns * averageWidth + (columns - 1) * options.previewColumnGap;

  const rows: {
    blocks: SectionBlock[];
    width: number;
    height: number;
  }[] = [];
  let current = { blocks: [] as SectionBlock[], width: 0, height: 0 };

  for (const block of blocks) {
    const extra = current.blocks.length > 0 ? options.previewColumnGap : 0;
    if (
      current.blocks.length > 0 &&
      current.width + extra + block.width > targetRowWidth
    ) {
      rows.push(current);
      current = { blocks: [], width: 0, height: 0 };
    }
    const x =
      current.blocks.length === 0
        ? 0
        : current.width + options.previewColumnGap;
    current.blocks.push({ measured: block, x, y: 0 });
    current.width = x + block.width;
    current.height = Math.max(current.height, block.height);
  }
  if (current.blocks.length > 0) rows.push(current);

  let height = 0;
  let rowTop = 0;
  for (const [rowIndex, row] of rows.entries()) {
    if (rowIndex > 0) height += options.previewRowGap;
    rowTop = height;
    for (const block of row.blocks) {
      // Deliberately use a row-local vertical centre rather than a shared
      // global baseline. Preview nodes of different heights then stagger.
      block.y = rowTop + (row.height - block.measured.height) / 2;
    }
    height += row.height;
  }

  return {
    width: rows.reduce((max, row) => Math.max(max, row.width), 0),
    height,
    blocks: rows.flatMap((row) => row.blocks),
  };
}

function buildSections(
  measuredChildren: MeasuredTree[],
  options: Required<ArrangeLayoutOptions>,
): Section[] {
  // Collect every preview child of one parent into a single local packing
  // block. The block takes the position of the first preview, so ordinary
  // siblings keep their order without splitting preview nodes into many grids.
  const previews = measuredChildren.filter(
    (child) => child.tree.item.preview,
  );
  const sections: Section[] = [];
  let previewsPlaced = false;
  for (const child of measuredChildren) {
    if (!child.tree.item.preview) {
      sections.push({
        width: child.width,
        height: child.height,
        blocks: [{ measured: child, x: 0, y: 0 }],
      });
      continue;
    }
    if (previewsPlaced) continue;
    sections.push(packPreviewGroup(previews, options));
    previewsPlaced = true;
  }
  return sections;
}

function stackSections(
  sections: Section[],
  gap: number,
): { width: number; height: number } {
  return {
    width: sections.reduce((max, section) => Math.max(max, section.width), 0),
    height: sections.reduce(
      (sum, section, index) => sum + section.height + (index > 0 ? gap : 0),
      0,
    ),
  };
}

function measureTree(
  tree: ArrangeLayoutTree,
  options: Required<ArrangeLayoutOptions>,
): MeasuredTree {
  const measuredChildren = [...tree.children]
    .sort(compareTrees)
    .map((child) => measureTree(child, options));
  const sections = buildSections(measuredChildren, options);
  const stacked = stackSections(sections, options.siblingGap);
  return {
    tree,
    width:
      tree.item.width +
      (sections.length > 0 ? options.horizontalGap + stacked.width : 0),
    height: Math.max(tree.item.height, stacked.height),
    childrenWidth: stacked.width,
    childrenHeight: stacked.height,
    sections,
  };
}

interface MutableBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function placeMeasured(
  measured: MeasuredTree,
  originX: number,
  originY: number,
  positions: Map<string, { x: number; y: number }>,
  bounds: MutableBounds,
  options: Required<ArrangeLayoutOptions>,
) {
  const { item } = measured.tree;
  const nodeX = originX;
  const nodeY = originY + (measured.height - item.height) / 2;
  positions.set(item.id, { x: nodeX, y: nodeY });
  bounds.left = Math.min(bounds.left, nodeX);
  bounds.top = Math.min(bounds.top, nodeY);
  bounds.right = Math.max(bounds.right, nodeX + item.width);
  bounds.bottom = Math.max(bounds.bottom, nodeY + item.height);

  if (measured.sections.length === 0) return;
  const childrenX = nodeX + item.width + options.horizontalGap;
  const childrenTop =
    originY + (measured.height - measured.childrenHeight) / 2;
  let cursorY = childrenTop;
  for (const section of measured.sections) {
    for (const block of section.blocks) {
      placeMeasured(
        block.measured,
        childrenX + block.x,
        cursorY + block.y,
        positions,
        bounds,
        options,
      );
    }
    cursorY += section.height + options.siblingGap;
  }
}

export function layoutArrangeForest(
  roots: ArrangeLayoutTree[],
  overrides: ArrangeLayoutOptions = {},
): ArrangeLayoutResult {
  const options = { ...DEFAULT_ARRANGE_LAYOUT_OPTIONS, ...overrides };
  const measuredRoots = [...roots]
    .sort(compareTrees)
    .map((root) => measureTree(root, options));
  const sections = buildSections(measuredRoots, options);
  const positions = new Map<string, { x: number; y: number }>();
  const bounds: MutableBounds = {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  };

  let cursorY = 0;
  for (const section of sections) {
    for (const block of section.blocks) {
      placeMeasured(
        block.measured,
        block.x,
        cursorY + block.y,
        positions,
        bounds,
        options,
      );
    }
    cursorY += section.height + options.rootGap;
  }

  if (positions.size === 0) {
    return { positions, bounds: { x: 0, y: 0, width: 0, height: 0 } };
  }
  return {
    positions,
    bounds: {
      x: bounds.left,
      y: bounds.top,
      width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top,
    },
  };
}
