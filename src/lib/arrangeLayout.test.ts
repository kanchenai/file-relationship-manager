import { describe, expect, it } from 'vitest';
import {
  layoutArrangeForest,
  type ArrangeLayoutItem,
  type ArrangeLayoutTree,
} from './arrangeLayout';

function item(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  preview = false,
): ArrangeLayoutItem {
  return {
    id,
    kind: preview ? 'file' : 'ordinary',
    preview,
    width,
    height,
    x,
    y,
  };
}

function tree(
  arrangeItem: ArrangeLayoutItem,
  children: ArrangeLayoutTree[] = [],
  side?: 'left' | 'right',
): ArrangeLayoutTree {
  return { item: arrangeItem, children, ...(side ? { side } : {}) };
}

describe('arrangeLayout', () => {
  it('builds a left-to-right tree and centres parents over their children', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 100, 40), [
          tree(item('a', 0, 10, 60, 30)),
          tree(item('b', 0, 100, 60, 30)),
        ]),
      ],
      {
        direction: 'left-to-right',
        levelGap: 50,
        siblingGap: 20,
        rootGap: 40,
      },
    );

    expect(result.positions.get('root')).toEqual({ x: 0, y: 20 });
    expect(result.positions.get('a')).toEqual({ x: 150, y: 0 });
    expect(result.positions.get('b')).toEqual({ x: 150, y: 50 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 210, height: 80 });
  });

  it('packs consecutive preview siblings into local rows', () => {
    const previews = [
      tree(item('a', 0, 0, 100, 40, true)),
      tree(item('b', 0, 50, 100, 80, true)),
      tree(item('c', 0, 100, 100, 40, true)),
      tree(item('d', 0, 150, 100, 80, true)),
    ];
    const result = layoutArrangeForest(
      [tree(item('root', 0, 0, 80, 20), previews)],
      {
        direction: 'left-to-right',
        levelGap: 30,
        siblingGap: 20,
        previewColumnGap: 10,
        previewRowGap: 8,
        rootGap: 40,
        maxPreviewColumns: 2,
      },
    );

    // Two rows of two blocks. Items are vertically staggered by their height.
    expect(result.positions.get('root')).toEqual({ x: 0, y: 74 });
    expect(result.positions.get('a')).toEqual({ x: 110, y: 20 });
    expect(result.positions.get('b')).toEqual({ x: 220, y: 0 });
    expect(result.positions.get('c')).toEqual({ x: 110, y: 108 });
    expect(result.positions.get('d')).toEqual({ x: 220, y: 88 });
  });

  it('keeps preview siblings separate from ordinary subtrees and sorts by y', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 50, 20), [
          tree(item('preview', 0, 100, 80, 60, true)),
          tree(item('branch', 0, 0, 50, 20), [
            tree(item('leaf', 0, 0, 70, 30)),
          ]),
        ]),
      ],
      {
        direction: 'left-to-right',
        levelGap: 30,
        siblingGap: 20,
        previewColumnGap: 10,
        previewRowGap: 8,
        rootGap: 40,
      },
    );

    expect(result.positions.get('root')).toEqual({ x: 0, y: 45 });
    expect(result.positions.get('branch')).toEqual({ x: 80, y: 5 });
    expect(result.positions.get('leaf')).toEqual({ x: 160, y: 0 });
    expect(result.positions.get('preview')).toEqual({ x: 80, y: 50 });
  });

  it('stacks root trees and honours current root order', () => {
    const result = layoutArrangeForest(
      [
        tree(item('lower', 0, 100, 40, 20)),
        tree(item('upper', 0, 0, 40, 20)),
      ],
      { direction: 'left-to-right', rootGap: 30 },
    );

    expect(result.positions.get('upper')).toEqual({ x: 0, y: 0 });
    expect(result.positions.get('lower')).toEqual({ x: 0, y: 50 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 40, height: 70 });
  });

  it('packs preview siblings together even when ordinary siblings sit between them', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 50, 20), [
          tree(item('preview-a', 0, 0, 80, 60, true)),
          tree(item('branch', 0, 10, 50, 20)),
          tree(item('preview-b', 0, 20, 100, 80, true)),
        ]),
      ],
      {
        direction: 'left-to-right',
        levelGap: 30,
        siblingGap: 20,
        previewColumnGap: 10,
        previewRowGap: 8,
        rootGap: 40,
        maxPreviewColumns: 2,
      },
    );

    expect(result.positions.get('root')).toEqual({ x: 0, y: 50 });
    expect(result.positions.get('preview-a')).toEqual({ x: 80, y: 10 });
    expect(result.positions.get('preview-b')).toEqual({ x: 170, y: 0 });
    expect(result.positions.get('branch')).toEqual({ x: 80, y: 100 });
  });

  it('defaults to a top-to-bottom tree', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 100, 40), [
          tree(item('a', 0, 10, 60, 30)),
          tree(item('b', 0, 100, 60, 30)),
        ]),
      ],
      { levelGap: 50, siblingGap: 20, rootGap: 40 },
    );

    expect(result.positions.get('root')).toEqual({ x: 20, y: 0 });
    expect(result.positions.get('a')).toEqual({ x: 0, y: 90 });
    expect(result.positions.get('b')).toEqual({ x: 80, y: 90 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 140, height: 120 });
  });

  it('places top-level roots next to each other with the default direction', () => {
    const result = layoutArrangeForest(
      [
        tree(item('upper', 0, 0, 40, 20)),
        tree(item('lower', 0, 100, 40, 20)),
      ],
      { rootGap: 30 },
    );

    expect(result.positions.get('upper')).toEqual({ x: 0, y: 0 });
    expect(result.positions.get('lower')).toEqual({ x: 70, y: 0 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 110, height: 20 });
  });

  it('centres a top-to-bottom parent over packed preview children', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('a', 0, 0, 100, 40, true)),
          tree(item('b', 0, 100, 100, 80, true)),
        ]),
      ],
      {
        levelGap: 30,
        siblingGap: 20,
        previewColumnGap: 10,
        previewRowGap: 8,
        maxPreviewColumns: 2,
      },
    );

    expect(result.positions.get('root')).toEqual({ x: 65, y: 0 });
    expect(result.positions.get('a')).toEqual({ x: 0, y: 70 });
    expect(result.positions.get('b')).toEqual({ x: 110, y: 50 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 210, height: 130 });
  });

  it('orders top-to-bottom siblings by their current horizontal position', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('right', 100, 0, 50, 20)),
          tree(item('left', 0, 100, 50, 20)),
        ]),
      ],
      { levelGap: 30, siblingGap: 10, rootGap: 40 },
    );

    expect(result.positions.get('left')).toEqual({ x: 0, y: 50 });
    expect(result.positions.get('right')).toEqual({ x: 60, y: 50 });
  });

  it('keeps left-connected children to the left and right-connected children to the right', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('left', 0, 0, 50, 20), [], 'left'),
          tree(item('right', 200, 0, 60, 20), [], 'right'),
        ]),
      ],
      { levelGap: 30, siblingGap: 10, rootGap: 40 },
    );

    expect(result.positions.get('root')).toEqual({ x: 60, y: 0 });
    expect(result.positions.get('left')).toEqual({ x: 0, y: 0 });
    expect(result.positions.get('right')).toEqual({ x: 150, y: 0 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 210, height: 20 });
  });

  it('places a parent left of right-connected children or right of left-connected children', () => {
    const rightOnly = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('right', 0, 0, 60, 20), [], 'right'),
        ]),
      ],
      { levelGap: 30, siblingGap: 10, rootGap: 40 },
    );
    expect(rightOnly.positions.get('root')).toEqual({ x: 0, y: 0 });
    expect(rightOnly.positions.get('right')).toEqual({ x: 90, y: 0 });

    const leftOnly = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('left', 0, 0, 50, 20), [], 'left'),
        ]),
      ],
      { levelGap: 30, siblingGap: 10, rootGap: 40 },
    );
    expect(leftOnly.positions.get('root')).toEqual({ x: 60, y: 0 });
    expect(leftOnly.positions.get('left')).toEqual({ x: 0, y: 0 });
  });

  it('keeps parent-side children in one column and staggers preview nodes', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('left-a', 0, 0, 60, 40, true), [], 'left'),
          tree(item('left-b', 100, 0, 60, 40, true), [], 'left'),
          tree(item('right-a', 300, 0, 60, 40, true), [], 'right'),
        ]),
      ],
      {
        levelGap: 30,
        siblingGap: 10,
        previewColumnGap: 10,
        previewRowGap: 8,
        maxPreviewColumns: 2,
      },
    );

    expect(result.positions.get('root')).toEqual({ x: 94, y: 0 });
    expect(result.positions.get('left-a')).toEqual({ x: 0, y: 0 });
    expect(result.positions.get('left-b')).toEqual({ x: 24, y: 50 });
    expect(result.positions.get('right-a')).toEqual({ x: 184, y: 0 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 244, height: 90 });
  });

  it('stacks each parent-side group from top to bottom', () => {
    const result = layoutArrangeForest(
      [
        tree(item('root', 0, 0, 80, 20), [
          tree(item('left-a', 0, 100, 50, 20), [], 'left'),
          tree(item('left-b', 0, 0, 50, 30), [], 'left'),
        ]),
      ],
      { siblingGap: 10, rootGap: 40 },
    );

    // left-b is above left-a in the current layout, so it stays first.
    expect(result.positions.get('left-b')).toEqual({ x: 0, y: 0 });
    expect(result.positions.get('left-a')).toEqual({ x: 0, y: 40 });
    expect(result.positions.get('root')).toEqual({ x: 60, y: 0 });
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 140, height: 60 });
  });
});
