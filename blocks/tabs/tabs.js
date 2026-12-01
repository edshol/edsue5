// Number of tabs blocks on the page, used to keep element ids unique.
let tabsBlockCount = 0;

const UE_ATTR = /^data-(aue|richtext)-/;
const IMAGE_URL = /\.(jpe?g|png|gif|webp|avif|svg)(\?|#|\/|$)/i;

/** Returns a link in the cell that points to an image file (UE may render images as links). */
function findImageLink(cell) {
  return [...cell.querySelectorAll('a[href]')].find((a) => IMAGE_URL.test(a.getAttribute('href')));
}

/** Removes Universal Editor instrumentation from an element and all its descendants. */
function stripInstrumentation(el) {
  [el, ...el.querySelectorAll('*')].forEach((node) => {
    [...node.attributes]
      .filter(({ name }) => UE_ATTR.test(name))
      .forEach(({ name }) => node.removeAttribute(name));
  });
}

/**
 * Returns the cells of a tab row: { name, image, text }.
 * In Universal Editor the cells are found by their instrumentation (data-aue-prop /
 * data-richtext-prop), so a new tab with empty fields still maps correctly.
 * On publish the order of the model fields is used: tabname, image, text.
 */
function getCells(row) {
  const cells = [...row.children];
  const cellOf = (selector) => {
    const el = row.querySelector(selector);
    return el ? cells.find((cell) => cell === el || cell.contains(el)) : undefined;
  };
  const name = cellOf('[data-aue-prop="tabname"]') || cells[0];
  const image = cellOf('[data-aue-prop="image"]')
    || cells.find((cell) => cell !== name && (cell.querySelector('picture, img') || findImageLink(cell)))
    || (cells.length > 2 ? cells[1] : undefined);
  const text = cellOf('[data-richtext-prop="text"], [data-aue-prop="text"]')
    || cells.filter((cell) => cell !== name && cell !== image).pop();
  return { name, image, text };
}

/**
 * When the image is rendered as a link to the asset (e.g. a template default in UE),
 * replace the link with an <img>, keeping its UE instrumentation so it stays editable.
 */
function linkToImage(cell) {
  if (!cell || cell.querySelector('img')) return;
  const link = findImageLink(cell);
  if (!link) return;
  const img = document.createElement('img');
  img.src = link.getAttribute('href');
  img.alt = link.getAttribute('title') || '';
  img.loading = 'lazy';
  // instrumentation can be on the link or on the <p> that wraps it
  const parent = link.parentElement;
  const wrapper = parent !== cell && parent.textContent.trim() === link.textContent.trim()
    ? parent : link;
  [wrapper, link].forEach((el) => [...el.attributes]
    .filter(({ name }) => UE_ATTR.test(name))
    .forEach(({ name, value }) => { img.setAttribute(name, value); }));
  const picture = document.createElement('picture');
  picture.append(img);
  wrapper.replaceWith(picture);
}

/**
 * Universal Editor only: a new Tab has an empty image and text, so there is nothing to click
 * in the canvas. Make sure both cells exist and carry the instrumentation of the Tab item's
 * fields, and show them as drop / click areas (see tabs.css).
 */
function addEditablePlaceholders(row, cells) {
  let { image, text } = cells;
  if (!image) {
    image = document.createElement('div');
    row.prepend(image);
  }
  // only an empty cell gets the placeholder; never replace an image that is already there
  let img = image.querySelector('img');
  if (!img && !image.textContent.trim()) {
    img = document.createElement('img');
    img.alt = '';
    img.className = 'tabs-placeholder-image';
    image.replaceChildren(img);
  }
  // A default image from the template can come without instrumentation; without it the
  // image is missing from the content tree and cannot be changed in the canvas.
  if (img && !image.matches('[data-aue-prop]') && !image.querySelector('[data-aue-prop]')) {
    img.dataset.aueProp = 'image';
    img.dataset.aueType = 'media';
    img.dataset.aueLabel = 'Image';
  }
  if (!text) {
    text = document.createElement('div');
    row.append(text);
  }
  if (!text.matches('[data-aue-prop], [data-richtext-prop]')
    && !text.querySelector('[data-aue-prop], [data-richtext-prop]')) {
    text.dataset.aueProp = 'text';
    text.dataset.aueType = 'richtext';
    text.dataset.aueLabel = 'Text';
  }
  if (!text.textContent.trim()) text.classList.add('tabs-placeholder-text');
  return { ...cells, image, text };
}

/** Wraps loose inline content in a <p> by moving nodes, so instrumentation is kept. */
function wrapInlineContent(cell) {
  if (!cell || !cell.textContent.trim()) return;
  if (cell.querySelector('p, h1, h2, h3, h4, h5, h6, ul, ol, div, picture')) return;
  const p = document.createElement('p');
  p.append(...cell.childNodes);
  cell.append(p);
}

export default async function decorate(block) {
  tabsBlockCount += 1;
  const blockId = `tabs-${tabsBlockCount}`;
  const section = block.closest('.section');

  const tablist = document.createElement('div');
  tablist.className = 'tabs-list';
  tablist.setAttribute('role', 'tablist');

  const tabs = [...block.children].map((row, i) => {
    let cells = getCells(row);
    linkToImage(cells.image);
    if (row.dataset.aueResource) cells = addEditablePlaceholders(row, cells);
    const { name, image, text } = cells;
    const id = `${blockId}-panel-${i + 1}`;

    // Tab button: copy the label only. If the instrumentation of the "tabname" cell were
    // copied, UE would save the value onto the Tabs block instead of the Tab item.
    const button = document.createElement('button');
    button.className = 'tabs-tab';
    button.id = `tab-${id}`;
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', id);
    if (name) {
      button.innerHTML = name.innerHTML;
      stripInstrumentation(button);
      name.remove();
    }
    if (!button.textContent.trim()) button.textContent = `Tab ${i + 1}`;

    // Tab panel: the row itself, so the Tab item instrumentation stays where UE expects it.
    row.className = 'tabs-panel';
    row.id = id;
    row.setAttribute('role', 'tabpanel');
    row.setAttribute('aria-labelledby', button.id);
    image?.classList.add('tabs-panel-image');
    text?.classList.add('tabs-panel-text');
    wrapInlineContent(text);

    tablist.append(button);
    // In UE the item resource is stable across re-renders, so use it to remember the selection.
    return { button, panel: row, key: row.dataset.aueResource || id };
  });

  const select = (index) => {
    tabs.forEach(({ button, panel }, i) => {
      button.setAttribute('aria-selected', i === index);
      panel.setAttribute('aria-hidden', i !== index);
    });
    if (section && tabs[index]) section.dataset.tabsSelected = tabs[index].key;
  };

  tabs.forEach(({ button }, i) => button.addEventListener('click', () => select(i)));

  // keep the selected tab when UE re-renders the block after an edit
  const prevIndex = tabs.findIndex(({ key }) => key === section?.dataset.tabsSelected);
  select(prevIndex >= 0 ? prevIndex : 0);

  // Universal Editor: open the tab whose item is selected in the content tree
  block.addEventListener('aue:ui-select', (event) => {
    const { resource, selected } = event.detail || {};
    if (!selected) return;
    const index = tabs.findIndex(({ panel }) => panel.dataset.aueResource === resource);
    if (index >= 0) select(index);
  });

  block.prepend(tablist);
}
