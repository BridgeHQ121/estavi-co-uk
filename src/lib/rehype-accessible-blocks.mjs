/**
 * Makes scrollable Markdown blocks keyboard-accessible (WCAG 2.1.1 / axe "scrollable-region-focusable"):
 * - <pre> gets tabindex="0" and dir="ltr" (code is always left-to-right, also on RTL pages);
 * - <table> is wrapped in <div class="table-scroll" tabindex="0"> so wide tables scroll on phones.
 * Works on the HAST tree, so no HTML string handling is involved.
 */
export function rehypeAccessibleBlocks() {
  return (tree) => {
    visit(tree, null);
  };
}

function visit(node, parent) {
  if (!node || !Array.isArray(node.children)) return;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type !== 'element') continue;
    if (child.tagName === 'pre') {
      child.properties = { ...child.properties, tabIndex: 0, dir: 'ltr' };
      continue;
    }
    if (child.tagName === 'table' && !(node.type === 'element' && hasClass(node, 'table-scroll'))) {
      node.children[i] = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['table-scroll'], tabIndex: 0 },
        children: [child],
      };
      continue;
    }
    visit(child, node);
  }
  void parent;
}

function hasClass(node, name) {
  const c = node.properties && node.properties.className;
  return Array.isArray(c) ? c.includes(name) : c === name;
}
