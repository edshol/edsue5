/*
 * Flight Search（フライト検索）ブロック
 *
 * ■ できること（フェーズ1）
 *   ・Book a flight：出発地・到着地・日付・人数で検索
 *       - Express Booking（1人旅専用のかんたん予約）のチェック ＋ ⓘ の説明
 *       - プロモコード入力（まちがっていたらエラーを出す）
 *       - ログインしていない人に Enrich のメッセージ
 *   ・Redeem Flight：Malaysia Airlines / oneworld Alliance の切りかえ
 *       - えらんだほうの案内メッセージを出す
 *
 * ■ 設定の読み方（key-value ブロック）
 *   UE で入力した設定は、ブロックの中に「項目名 | 値」の行として届きます。
 *     <div><div>expressBooking</div><div>true</div></div>
 *     <div><div>mhMessage</div><div><p>Redeem …</p></div></div>
 *   順番ではなく「項目名」で読むので、空の項目があっても、ずれません。
 *
 * ■ 出発地
 *   ページの場所（マーケット：/my/ → KUL など）から自動で入ります（scripts/market.js）。
 */
import { resolveOrigin } from '../../scripts/market.js';

const isAuthor = () => window.location.hostname.startsWith('author-');

// 項目名をそろえます（"expressBooking" も "express-booking" も "expressbooking" に）
const normalize = (key) => key.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * ブロックの行から設定を読みます。
 * 返すのは { 項目名: 値のマス } です。
 */
function readConfig(block) {
  const cells = {};
  [...block.children].forEach((row) => {
    const cols = [...row.children];
    let key;
    let value;
    if (cols.length >= 2) {
      // ふつうの形：1マスめが項目名、2マスめが値
      key = cols[0].textContent;
      [, value] = cols;
    } else if (cols.length === 1) {
      // 念のため：項目名のマスがないときは、UE のシール（data-aue-prop）から項目名を読む
      key = row.querySelector('[data-aue-prop]')?.dataset.aueProp;
      [value] = cols;
    }
    if (key) cells[normalize(key)] = value;
  });

  const text = (name, fallback = '') => cells[normalize(name)]?.textContent.trim() || fallback;
  const html = (name, fallback = '') => {
    const cell = cells[normalize(name)];
    return cell && cell.textContent.trim() ? cell.innerHTML.trim() : fallback;
  };
  // チェックボックス（boolean）は "true" という文字で届きます。なければ「オフ」。
  const bool = (name) => /^(true|yes|on)$/i.test(text(name));

  return {
    glassDesign: bool('glassDesign'),
    hideDesktop: bool('hideDesktop'),
    hideMobile: bool('hideMobile'),
    overlapAbove: bool('overlapAbove'),
    searchUrl: text('searchUrl'),
    loginCookie: text('loginCookie'),
    bookLabel: text('bookLabel', 'Book a flight'),
    searchLabel: text('searchLabel', 'Search'),
    expressBooking: bool('expressBooking'),
    expressLabel: text('expressLabel', 'Express Booking'),
    expressTooltip: html('expressTooltip'),
    passengerNote: text('passengerNote'),
    hidePromo: bool('hidePromo'),
    promoLabel: text('promoLabel', 'Apply promo code'),
    promoPlaceholder: text('promoPlaceholder', 'Enter promo code'),
    promoError: text('promoError', 'Please enter a valid promo code.'),
    enrichMessage: html('enrichMessage'),
    // エディター専用：「Show on the left」で選んだもの（公開ページでは使いません）
    // General・Book Flight・Redeem Flight の3つのタブに、それぞれ別の名前で入っています
    previewGeneral: text('previewGeneral'),
    previewBook: text('previewBook'),
    previewRedeem: text('previewRedeem'),
    hideRedeem: bool('hideRedeem'),
    redeemLabel: text('redeemLabel', 'Redeem Flight'),
    mhLabel: text('mhLabel', 'Malaysia Airlines'),
    mhMessage: html('mhMessage'),
    hideOneworld: bool('hideOneworld'),
    owLabel: text('owLabel', 'oneworld Alliance'),
    owMessage: html('owMessage'),
  };
}

/** クッキーがあるか（ログインしているか）を調べます */
function hasCookie(name) {
  if (!name) return false;
  return document.cookie.split(';').some((c) => c.trim().startsWith(`${name}=`));
}

/** 小さな部品を作るためのお手伝い */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (v === false || v === undefined || v === null) return;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v === true ? '' : v);
  });
  node.append(...children.filter(Boolean));
  return node;
}

/*
 * ── UE でも動くチェックボックス・ラジオボタン ──
 * UE の編集モードでは、ページのクリックが「えらぶ操作」として横取りされ、
 * ふつうのチェックボックス（<input type="checkbox">）の オン/オフ が止められてしまいます。
 * ボタンのクリックは止められないので、ボタンで作って、役割（role）だけチェックボックスにします。
 */
function toggleButton(role, label, checked = false) {
  const button = el(
    'button',
    {
      type: 'button', role, className: `fs-${role}`, 'aria-checked': String(checked),
    },
    el('span', { className: 'fs-mark', 'aria-hidden': 'true' }),
    el('span', { text: label }),
  );
  return button;
}
const isOn = (button) => button?.getAttribute('aria-checked') === 'true';
const setOn = (button, on) => button?.setAttribute('aria-checked', String(on));

/*
 * ── 英語のカレンダー ──
 * ブラウザの日付入力（<input type="date">）は、パソコンの言語で「年/月/日」と出てしまうので、
 * 英語で表示する小さなカレンダーを自分で作ります。
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const pad = (n) => String(n).padStart(2, '0');
const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
// 例：2026-12-15 → "15 Dec 2026"
const formatDate = (iso) => {
  const d = fromIso(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
};

let openCalendar = null; // 開いているカレンダー（1つだけ開くように）

function datePicker(id, label, placeholder, getMin, onPick) {
  const state = { value: '', year: 0, month: 0 };
  const labelEl = el('span', { className: 'fs-label', id: `${id}-label`, text: label });
  const button = el('button', {
    type: 'button', className: 'fs-date-button', id, 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
  });
  const title = el('span', { className: 'fs-cal-title', 'aria-live': 'polite' });
  const prev = el('button', {
    type: 'button', className: 'fs-cal-nav', 'aria-label': 'Previous month', text: '‹',
  });
  const next = el('button', {
    type: 'button', className: 'fs-cal-nav', 'aria-label': 'Next month', text: '›',
  });
  const grid = el('div', { className: 'fs-cal-grid', role: 'grid' });
  const calendar = el(
    'div',
    {
      className: 'fs-calendar', role: 'dialog', 'aria-label': `${label} date`, hidden: true,
    },
    el('div', { className: 'fs-cal-head' }, prev, title, next),
    grid,
  );
  const wrap = el('div', { className: 'fs-field fs-field-date' }, labelEl, button, calendar);

  const showValue = () => {
    button.textContent = state.value ? formatDate(state.value) : placeholder;
    button.classList.toggle('fs-empty', !state.value);
    button.setAttribute('aria-label', `${label}: ${state.value ? formatDate(state.value) : 'not selected'}`);
  };

  const drawMonth = () => {
    title.textContent = `${MONTHS[state.month]} ${state.year}`;
    const min = getMin();
    const first = new Date(state.year, state.month, 1);
    const lead = (first.getDay() + 6) % 7; // 月曜はじまり
    const days = new Date(state.year, state.month + 1, 0).getDate();
    grid.replaceChildren(...WEEKDAYS.map((w) => el('span', { className: 'fs-cal-weekday', text: w })));
    for (let i = 0; i < lead; i += 1) grid.append(el('span'));
    for (let d = 1; d <= days; d += 1) {
      const iso = toIso(new Date(state.year, state.month, d));
      const day = el('button', {
        type: 'button',
        className: 'fs-cal-day',
        'data-date': iso,
        'aria-label': `${d} ${MONTHS[state.month]} ${state.year}`,
        'aria-pressed': String(iso === state.value),
        disabled: iso < min,
        text: String(d),
      });
      grid.append(day);
    }
    // 今日より前の月にはもどれないようにします
    prev.disabled = toIso(new Date(state.year, state.month, 0)) < min;
  };

  const close = () => {
    calendar.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (openCalendar === close) openCalendar = null;
  };
  const open = () => {
    if (openCalendar) openCalendar();
    const base = fromIso(state.value || getMin());
    state.year = base.getFullYear();
    state.month = base.getMonth();
    drawMonth();
    calendar.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    openCalendar = close;
    (grid.querySelector('[aria-pressed="true"]') || grid.querySelector('.fs-cal-day:not([disabled])'))?.focus();
  };

  button.addEventListener('click', () => (calendar.hidden ? open() : close()));
  const move = (step) => {
    const d = new Date(state.year, state.month + step, 1);
    state.year = d.getFullYear();
    state.month = d.getMonth();
    drawMonth();
  };
  prev.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  grid.addEventListener('click', (e) => {
    const day = e.target.closest('.fs-cal-day');
    if (!day || day.disabled) return;
    state.value = day.dataset.date;
    showValue();
    close();
    button.focus();
    onPick?.(state.value);
  });
  calendar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
      button.focus();
    }
  });
  showValue();

  return {
    element: wrap,
    get value() { return state.value; },
    set value(v) {
      state.value = v;
      showValue();
    },
    contains: (node) => wrap.contains(node),
    close,
  };
}

/** 入力欄（ラベルつき） */
function field(id, name, label, input) {
  input.name = name;
  input.id = `${id}-${name}`;
  return el('div', { className: `fs-field fs-field-${name}` }, el('label', { className: 'fs-label', for: input.id, text: label }), input);
}

let blockCount = 0;

/*
 * UE で右側の設定（たとえば Hide oneworld Alliance）を変えると、
 * ブロックは新しく作り直されて、タブが最初（Book a flight）にもどってしまいます。
 * そうならないように、「いまどのタブ・どの航空会社をえらんでいるか」を
 * ブロックの名前（data-aue-resource）ごとにここへメモしておき、作り直したあとに元にもどします。
 */
const savedStates = new Map();

/*
 * UE の右側（プロパティ）で項目を書きかえたら、左の見た目のタブもその項目のタブに切りかえます。
 * 例：「Redeem Flight」タブの mhMessage を書きかえる → 左も Redeem Flight（Malaysia Airlines）になる。
 * しくみ：作り直す前の設定（メモ）と、作り直したあとの設定をくらべて、
 *        変わった項目がどのタブのものかを FIELD_TABS で調べます。
 * ※ UE は「右側のタブをクリックしただけ」のときはページに知らせてくれないので、そのときは切りかわりません。
 */
const FIELD_TABS = {
  bookLabel: { type: 'book' },
  searchLabel: { type: 'book' },
  expressBooking: { type: 'book' },
  expressLabel: { type: 'book' },
  expressTooltip: { type: 'book' },
  passengerNote: { type: 'book' },
  hidePromo: { type: 'book' },
  promoLabel: { type: 'book' },
  promoPlaceholder: { type: 'book' },
  promoError: { type: 'book' },
  enrichMessage: { type: 'book' },
  hideRedeem: { type: 'redeem' },
  redeemLabel: { type: 'redeem' },
  mhLabel: { type: 'redeem', airline: 'mh' },
  mhMessage: { type: 'redeem', airline: 'mh' },
  hideOneworld: { type: 'redeem' },
  owLabel: { type: 'redeem', airline: 'ow' },
  owMessage: { type: 'redeem', airline: 'ow' },
};

/*
 * 「Show on the left」ラジオボタンの値 → 左に見せるもの
 * （General・Book Flight・Redeem Flight の3つのタブに、1つずつ入っています）
 */
const PREVIEW_FIELDS = ['previewGeneral', 'previewBook', 'previewRedeem'];
const PREVIEW_TABS = {
  book: { type: 'book' },
  'redeem-mh': { type: 'redeem', airline: 'mh' },
  'redeem-ow': { type: 'redeem', airline: 'ow' },
};

// 前とくらべて変わった項目のうち、どれかのタブのものがあれば、そのタブを返します
function changedTab(before, after) {
  // はじめて表示するとき（UE の中だけ）：General のラジオボタンで選んであるものを見せます
  if (!before) return isAuthor() ? PREVIEW_TABS[after.previewGeneral] || null : null;
  // どれかのラジオボタンを押したときは、それを一番に優先します
  const pressed = PREVIEW_FIELDS.find((name) => before[name] !== after[name]);
  if (pressed) return PREVIEW_TABS[after[pressed]] || null;
  const changed = Object.keys(FIELD_TABS).find((name) => before[name] !== after[name]);
  return changed ? FIELD_TABS[changed] : null;
}

export default async function decorate(block) {
  blockCount += 1;
  const id = `fs${blockCount}`;
  const cfg = readConfig(block);
  const loggedIn = hasCookie(cfg.loginCookie);
  const today = toIso(new Date());

  // ── 見た目のオプション（ブロックに名前をつけて、CSS で切りかえ） ──
  block.classList.toggle('glass', cfg.glassDesign);
  block.classList.toggle('overlap', cfg.overlapAbove);
  block.classList.toggle('hide-desktop', cfg.hideDesktop);
  block.classList.toggle('hide-mobile', cfg.hideMobile);
  // UE の中では、かくす設定にしていても見えるようにします（編集できるように）
  block.classList.toggle('fs-author', isAuthor());

  // ── 予約の種類のタブ（Book a flight / Redeem Flight） ──
  const types = [{ id: 'book', label: cfg.bookLabel }];
  if (!cfg.hideRedeem) types.push({ id: 'redeem', label: cfg.redeemLabel });
  const tablist = el('div', { className: 'fs-tabs', role: 'tablist' });
  types.forEach((type) => {
    tablist.append(el('button', {
      type: 'button', role: 'tab', className: 'fs-tab', 'data-type': type.id, text: type.label,
    }));
  });

  // ── Redeem：航空会社のえらびかた（Malaysia Airlines / oneworld Alliance） ──
  const airlines = [{ id: 'mh', label: cfg.mhLabel }];
  if (!cfg.hideOneworld) airlines.push({ id: 'ow', label: cfg.owLabel });
  const airlineGroup = el('div', {
    className: 'fs-airline', role: 'radiogroup', 'aria-label': cfg.redeemLabel, 'data-show': 'redeem',
  });
  airlines.forEach((airline, i) => {
    const radio = toggleButton('radio', airline.label, i === 0);
    radio.dataset.airline = airline.id;
    airlineGroup.append(radio);
  });

  // ── 出発地・到着地・日付・人数・検索ボタン ──
  const from = el('input', {
    type: 'text', placeholder: 'Departure', autocomplete: 'off', required: true,
  });
  from.value = resolveOrigin()?.code || '';
  const to = el('input', {
    type: 'text', placeholder: 'Destination', autocomplete: 'off', required: true,
  });
  const swap = el('button', {
    type: 'button', className: 'fs-swap', 'aria-label': 'Swap departure and destination', text: '⇄',
  });
  const depart = datePicker(`${id}-depart`, 'Depart', 'Select a date', () => today, (value) => {
    // eslint-disable-next-line no-use-before-define
    if (ret.value && ret.value < value) ret.value = ''; // 帰りが行きより前なら消します
  });
  const ret = datePicker(`${id}-return`, 'Return', 'Select a date', () => depart.value || today);
  const adults = el('select');
  for (let n = 1; n <= 9; n += 1) adults.append(el('option', { value: n, text: `${n} Adult${n > 1 ? 's' : ''}` }));
  const submit = el('button', { type: 'submit', className: 'fs-submit', text: cfg.searchLabel });

  const row = el(
    'div',
    { className: 'fs-row' },
    field(id, 'from', 'From', from),
    swap,
    field(id, 'to', 'To', to),
    depart.element,
    ret.element,
    field(id, 'adults', 'Passengers', adults),
    submit,
  );

  // ── Express Booking の注意書き（チェックしたときだけ出る） ──
  const note = cfg.passengerNote
    ? el('p', {
      className: 'fs-note', 'data-show': 'book', hidden: true, text: cfg.passengerNote,
    })
    : null;

  // ── Redeem の案内メッセージ（えらんだ航空会社のものを出す） ──
  const info = el('div', { className: 'fs-info', 'data-show': 'redeem', role: 'status' });

  // ── オプション（プロモコード・Express Booking） ──
  const options = el('div', { className: 'fs-options', 'data-show': 'book' });
  let promoCheck;
  let promoInput;
  let promoErr;
  let promoBox;
  if (!cfg.hidePromo) {
    promoCheck = toggleButton('checkbox', cfg.promoLabel);
    promoInput = el('input', {
      type: 'text', name: 'promo', placeholder: cfg.promoPlaceholder, 'aria-label': cfg.promoLabel, maxlength: 12,
    });
    promoErr = el('p', {
      className: 'fs-error', role: 'alert', id: `${id}-promo-error`, hidden: true, text: cfg.promoError,
    });
    promoBox = el('div', { className: 'fs-promo', hidden: true }, promoInput, promoErr);
    promoCheck.addEventListener('click', () => {
      setOn(promoCheck, !isOn(promoCheck));
      promoBox.hidden = !isOn(promoCheck);
      if (isOn(promoCheck)) promoInput.focus();
      else promoErr.hidden = true;
    });
    options.append(el('div', { className: 'fs-option' }, promoCheck, promoBox));
  }

  let expressCheck;
  if (cfg.expressBooking) {
    expressCheck = toggleButton('checkbox', cfg.expressLabel);
    const option = el('div', { className: 'fs-option' }, expressCheck);
    if (cfg.expressTooltip) {
      // ⓘ を押すと説明が出ます
      const tipId = `${id}-express-tip`;
      const tipBtn = el('button', {
        type: 'button', className: 'fs-tip-button', 'aria-label': `About ${cfg.expressLabel}`, 'aria-expanded': 'false', 'aria-controls': tipId, text: 'i',
      });
      const tip = el('div', {
        className: 'fs-tip', id: tipId, role: 'tooltip', hidden: true, html: cfg.expressTooltip,
      });
      tipBtn.addEventListener('click', () => {
        tip.hidden = !tip.hidden;
        tipBtn.setAttribute('aria-expanded', String(!tip.hidden));
      });
      option.append(tipBtn, tip);
    }
    // チェックすると「大人1人」に固定し、注意書きを出します（出し入れは render がまとめてやります）
    expressCheck.addEventListener('click', () => {
      setOn(expressCheck, !isOn(expressCheck));
      if (isOn(expressCheck)) adults.value = '1';
      // eslint-disable-next-line no-use-before-define
      render();
    });
    options.append(option);
  }

  // ── Enrich メッセージ（ログインしていない人だけ） ──
  const enrich = cfg.enrichMessage && !loggedIn
    ? el('div', { className: 'fs-enrich', 'data-show': 'book', html: cfg.enrichMessage })
    : null;

  // デモ用：Search URL が空のとき、検索した内容をここに出します
  const result = el('p', { className: 'fs-result', 'aria-live': 'polite', hidden: true });

  const form = el('form', { className: 'fs-form', novalidate: true }, airlineGroup, row, note, info, options, enrich, result);

  // ── 切りかえの動き ──
  const resource = block.dataset.aueResource;
  const memo = (resource && savedStates.get(resource)) || {};
  // 右側で書きかえた項目のタブがあれば、そちらを優先します
  const saved = { ...memo, ...changedTab(memo.cfg, cfg) };
  const state = {
    // メモしてあったタブ・航空会社が、いまも表示されていればそれを使います
    type: types.some((t) => t.id === saved.type) ? saved.type : 'book',
    airline: airlines.some((a) => a.id === saved.airline) ? saved.airline : 'mh',
  };
  const render = () => {
    if (resource) savedStates.set(resource, { type: state.type, airline: state.airline, cfg });
    tablist.querySelectorAll('.fs-tab').forEach((tab) => {
      tab.setAttribute('aria-selected', String(tab.dataset.type === state.type));
    });
    form.querySelectorAll('[data-show]').forEach((part) => {
      // fs-note は Express Booking のチェックでも出し入れします
      if (part === note) {
        part.hidden = state.type !== 'book' || !isOn(expressCheck);
        return;
      }
      part.hidden = part.dataset.show !== state.type;
    });
    airlineGroup.querySelectorAll('.fs-radio').forEach((radio) => {
      setOn(radio, radio.dataset.airline === state.airline);
    });
    const message = state.airline === 'ow' ? cfg.owMessage : cfg.mhMessage;
    info.innerHTML = message;
    info.hidden = state.type !== 'redeem' || !message;
    // Express Booking は Book a flight だけ。Redeem では人数を自由にえらべます。
    adults.disabled = state.type === 'book' && isOn(expressCheck);
    form.dataset.type = state.type;
  };

  tablist.addEventListener('click', (e) => {
    const tab = e.target.closest('.fs-tab');
    if (!tab) return;
    state.type = tab.dataset.type;
    result.hidden = true;
    render();
  });
  airlineGroup.addEventListener('click', (e) => {
    const radio = e.target.closest('.fs-radio');
    if (!radio) return;
    state.airline = radio.dataset.airline;
    render();
  });
  swap.addEventListener('click', () => {
    [from.value, to.value] = [to.value, from.value];
  });
  // カレンダーの外をクリックしたら閉じます
  document.addEventListener('click', (e) => {
    [depart, ret].forEach((picker) => {
      if (!picker.contains(e.target)) picker.close();
    });
  });

  // ── 検索 ──
  const search = () => {
    result.hidden = true;
    // 出発地・到着地は必須
    const missing = [from, to].find((input) => !input.value.trim());
    [from, to].forEach((input) => input.setAttribute('aria-invalid', String(!input.value.trim())));
    if (missing) {
      missing.focus();
      return;
    }
    // プロモコードのチェック（英数字 3〜12 文字）
    const usePromo = state.type === 'book' && isOn(promoCheck);
    if (usePromo && !/^[A-Za-z0-9]{3,12}$/.test(promoInput.value.trim())) {
      promoErr.hidden = false;
      promoInput.setAttribute('aria-invalid', 'true');
      promoInput.setAttribute('aria-describedby', promoErr.id);
      promoInput.focus();
      return;
    }
    if (promoErr) promoErr.hidden = true;
    promoInput?.removeAttribute('aria-invalid');

    const params = {
      type: state.type,
      airline: state.type === 'redeem' ? state.airline : 'mh',
      from: from.value.trim().toUpperCase(),
      to: to.value.trim().toUpperCase(),
      depart: depart.value,
      return: ret.value,
      adults: adults.value,
      promo: usePromo ? promoInput.value.trim().toUpperCase() : '',
      express: state.type === 'book' && isOn(expressCheck) ? 'true' : 'false',
    };
    // ほかのプログラム（アナリティクスなど）にも知らせます
    block.dispatchEvent(new CustomEvent('mag:flight-search', { bubbles: true, detail: params }));

    if (cfg.searchUrl) {
      const url = cfg.searchUrl.replace(/\{(\w+)\}/g, (m, key) => (key in params ? encodeURIComponent(params[key]) : m));
      window.location.assign(url);
      return;
    }
    // Search URL がまだないとき（デモ）：検索した内容を表示するだけ
    result.textContent = `Search: ${params.type === 'redeem' ? `Redeem (${params.airline.toUpperCase()})` : 'Book'} `
      + `${params.from} → ${params.to}`
      + `${params.depart ? `, ${formatDate(params.depart)}` : ''}${params.return ? ` - ${formatDate(params.return)}` : ''}`
      + `, ${params.adults} adult(s)`
      + `${params.promo ? `, promo ${params.promo}` : ''}`
      + `${params.express === 'true' ? ', Express Booking' : ''}`;
    result.hidden = false;
  };
  // 検索ボタンはクリックで動かします（UE の編集モードでもフォームの送信が止められないように）。
  // 入力欄で Enter を押したときも、ブラウザがこのボタンのクリックとして扱います。
  submit.addEventListener('click', (e) => {
    e.preventDefault();
    search();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    search();
  });

  block.replaceChildren(tablist, form);
  render();
}
