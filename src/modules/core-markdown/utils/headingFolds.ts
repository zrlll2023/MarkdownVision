interface HeadingFold {
  start: number;
  end: number;
  level: number;
  collapsed: boolean;
  button?: HTMLButtonElement;
}

const hiddenClass = 'mv-heading-fold-hidden';

/** Only document-level headings delimit sections; headings inside lists or quotes stay in their block. */
export function attachHeadingFolds(body: HTMLElement, onLayoutChange: () => void) {
  const blocks = Array.from(body.children);
  const sections: HeadingFold[] = [];
  const open: HeadingFold[] = [];

  blocks.forEach((block, index) => {
    if (!(block instanceof HTMLElement) || !/^H[1-6]$/.test(block.tagName)) return;
    const level = Number(block.tagName[1]);
    while (open.length && open[open.length - 1].level >= level) {
      open.pop()!.end = index;
    }
    const section = { start: index, end: blocks.length, level, collapsed: false };
    open.push(section);
    sections.push(section);
  });

  const foldable = sections.filter(({ start, end }) => start + 1 < end);
  const blockIndices = new Map(blocks.map((block, index) => [block, index]));

  function updateVisibility() {
    let hiddenUntil = 0;
    let nextSection = 0;
    blocks.forEach((block, index) => {
      block.classList.toggle(hiddenClass, index < hiddenUntil);
      const section = foldable[nextSection];
      if (section?.start !== index) return;
      nextSection++;
      if (section.collapsed) hiddenUntil = Math.max(hiddenUntil, section.end);
      const action = section.collapsed ? '展开章节' : '折叠章节';
      section.button?.setAttribute('aria-expanded', String(!section.collapsed));
      section.button?.setAttribute('aria-label', action);
    });
    onLayoutChange();
  }

  for (const section of foldable) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mv-heading-fold-toggle';
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-label', '折叠章节');
    button.addEventListener('click', () => {
      section.collapsed = !section.collapsed;
      updateVisibility();
    });
    section.button = button;
    blocks[section.start].prepend(button);
  }

  return {
    reveal(target: HTMLElement) {
      let block: Element | null = target;
      while (block && block.parentElement !== body) block = block.parentElement;
      const index = block ? blockIndices.get(block) : undefined;
      if (index === undefined) return;
      let changed = false;
      for (const section of foldable) {
        if (section.collapsed && section.start < index && index < section.end) {
          section.collapsed = false;
          changed = true;
        }
      }
      if (changed) updateVisibility();
    },
    dispose() {
      for (const section of foldable) section.button?.remove();
      for (const block of blocks) block.classList.remove(hiddenClass);
    },
  };
}
