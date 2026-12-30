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
): ArrangeLayoutTree {
  return { item: arrangeItem, children };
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
      { horizontalGap: 50, siblingGap: 20, rootGap: 40 },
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
        horizontalGap: 30,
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
      { horizontalGap: 30, siblingGap: 20, previewColumnGap: 10, previewRowGap: 8, rootGap: 40 },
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
      { rootGap: 30 },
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
        horizontalGap: 30,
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
});
