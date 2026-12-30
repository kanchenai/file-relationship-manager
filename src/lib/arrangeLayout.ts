/**
 * Layout engine for the "整理" command.
 *
 * Each parent keeps its children on the side of the connection: left groups
 * sit to the left and right groups sit to the right, and each group runs from
 * top to bottom starting at the parent's top edge. Each side group is a single
 * column; preview nodes (images, text content and notes) may be horizontally
 * staggered inside it. Children without a recorded side keep the legacy
 * centred layout, where preview nodes can still form a compact local grid.
 */

export type ArrangeLayoutKind = 'ordinary' | 'file' | 'text' | 'note';
export type ArrangeLayoutDirection = 'left-to-right' | 'top-to-bottom';
export type ArrangeLayoutSide = 'left' | 'right';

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
  /** Current parent-side connection of this node. Omit for centered children. */
  side?: ArrangeLayoutSide;
}

export interface ArrangeLayoutOptions {
  direction?: ArrangeLayoutDirection;
  /** Gap between a node and its descendant block along the level axis. */
  levelGap?: number;
  /** Gap between normal sibling subtrees along the sibling axis. */
  siblingGap?: number;
  /** Vertical gap between root subtrees. */
  rootGap?: number;
  /** Gaps inside a packed preview group. */
  previewColumnGap?: number;
  previewRowGap?: number;
  /** Horizontal offset used to stagger preview nodes inside one side column. */
  previewStagger?: number;
  /** Upper bound on the number of local preview columns. */
  maxPreviewColumns?: number;
}

export interface ArrangeLayoutResult {
  positions: Map<string, { x: number; y: number }>;
  bounds: { x: number; y: number; width: number; height: number };
}

export const DEFAULT_ARRANGE_LAYOUT_OPTIONS: Required<ArrangeLayoutOptions> = {
  direction: 'top-to-bottom',
  levelGap: 80,
  siblingGap: 32,
  rootGap: 64,
  previewColumnGap: 20,
  previewRowGap: 16,
  previewStagger: 24,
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

interface TopDownGroup {
  sections: Section[];
  width: number;
  height: number;
  direction: ArrangeLayoutDirection;
}

interface TopDownLayout {
  nodeX: number;
  nodeY: number;
  groups: { group: TopDownGroup; x: number; y: number }[];
}

interface MeasuredTree {
  tree: ArrangeLayoutTree;
  width: number;
  height: number;
  childrenWidth: number;
  childrenHeight: number;
  sections: Section[];
  topDown: TopDownLayout | null;
}

function compareTrees(
  a: ArrangeLayoutTree,
  b: ArrangeLayoutTree,
  direction: ArrangeLayoutDirection,
): number {
  if (direction === 'top-to-bottom') {
    return (
      a.item.x - b.item.x ||
      a.item.y - b.item.y ||
      a.item.id.localeCompare(b.item.id)
    );
  }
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
  direction: ArrangeLayoutDirection,
): { width: number; height: number } {
  if (direction === 'top-to-bottom') {
    return {
      width: sections.reduce(
        (sum, section, index) => sum + section.width + (index > 0 ? gap : 0),
        0,
      ),
      height: sections.reduce((max, section) => Math.max(max, section.height), 0),
    };
  }
  return {
    width: sections.reduce((max, section) => Math.max(max, section.width), 0),
    height: sections.reduce(
      (sum, section, index) => sum + section.height + (index > 0 ? gap : 0),
      0,
    ),
  };
}

function measureTopDownGroup(
  measuredChildren: MeasuredTree[],
  options: Required<ArrangeLayoutOptions>,
  direction: ArrangeLayoutDirection,
): TopDownGroup | null {
  if (measuredChildren.length === 0) return null;
  const measured = [...measuredChildren].sort((a, b) =>
    compareTrees(a.tree, b.tree, direction),
  );
  const sections = buildSections(measured, options);
  const stacked = stackSections(sections, options.siblingGap, direction);
  return { sections, ...stacked, direction };
}

function measureSideColumn(
  measuredChildren: MeasuredTree[],
  options: Required<ArrangeLayoutOptions>,
): TopDownGroup | null {
  if (measuredChildren.length === 0) return null;
  const measured = [...measuredChildren].sort((a, b) =>
    compareTrees(a.tree, b.tree, 'left-to-right'),
  );
  let previewIndex = 0;
  const sections = measured.map((child) => {
    let x = 0;
    if (child.tree.item.preview) {
      if (previewIndex % 2 === 1) x = options.previewStagger;
      previewIndex++;
    }
    return {
      width: x + child.width,
      height: child.height,
      blocks: [{ measured: child, x, y: 0 }],
    };
  });
  const stacked = stackSections(sections, options.siblingGap, 'left-to-right');
  return { sections, ...stacked, direction: 'left-to-right' };
}

function measureTree(
  tree: ArrangeLayoutTree,
  options: Required<ArrangeLayoutOptions>,
): MeasuredTree {
  const measuredChildren = [...tree.children]
    .sort((a, b) => compareTrees(a, b, options.direction))
    .map((child) => measureTree(child, options));

  if (options.direction === 'top-to-bottom') {
    const allChildrenHaveSides =
      measuredChildren.length > 0 &&
      measuredChildren.every((child) => child.tree.side !== undefined);
    if (allChildrenHaveSides) {
      const left = measureSideColumn(
        measuredChildren.filter((child) => child.tree.side === 'left'),
        options,
      );
      const right = measureSideColumn(
        measuredChildren.filter((child) => child.tree.side === 'right'),
        options,
      );
      const width = tree.item.width;
      const height = tree.item.height;
      const gap = options.siblingGap;
      const nodeX = left ? left.width + gap : 0;
      const rightX = right ? nodeX + width + gap : null;
      const blockWidth =
        nodeX + width + (right ? gap + right.width : 0);
      const blockHeight = Math.max(
        height,
        left?.height ?? 0,
        right?.height ?? 0,
      );
      const nodeY = 0;
      const topDownGroups: { group: TopDownGroup; x: number; y: number }[] = [];
      if (left) {
        topDownGroups.push({
          group: left,
          x: 0,
          y: 0,
        });
      }
      if (right && rightX !== null) {
        topDownGroups.push({
          group: right,
          x: rightX,
          y: 0,
        });
      }
      return {
        tree,
        width: blockWidth,
        height: blockHeight,
        childrenWidth: 0,
        childrenHeight: blockHeight,
        sections: [],
        topDown: { nodeX, nodeY, groups: topDownGroups },
      };
    }

    const groups: Record<'left' | 'center' | 'right', MeasuredTree[]> = {
      left: [],
      center: [],
      right: [],
    };
    for (const child of measuredChildren) {
      groups[child.tree.side ?? 'center'].push(child);
    }
    const left = measureTopDownGroup(groups.left, options, 'top-to-bottom');
    const center = measureTopDownGroup(groups.center, options, 'top-to-bottom');
    const right = measureTopDownGroup(groups.right, options, 'top-to-bottom');
    const width = tree.item.width;
    const height = tree.item.height;
    const gap = options.siblingGap;
    const centerX = center ? (width - center.width) / 2 : null;
    const leftEnd = left
      ? Math.min(-gap, centerX === null ? -gap : centerX - gap)
      : null;
    const leftX = left && leftEnd !== null ? leftEnd - left.width : null;
    const rightX = right
      ? Math.max(
          width + gap,
          center && centerX !== null
            ? centerX + center.width + gap
            : width + gap,
        )
      : null;

    let minX = 0;
    let maxX = width;
    if (leftX !== null && left) {
      minX = Math.min(minX, leftX);
      maxX = Math.max(maxX, leftX + left.width);
    }
    if (centerX !== null && center) {
      minX = Math.min(minX, centerX);
      maxX = Math.max(maxX, centerX + center.width);
    }
    if (rightX !== null && right) {
      minX = Math.min(minX, rightX);
      maxX = Math.max(maxX, rightX + right.width);
    }
    const maxGroupHeight = Math.max(
      left?.height ?? 0,
      center?.height ?? 0,
      right?.height ?? 0,
    );
    const hasGroups = left !== null || center !== null || right !== null;
    const topDownGroups: { group: TopDownGroup; x: number; y: number }[] = [];
    if (left && leftX !== null) {
      topDownGroups.push({
        group: left,
        x: leftX - minX,
        y: height + options.levelGap,
      });
    }
    if (center && centerX !== null) {
      topDownGroups.push({
        group: center,
        x: centerX - minX,
        y: height + options.levelGap,
      });
    }
    if (right && rightX !== null) {
      topDownGroups.push({
        group: right,
        x: rightX - minX,
        y: height + options.levelGap,
      });
    }

    return {
      tree,
      width: maxX - minX,
      height:
        height + (hasGroups ? options.levelGap + maxGroupHeight : 0),
      childrenWidth: 0,
      childrenHeight: maxGroupHeight,
      sections: [],
      topDown: {
        nodeX: -minX,
        nodeY: 0,
        groups: topDownGroups,
      },
    };
  }

  const sections = buildSections(measuredChildren, options);
  const stacked = stackSections(sections, options.siblingGap, 'left-to-right');
  return {
    tree,
    width:
      tree.item.width +
      (sections.length > 0 ? options.levelGap + stacked.width : 0),
    height: Math.max(tree.item.height, stacked.height),
    childrenWidth: stacked.width,
    childrenHeight: stacked.height,
    sections,
    topDown: null,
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
  if (options.direction === 'top-to-bottom') {
    const layout = measured.topDown;
    if (!layout) return;
    const nodeX = originX + layout.nodeX;
    const nodeY = originY + layout.nodeY;
    positions.set(item.id, { x: nodeX, y: nodeY });
    bounds.left = Math.min(bounds.left, nodeX);
    bounds.top = Math.min(bounds.top, nodeY);
    bounds.right = Math.max(bounds.right, nodeX + item.width);
    bounds.bottom = Math.max(bounds.bottom, nodeY + item.height);
    for (const { group, x, y } of layout.groups) {
      const groupX = originX + x;
      const groupY = originY + y;
      if (group.direction === 'left-to-right') {
        let cursorY = groupY;
        for (const section of group.sections) {
          for (const block of section.blocks) {
            placeMeasured(
              block.measured,
              groupX + block.x,
              cursorY + block.y,
              positions,
              bounds,
              options,
            );
          }
          cursorY += section.height + options.siblingGap;
        }
      } else {
        let cursorX = groupX;
        for (const section of group.sections) {
          for (const block of section.blocks) {
            placeMeasured(
              block.measured,
              cursorX + block.x,
              groupY + block.y,
              positions,
              bounds,
              options,
            );
          }
          cursorX += section.width + options.siblingGap;
        }
      }
    }
    return;
  }

  const nodeX = originX;
  const nodeY = originY + (measured.height - item.height) / 2;
  positions.set(item.id, { x: nodeX, y: nodeY });
  bounds.left = Math.min(bounds.left, nodeX);
  bounds.top = Math.min(bounds.top, nodeY);
  bounds.right = Math.max(bounds.right, nodeX + item.width);
  bounds.bottom = Math.max(bounds.bottom, nodeY + item.height);

  if (measured.sections.length === 0) return;
  const childrenX = nodeX + item.width + options.levelGap;
  const childrenY =
    originY + (measured.height - measured.childrenHeight) / 2;
  let cursorY = childrenY;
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
    .sort((a, b) => compareTrees(a, b, options.direction))
    .map((root) => measureTree(root, options));
  const sections = buildSections(measuredRoots, options);
  const positions = new Map<string, { x: number; y: number }>();
  const bounds: MutableBounds = {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
    bottom: Number.NEGATIVE_INFINITY,
  };

  if (options.direction === 'top-to-bottom') {
    let cursorX = 0;
    for (const section of sections) {
      for (const block of section.blocks) {
        placeMeasured(
          block.measured,
          cursorX + block.x,
          block.y,
          positions,
          bounds,
          options,
        );
      }
      cursorX += section.width + options.rootGap;
    }
  } else {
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
