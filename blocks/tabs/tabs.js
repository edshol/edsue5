/*
 * タブ（Tabs）ブロック
 *
 * ■ このブロックがすること
 *   ボタンを押すと、中身が切りかわる「タブ」を作ります。
 *
 * ■ たとえ話（この先のコメントでも使います）
 *   ・棚（たな）     … Tabs ブロック全体
 *   ・引き出し       … 1つ1つの Tab（中に「タブ名」「画像」「本文」が入っている）
 *   ・名札（なふだ） … 画面の上にならぶタブのボタン
 *   ・シール         … Universal Editor（UE）が使う目印。
 *                      HTML の「data-aue-〇〇」「data-richtext-〇〇」という属性のこと。
 *                      UE は、このシールを見て「ここを書きかえたら、どの引き出しの
 *                      どの中身に保存するか」を決めています。
 *
 * ■ もとの HTML（1つの引き出し＝1行）
 *   <div>                     ← 引き出し（Tab）
 *     <div>タブ名</div>       ← 1つめのマス
 *     <div>画像</div>         ← 2つめのマス
 *     <div>本文</div>         ← 3つめのマス
 *   </div>
 *
 * ■ 気をつけていること
 *   ・シールは、はがしたり、ちがう場所にはったりしない。
 *     まちがえると、UE で書いた内容がちがう場所に保存されてしまいます。
 */

// このページにタブの棚が何こあるかを数えます。
// 棚が2こあっても、ボタンやパネルの番号（id）が同じにならないようにするためです。
let tabsBlockCount = 0;

// UE のシール（data-aue-〇〇 / data-richtext-〇〇）を見分けるためのルール
const UE_ATTR = /^data-(aue|richtext)-/;
// 「画像ファイルの URL か？」を見分けるためのルール（.jpg や .png などで終わるもの）
const IMAGE_URL = /\.(jpe?g|png|gif|webp|avif|svg)(\?|#|\/|$)/i;

/**
 * マスの中から「画像ファイルへのリンク」をさがします。
 * UE は、画像を <img>（絵）ではなく、リンク（<a href="〇〇.jpg">）で
 * 出してくることがあるからです。
 */
function findImageLink(cell) {
  return [...cell.querySelectorAll('a[href]')].find((a) => IMAGE_URL.test(a.getAttribute('href')));
}

/**
 * 要素と、その中にあるすべての要素から、UE のシールをはがします。
 * 名札（ボタン）を作るときに使います。
 */
function stripInstrumentation(el) {
  [el, ...el.querySelectorAll('*')].forEach((node) => {
    [...node.attributes]
      .filter(({ name }) => UE_ATTR.test(name))
      .forEach(({ name }) => node.removeAttribute(name));
  });
}

/**
 * 1つの引き出しの中から「タブ名」「画像」「本文」のマスを見つけます。
 *
 * ・UE の中では、シールにかいてある名前（tabname / image / text）で見つけます。
 *   新しく作ったばかりで中身が空っぽでも、まちがえません。
 * ・公開ページにはシールがないので、ならび順（1つめ＝タブ名、2つめ＝画像、
 *   3つめ＝本文）で見つけます。
 */
function getCells(row) {
  const cells = [...row.children];
  // シールがはってある要素をさがして、それが入っているマスを返します
  const cellOf = (selector) => {
    const el = row.querySelector(selector);
    return el ? cells.find((cell) => cell === el || cell.contains(el)) : undefined;
  };
  // タブ名：シールで見つからなければ、1つめのマス
  const name = cellOf('[data-aue-prop="tabname"]') || cells[0];
  // 画像：シール → 絵が入っているマス → 2つめのマス、の順にさがします
  const image = cellOf('[data-aue-prop="image"]')
    || cells.find((cell) => cell !== name && (cell.querySelector('picture, img') || findImageLink(cell)))
    || (cells.length > 2 ? cells[1] : undefined);
  // 本文：シール → タブ名でも画像でもない、のこりのマス
  const text = cellOf('[data-richtext-prop="text"], [data-aue-prop="text"]')
    || cells.filter((cell) => cell !== name && cell !== image).pop();
  return { name, image, text };
}

/**
 * 画像がリンク（<a href="〇〇.jpg">）で来たときに、本物の絵（<img>）に取りかえます。
 * リンクにはってあったシールは、新しい絵にはりかえます。
 * こうすると、UE でクリックして画像を差しかえることもできます。
 */
function linkToImage(cell) {
  // マスがない、またはもう絵が入っているなら、何もしません
  if (!cell || cell.querySelector('img')) return;
  const link = findImageLink(cell);
  if (!link) return;
  const img = document.createElement('img');
  img.src = link.getAttribute('href');
  img.alt = link.getAttribute('title') || '';
  img.loading = 'lazy';
  // シールは、リンクそのものか、リンクをつつんでいる <p> にはってあることがあります。
  // リンクだけが入った <p> なら、<p> ごと取りかえます。
  const parent = link.parentElement;
  const wrapper = parent !== cell && parent.textContent.trim() === link.textContent.trim()
    ? parent : link;
  // シールを新しい絵にはりかえます
  [wrapper, link].forEach((el) => [...el.attributes]
    .filter(({ name }) => UE_ATTR.test(name))
    .forEach(({ name, value }) => { img.setAttribute(name, value); }));
  const picture = document.createElement('picture');
  picture.append(img);
  wrapper.replaceWith(picture);
}

/**
 * 【UE の中だけ】画像と本文の「書きこむ場所」を用意します。
 *
 * 新しい Tab は画像や本文が空っぽのことがあります。空っぽだと、画面の上に
 * クリックできる場所がなくて、画像や本文を入れられません。
 * そこで、
 *   ・空の画像には、点線のわく（tabs.css の .tabs-placeholder-image）を出す
 *   ・空の本文には、点線のわく（tabs.css の .tabs-placeholder-text）を出す
 *   ・シールがついていないときは、「この Tab の image / text だよ」というシールをはる
 * をします。
 */
function addEditablePlaceholders(row, cells) {
  let { image, text } = cells;
  // 画像のマスがなければ作ります
  if (!image) {
    image = document.createElement('div');
    row.prepend(image);
  }
  // 画像のマスが本当に空っぽのときだけ、点線のわくを入れます。
  // もう画像が入っているときは、上書きしません（大事な画像を消さないため）。
  let img = image.querySelector('img');
  if (!img && !image.textContent.trim()) {
    img = document.createElement('img');
    img.alt = '';
    img.className = 'tabs-placeholder-image';
    image.replaceChildren(img);
  }
  // 最初から入っているサンプル画像には、シールがついていないことがあります。
  // シールがないと、UE の左のツリーに「Image」が出ず、差しかえもできません。
  // なので、シールが1まいもないときは、絵に「image」のシールをはります。
  if (img && !image.matches('[data-aue-prop]') && !image.querySelector('[data-aue-prop]')) {
    img.dataset.aueProp = 'image';
    img.dataset.aueType = 'media';
    img.dataset.aueLabel = 'Image';
  }
  // 本文のマスがなければ作ります
  if (!text) {
    text = document.createElement('div');
    row.append(text);
  }
  // 本文にシールがついていなければ、「text」のシールをはります
  if (!text.matches('[data-aue-prop], [data-richtext-prop]')
    && !text.querySelector('[data-aue-prop], [data-richtext-prop]')) {
    text.dataset.aueProp = 'text';
    text.dataset.aueType = 'richtext';
    text.dataset.aueLabel = 'Text';
  }
  // 本文が空っぽなら、点線のわくを出します
  if (!text.textContent.trim()) text.classList.add('tabs-placeholder-text');
  return { ...cells, image, text };
}

/**
 * 本文が <p> などでつつまれていないとき、<p> でつつみます。
 * 中身を「書き直す」のではなく「そのまま箱にうつす」ので、シールはそのまま残ります。
 */
function wrapInlineContent(cell) {
  // 空っぽなら何もしません
  if (!cell || !cell.textContent.trim()) return;
  // もう <p> や見出しなどでつつまれていれば、何もしません
  if (cell.querySelector('p, h1, h2, h3, h4, h5, h6, ul, ol, div, picture')) return;
  const p = document.createElement('p');
  p.append(...cell.childNodes);
  cell.append(p);
}

/**
 * ここがスタート地点です。ページを表示するとき（UE で何かを書きかえたときも）、
 * タブの棚ごとに1回よばれます。
 */
/*
 * 【UE の中だけ】棚（Tabs）ごとのメモ帳。
 * UE で何かを書きかえると、棚はまるごと作り直されます。
 * そこで、作り直す前の「引き出しの住所の一覧」と「それぞれの中身」をメモしておき、
 * 作り直したあとにくらべて、どの引き出しを開くかを決めます。
 *  ・新しくふえた引き出し（New Tab・複製）があれば → それを開く（すぐ編集できるように）
 *  ・棚のプロパティ「Show tab」で番号をえらんだら → その番号の引き出しを開く
 *  ・中身が書きかわった引き出しがあれば          → それを開く（右側で直したタブが見えるように）
 *  ・どちらもなければ                            → さっきまで開いていた引き出しを開く
 */
const shelfMemos = new Map();

export default async function decorate(block) {
  // この棚の番号を決めます（tabs-1, tabs-2, …）
  tabsBlockCount += 1;
  const blockId = `tabs-${tabsBlockCount}`;
  // 棚の住所（UE の中だけ）と、作り直す前のメモ
  const shelfKey = block.dataset.aueResource;
  const memo = (shelfKey && shelfMemos.get(shelfKey)) || null;
  // 【UE の中だけ】棚のプロパティ「Show tab」で選んだ番号（Tab 2 → 2）。選んでいなければ 0。
  // UE は選んだ値を棚の名前（class）に show-tab-2 のようにつけてくれます。
  const showClass = [...block.classList].find((c) => /^show-tab-\d+$/.test(c));
  const showTab = showClass ? Number(showClass.replace('show-tab-', '')) : 0;
  // 作りかえる前の、それぞれの引き出しの中身（くらべるために、そのままの形で写しておきます）
  const contents = Object.fromEntries([...block.children]
    .filter((row) => row.dataset.aueResource)
    .map((row) => [row.dataset.aueResource, row.innerHTML]));
  // 棚が入っているセクション。どのタブを開いていたかを、ここにメモしておきます。
  const section = block.closest('.section');

  // 名札（ボタン）をならべる入れものを作ります
  const tablist = document.createElement('div');
  tablist.className = 'tabs-list';
  tablist.setAttribute('role', 'tablist');

  // 引き出し（Tab）を1つずつ見ていきます
  const tabs = [...block.children].map((row, i) => {
    // タブ名・画像・本文のマスを見つけます
    let cells = getCells(row);
    // 画像がリンクで来ていたら、絵に取りかえます
    linkToImage(cells.image);
    // UE の中なら（引き出しにシールがあれば）、書きこむ場所を用意します
    if (row.dataset.aueResource) cells = addEditablePlaceholders(row, cells);
    const { name, image, text } = cells;
    // この引き出しの番号（tabs-1-panel-1 など）。ほかと重ならない番号にします。
    const id = `${blockId}-panel-${i + 1}`;

    // ── 名札（ボタン）を作ります ──
    // タブ名の「文字だけ」をうつして、シールははがします。
    // シールごとうつすと、名札は棚の上にあるので、UE がタブ名を
    // 引き出し（Tab）ではなく棚（Tabs）に保存してしまいます。
    const button = document.createElement('button');
    button.className = 'tabs-tab';
    button.id = `tab-${id}`;
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', id);
    if (name) {
      button.innerHTML = name.innerHTML;
      stripInstrumentation(button);
      // タブ名は名札にうつしたので、引き出しの中からは取りのぞきます
      name.remove();
    }
    // タブ名が空っぽなら「Tab 3」のような名前をつけます
    if (!button.textContent.trim()) button.textContent = `Tab ${i + 1}`;

    // ── 中身（パネル）を整えます ──
    // 引き出しそのものをパネルとして使います。
    // 引き出しにはってある「この Tab だよ」というシールを、動かさないためです。
    row.className = 'tabs-panel';
    row.id = id;
    row.setAttribute('role', 'tabpanel');
    row.setAttribute('aria-labelledby', button.id);
    // 見た目（tabs.css）で使う名前をつけます
    image?.classList.add('tabs-panel-image');
    text?.classList.add('tabs-panel-text');
    wrapInlineContent(text);

    tablist.append(button);
    // どのタブを開いていたかをおぼえるための名前（key）。
    // UE の中では、引き出しの住所（data-aue-resource）を使います。
    // 住所は、UE が画面を作り直しても変わらないからです。
    return { button, panel: row, key: row.dataset.aueResource || id };
  });

  // index 番目のタブを開いて、ほかのタブはかくします
  const select = (index) => {
    tabs.forEach(({ button, panel }, i) => {
      button.setAttribute('aria-selected', i === index);
      panel.setAttribute('aria-hidden', i !== index);
    });
    // どのタブを開いたかを、セクションと棚のメモ帳にメモしておきます
    if (section && tabs[index]) section.dataset.tabsSelected = tabs[index].key;
    if (shelfKey) {
      shelfMemos.set(shelfKey, {
        keys: tabs.map(({ key }) => key), contents, showTab, selected: tabs[index]?.key,
      });
    }
  };

  // 名札をクリックしたら、そのタブを開きます
  tabs.forEach(({ button }, i) => button.addEventListener('click', () => select(i)));

  // UE で何かを書きかえると、棚がまるごと作り直されます。
  // そのとき、メモ帳を見て、どのタブを開くかを決めます（くわしくは shelfMemos の説明を見てね）。
  const indexOf = (key) => tabs.findIndex((tab) => tab.key === key);
  let index = -1;
  if (memo) {
    // 1. 新しくふえた引き出し
    index = tabs.findIndex(({ key }) => !memo.keys.includes(key));
    // 2. 棚のプロパティ「Show tab」で、ちがう番号をえらんだ
    if (index < 0 && showTab && memo.showTab !== showTab && showTab <= tabs.length) {
      index = showTab - 1;
    }
    // 3. 中身が書きかわった引き出し
    if (index < 0) {
      index = tabs.findIndex(({ key }) => key in memo.contents
        && memo.contents[key] !== contents[key]);
    }
    // 4. さっきまで開いていた引き出し
    if (index < 0) index = indexOf(memo.selected);
  }
  // UE ではじめて表示するときは、「Show tab」でえらんである番号のタブを開きます
  if (!memo && shelfKey && showTab && showTab <= tabs.length) index = showTab - 1;
  // メモ帳がないとき（公開ページなど）は、セクションのメモを見ます。なければ1つめを開きます。
  if (index < 0) index = indexOf(section?.dataset.tabsSelected);
  select(index >= 0 ? index : 0);

  // 【UE の中だけ】ツリーで Tab をえらんだら、そのタブを開きます。
  // 知らせ（event）に住所が書いていないときは、知らせが届いた場所から住所を調べます。
  block.addEventListener('aue:ui-select', (event) => {
    const { detail = {} } = event;
    if (detail.selected === false) return;
    const resource = detail.resource
      || event.target?.closest?.('.tabs-panel')?.dataset.aueResource;
    const found = indexOf(resource);
    if (found >= 0) select(found);
  });

  // 名札のならびを、棚のいちばん上に置きます
  block.prepend(tablist);
}
