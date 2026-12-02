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

/** 入力欄（ラベルつき） */
function field(name, label, input) {
  input.name = name;
  input.id = `${field.prefix}-${name}`;
  return el('div', { className: `fs-field fs-field-${name}` }, el('label', { for: input.id, text: label }), input);
}

let blockCount = 0;

export default async function decorate(block) {
  blockCount += 1;
  field.prefix = `fs${blockCount}`;
  const cfg = readConfig(block);
  const loggedIn = hasCookie(cfg.loginCookie);
  const today = new Date().toISOString().slice(0, 10);

  // ── 見た目のオプション（ブロックに名前をつけて、CSS で切りかえ） ──
  block.classList.toggle('glass', cfg.glassDesign);
  block.classList.toggle('hide-desktop', cfg.hideDesktop);
  block.classList.toggle('hide-mobile', cfg.hideMobile);
  // UE の中では、かくす設定にしていても見えるようにします（編集できるように）
  block.classList.toggle('fs-author', isAuthor());

  // ── 予約の種類のタブ（Book a flight / Redeem Flight） ──
  const types = [{ id: 'book', label: cfg.bookLabel }];
  if (!cfg.hideRedeem) types.push({ id: 'redeem', label: cfg.redeemLabel });
  const tablist = el('div', { className: 'fs-tabs', role: 'tablist' });
  types.forEach(({ id, label }) => {
    tablist.append(el('button', {
      type: 'button', role: 'tab', className: 'fs-tab', 'data-type': id, text: label,
    }));
  });

  // ── Redeem：航空会社のえらびかた ──
  const airlines = [{ id: 'mh', label: cfg.mhLabel }];
  if (!cfg.hideOneworld) airlines.push({ id: 'ow', label: cfg.owLabel });
  const airlineGroup = el('div', { className: 'fs-airline', role: 'radiogroup', 'data-show': 'redeem' });
  airlines.forEach(({ id, label }, i) => {
    const radio = el('input', {
      type: 'radio', name: 'airline', value: id, id: `${field.prefix}-airline-${id}`, checked: i === 0,
    });
    airlineGroup.append(el('label', { for: radio.id }, radio, el('span', { text: label })));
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
  const depart = el('input', { type: 'date', min: today });
  const ret = el('input', { type: 'date', min: today });
  const adults = el('select');
  for (let n = 1; n <= 9; n += 1) adults.append(el('option', { value: n, text: `${n} Adult${n > 1 ? 's' : ''}` }));
  const submit = el('button', { type: 'submit', className: 'fs-submit', text: cfg.searchLabel });

  const row = el(
    'div',
    { className: 'fs-row' },
    field('from', 'From', from),
    swap,
    field('to', 'To', to),
    field('depart', 'Depart', depart),
    field('return', 'Return', ret),
    field('adults', 'Passengers', adults),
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
  if (!cfg.hidePromo) {
    promoCheck = el('input', { type: 'checkbox', id: `${field.prefix}-use-promo` });
    promoInput = el('input', {
      type: 'text', name: 'promo', placeholder: cfg.promoPlaceholder, 'aria-label': cfg.promoLabel, maxlength: 12,
    });
    promoErr = el('p', {
      className: 'fs-error', role: 'alert', id: `${field.prefix}-promo-error`, hidden: true, text: cfg.promoError,
    });
    const promoBox = el('div', { className: 'fs-promo', hidden: true }, promoInput, promoErr);
    promoCheck.addEventListener('change', () => {
      promoBox.hidden = !promoCheck.checked;
      if (promoCheck.checked) promoInput.focus();
      else promoErr.hidden = true;
    });
    options.append(el(
      'div',
      { className: 'fs-option' },
      el('label', { for: promoCheck.id }, promoCheck, el('span', { text: cfg.promoLabel })),
      promoBox,
    ));
  }

  let expressCheck;
  if (cfg.expressBooking) {
    expressCheck = el('input', { type: 'checkbox', id: `${field.prefix}-express`, name: 'express' });
    const option = el(
      'div',
      { className: 'fs-option' },
      el('label', { for: expressCheck.id }, expressCheck, el('span', { text: cfg.expressLabel })),
    );
    if (cfg.expressTooltip) {
      // ⓘ を押す（またはマウスをのせる）と説明が出ます
      const tipId = `${field.prefix}-express-tip`;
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
    // チェックすると「大人1人」に固定し、注意書きを出します
    // （人数欄のロックと注意書きの出し入れは、下の render がまとめてやります）
    expressCheck.addEventListener('change', () => {
      if (expressCheck.checked) adults.value = '1';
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
  const state = { type: 'book', airline: 'mh' };
  const render = () => {
    tablist.querySelectorAll('.fs-tab').forEach((tab) => {
      tab.setAttribute('aria-selected', String(tab.dataset.type === state.type));
    });
    form.querySelectorAll('[data-show]').forEach((part) => {
      // fs-note は Express Booking のチェックで出し入れするので、ここではタブの切りかえだけ見ます
      if (part === note) {
        part.hidden = state.type !== 'book' || !expressCheck?.checked;
        return;
      }
      part.hidden = part.dataset.show !== state.type;
    });
    const message = state.airline === 'ow' ? cfg.owMessage : cfg.mhMessage;
    info.innerHTML = message;
    info.hidden = state.type !== 'redeem' || !message;
    // Express Booking は Book a flight だけ。Redeem では人数を自由にえらべます。
    adults.disabled = state.type === 'book' && !!expressCheck?.checked;
    form.dataset.type = state.type;
  };

  tablist.addEventListener('click', (e) => {
    const tab = e.target.closest('.fs-tab');
    if (!tab) return;
    state.type = tab.dataset.type;
    result.hidden = true;
    render();
  });
  airlineGroup.addEventListener('change', (e) => {
    state.airline = e.target.value;
    render();
  });
  swap.addEventListener('click', () => {
    [from.value, to.value] = [to.value, from.value];
  });

  // ── 検索 ──
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    result.hidden = true;
    // 出発地・到着地は必須
    const missing = [from, to].find((input) => !input.value.trim());
    [from, to].forEach((input) => input.setAttribute('aria-invalid', String(!input.value.trim())));
    if (missing) {
      missing.focus();
      return;
    }
    // プロモコードのチェック（英数字 3〜12 文字）
    const usePromo = state.type === 'book' && promoCheck?.checked;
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
      express: state.type === 'book' && expressCheck?.checked ? 'true' : 'false',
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
      + `${params.depart ? `, ${params.depart}` : ''}${params.return ? ` - ${params.return}` : ''}`
      + `, ${params.adults} adult(s)`
      + `${params.promo ? `, promo ${params.promo}` : ''}`
      + `${params.express === 'true' ? ', Express Booking' : ''}`;
    result.hidden = false;
  });

  block.replaceChildren(tablist, form);
  render();
}
