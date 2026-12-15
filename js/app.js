/* POS Mie Ayam Pangsit Bangka "NANDO" — aplikasi kasir PWA (data tersimpan di perangkat) */
(() => {
  'use strict';

  // ---------- Util ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const rp = n => 'Rp' + Math.round(n).toLocaleString('id-ID');
  const num = n => Math.round(n).toLocaleString('id-ID');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ym = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const BLN = BULAN.map(b => b.slice(0, 3));
  const fmtTgl = d => `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
  const fmtJam = d => `${pad(d.getHours())}.${pad(d.getMinutes())}`;

  const store = {
    get(k, def) { try { const v = localStorage.getItem('nando_' + k); return v ? JSON.parse(v) : def; } catch { return def; } },
    set(k, v) {
      try { localStorage.setItem('nando_' + k, JSON.stringify(v)); return true; }
      catch { toast('Penyimpanan perangkat penuh. Lakukan backup lalu hapus data lama.'); return false; }
    }
  };

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600);
  }

  // ---------- QRIS (EMVCo) ----------
  function crc16(str) {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }
  const tlv = (tag, val) => tag + pad(val.length) + val;
  function parseTLV(s) {
    const out = []; let i = 0;
    while (i + 4 <= s.length) {
      const tag = s.slice(i, i + 2), len = parseInt(s.slice(i + 2, i + 4), 10);
      if (isNaN(len)) throw new Error('format');
      out.push([tag, s.slice(i + 4, i + 4 + len)]); i += 4 + len;
    }
    if (i !== s.length) throw new Error('format');
    return out;
  }
  function qrisValid(p) {
    p = (p || '').trim();
    if (p.length < 30 || !p.startsWith('000201')) return false;
    const body = p.slice(0, -4);
    if (!body.endsWith('6304')) return false;
    try { parseTLV(p); } catch { return false; }
    return crc16(body) === p.slice(-4).toUpperCase();
  }
  function qrisWithAmount(payload, amount) {
    const tags = parseTLV(payload.trim()).filter(([t]) => t !== '63' && t !== '54');
    const i01 = tags.findIndex(([t]) => t === '01');
    if (i01 >= 0) tags[i01][1] = '12'; // 11 = statis, 12 = dinamis (bernominal)
    const pos = tags.findIndex(([t]) => parseInt(t, 10) > 54);
    tags.splice(pos < 0 ? tags.length : pos, 0, ['54', String(Math.round(amount))]);
    const body = tags.map(([t, v]) => tlv(t, v)).join('') + '6304';
    return body + crc16(body);
  }
  function demoQris() {
    const body = tlv('00', '01') + tlv('01', '11') +
      tlv('51', tlv('00', 'ID.CO.QRIS.WWW') + tlv('02', 'ID2026DEMO00001') + tlv('03', 'UMI')) +
      tlv('52', '5812') + tlv('53', '360') + tlv('58', 'ID') + tlv('59', 'MIE AYAM NANDO DEMO') +
      tlv('60', 'PALEMBANG') + tlv('61', '30111') + '6304';
    return body + crc16(body);
  }
  function qrSvg(text) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }

  // ---------- Data awal ----------
  const KATEGORI = ['Porsi Penuh', 'Porsi Ekonomis', 'Pangsit & Bakso', 'Minuman'];
  const MIE_KATEGORI = ['Porsi Penuh', 'Porsi Ekonomis'];
  const JENIS_MIE = ['Mie', 'Bihun', 'Mie Lebar'];
  function defaultMenu() {
    const varian = [['Mie Ayam Polos', 17000], ['Mie Ayam Pangsit Rebus', 22000], ['Mie Ayam Pangsit Goreng', 22000], ['Mie Ayam Bakso', 22000],
      ['Mie Ayam Pangsit Rebus + P. Goreng', 27000], ['Mie Ayam Pangsit Rebus + Bakso', 27000], ['Mie Ayam Pangsit Goreng + Bakso', 27000], ['Mie Ayam Komplit 3 Macam', 32000]];
    const m = []; let id = 1;
    varian.forEach(([n, h]) => m.push({ id: 'M' + id++, nama: n, kategori: 'Porsi Penuh', harga: h, aktif: true }));
    varian.forEach(([n, h]) => m.push({ id: 'M' + id++, nama: n, kategori: 'Porsi Ekonomis', harga: h - 5000, aktif: true }));
    [['Pangsit Kuah (10 biji)', 22000], ['Bakso Kuah (10 biji)', 22000], ['Pangsit Goreng (10 biji)', 22000]]
      .forEach(([n, h]) => m.push({ id: 'M' + id++, nama: n, kategori: 'Pangsit & Bakso', harga: h, aktif: true }));
    [['Es Jeruk / Jeruk Panas', 8000], ['Es Teh Manis / Teh Manis Hangat', 5000]]
      .forEach(([n, h]) => m.push({ id: 'M' + id++, nama: n, kategori: 'Minuman', harga: h, aktif: true }));
    return m;
  }
  const defaultSettings = () => ({ nama: 'Mie Ayam Pangsit Bangka "NANDO"', alamat: 'Plaju, Palembang', qris: demoQris(), pinKasir: '1111', pinPemilik: '9999' });

  let menu = store.get('menu', null) || defaultMenu();
  let settings = Object.assign(defaultSettings(), store.get('settings', {}));
  let trx = store.get('trx', []);
  const saveMenu = () => store.set('menu', menu);
  const saveTrx = () => store.set('trx', trx);
  const saveSettings = () => store.set('settings', settings);
  saveMenu(); saveSettings();

  // ---------- State ----------
  let role = sessionStorage.getItem('nando_role') || null;
  let loginRole = 'kasir';
  let cat = KATEGORI[0];
  let jenisMie = JENIS_MIE[0];
  let cart = []; // {key, id, nama, harga, qty, mie}

  // ---------- Login ----------
  $$('.role').forEach(b => b.addEventListener('click', () => {
    loginRole = b.dataset.role;
    $$('.role').forEach(x => x.classList.toggle('active', x === b));
    $('#pin').focus();
  }));
  $('#loginForm').addEventListener('submit', e => {
    e.preventDefault();
    const pin = $('#pin').value.trim();
    const ok = loginRole === 'pemilik' ? pin === settings.pinPemilik : pin === settings.pinKasir;
    $('#loginError').hidden = ok;
    if (!ok) return;
    role = loginRole; sessionStorage.setItem('nando_role', role);
    $('#pin').value = '';
    enterApp();
  });
  $('#logoutBtn').addEventListener('click', () => {
    role = null; sessionStorage.removeItem('nando_role'); cart = [];
    $('#app').hidden = true; $('#login').hidden = false;
  });

  function enterApp() {
    $('#login').hidden = true; $('#app').hidden = false;
    $('#roleLabel').textContent = role === 'pemilik' ? 'Pemilik' : 'Kasir';
    $$('#nav [data-owner]').forEach(b => (b.hidden = role !== 'pemilik'));
    show('kasir');
  }

  // ---------- Navigasi ----------
  $$('#nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
  function show(v) {
    $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    ({ kasir: renderKasir, riwayat: renderRiwayat, laporan: renderLaporan, menu: renderMenuTable, pengaturan: renderSettings })[v]();
    window.scrollTo(0, 0);
  }

  // ---------- Kasir ----------
  function renderKasir() {
    $('#catTabs').innerHTML = KATEGORI.map(k => `<button class="chip ${k === cat ? 'active' : ''}" data-cat="${esc(k)}">${esc(k)}</button>`).join('');
    $('#mieChips').innerHTML = JENIS_MIE.map(j => `<button class="chip ${j === jenisMie ? 'active' : ''}" data-mie="${esc(j)}">${esc(j)}</button>`).join('');
    $('.mie-row').style.visibility = MIE_KATEGORI.includes(cat) ? 'visible' : 'hidden';
    const items = menu.filter(m => m.kategori === cat && m.aktif);
    $('#menuGrid').innerHTML = items.map(m => {
      const q = cart.filter(c => c.id === m.id).reduce((a, c) => a + c.qty, 0);
      return `<button class="menu-item ${q ? 'in-cart' : ''}" data-id="${m.id}"><b>${esc(m.nama)}</b><span>${rp(m.harga)}</span>${q ? `<em class="qty-badge">${q}</em>` : ''}</button>`;
    }).join('') || '<p class="muted">Tidak ada menu aktif di kategori ini.</p>';
    renderCart();
  }
  $('#catTabs').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (b) { cat = b.dataset.cat; renderKasir(); } });
  $('#mieChips').addEventListener('click', e => { const b = e.target.closest('[data-mie]'); if (b) { jenisMie = b.dataset.mie; renderKasir(); } });
  $('#menuGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const m = menu.find(x => x.id === b.dataset.id);
    const mie = MIE_KATEGORI.includes(m.kategori) ? jenisMie : '';
    const key = m.id + '|' + mie;
    const line = cart.find(c => c.key === key);
    if (line) line.qty++; else cart.push({ key, id: m.id, nama: m.nama, kategori: m.kategori, harga: m.harga, qty: 1, mie });
    renderKasir();
  });
  const cartTotal = () => cart.reduce((a, c) => a + c.harga * c.qty, 0);
  function renderCart() {
    const list = $('#cartList');
    list.innerHTML = cart.length ? cart.map(c => `
      <div class="cart-line">
        <div><div class="name">${esc(c.nama)}</div><div class="sub">${c.kategori === 'Porsi Ekonomis' ? 'Ekonomis · ' : ''}${c.mie && c.mie !== 'Mie' ? esc(c.mie) + ' · ' : ''}${rp(c.harga)}</div></div>
        <div class="price">${rp(c.harga * c.qty)}</div>
        <div></div>
        <div class="qty"><button data-k="${esc(c.key)}" data-d="-1" aria-label="Kurangi">−</button><b>${c.qty}</b><button data-k="${esc(c.key)}" data-d="1" aria-label="Tambah">+</button></div>
      </div>`).join('') : '<div class="cart-empty">Belum ada pesanan.<br>Pilih menu di sebelah kiri.</div>';
    const total = cartTotal();
    $('#cartTotal').textContent = rp(total);
    $('#cartCount').textContent = cart.reduce((a, c) => a + c.qty, 0) + ' porsi · total dihitung otomatis';
    $('#payCash').disabled = $('#payQris').disabled = !cart.length;
    $('#mobileBar').hidden = !cart.length;
    $('#mbTotal').textContent = rp(total);
    $('#mbCount').textContent = cart.reduce((a, c) => a + c.qty, 0) + ' porsi';
  }
  $('#mbGo').addEventListener('click', () => $('.pos-cart').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('#cartList').addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const line = cart.find(c => c.key === b.dataset.k);
    line.qty += +b.dataset.d;
    if (line.qty <= 0) cart = cart.filter(c => c !== line);
    renderKasir();
  });
  $('#clearCart').addEventListener('click', () => { if (cart.length && confirm('Kosongkan pesanan?')) { cart = []; renderKasir(); } });

  // ---------- Modal ----------
  function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; }
  function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

  // ---------- Pembayaran ----------
  $('#payCash').addEventListener('click', () => {
    const total = cartTotal();
    const quick = [...new Set([total, Math.ceil(total / 10000) * 10000, Math.ceil(total / 50000) * 50000, 50000, 100000, 200000])]
      .filter(v => v >= total).sort((a, b) => a - b).slice(0, 6);
    openModal(`
      <h3>Pembayaran Tunai</h3>
      <div class="modal-total"><small>Total tagihan</small><b>${rp(total)}</b></div>
      <label class="muted" for="cashIn">Uang diterima</label>
      <input id="cashIn" class="cash-input" inputmode="numeric" placeholder="0">
      <div class="quick-cash">${quick.map(v => `<button data-v="${v}">${v === total ? 'Uang pas' : rp(v)}</button>`).join('')}</div>
      <div class="change"><span>Kembalian</span><b id="changeOut">Rp0</b></div>
      <div class="modal-actions"><button class="btn" id="mCancel">Batal</button><button class="btn primary" id="mOk" disabled>Selesaikan</button></div>`);
    const inp = $('#cashIn');
    const upd = () => {
      const v = parseInt(inp.value.replace(/\D/g, ''), 10) || 0;
      inp.value = v ? num(v) : '';
      const ch = v - total;
      $('#changeOut').textContent = ch >= 0 ? rp(ch) : 'Kurang ' + rp(-ch);
      $('#changeOut').className = ch >= 0 ? '' : 'neg';
      $('#mOk').disabled = ch < 0;
      return v;
    };
    inp.addEventListener('input', upd); inp.focus();
    $$('.quick-cash button').forEach(b => b.addEventListener('click', () => { inp.value = b.dataset.v; upd(); }));
    $('#mCancel').onclick = closeModal;
    $('#mOk').onclick = () => { const v = upd(); finish('Tunai', v); };
  });

  $('#payQris').addEventListener('click', () => {
    const total = cartTotal();
    const id = nextTrxId();
    let payload, warn = '';
    if (qrisValid(settings.qris)) payload = qrisWithAmount(settings.qris, total);
    else { payload = qrisWithAmount(demoQris(), total); warn = 'Kode QRIS toko belum valid, memakai QRIS demo.'; }
    const isDemo = settings.qris === demoQris() || warn;
    openModal(`
      <h3>Pembayaran QRIS</h3>
      <div class="modal-total"><small>Total tagihan</small><b>${rp(total)}</b></div>
      <div class="qr-box">${qrSvg(payload)}</div>
      <p class="qr-meta">${id}<br>Nominal sudah tertanam di QR, pelanggan cukup scan dan bayar.</p>
      <span class="status-pill">Menunggu pembayaran</span>
      ${isDemo ? `<p class="demo-note">${warn || 'Ini QRIS DEMO untuk uji coba. Ganti dengan QRIS toko asli di menu Pengaturan.'}</p>` : ''}
      <div class="modal-actions"><button class="btn" id="mCancel">Batal</button><button class="btn primary" id="mOk">Pembayaran diterima</button></div>`);
    $('#mCancel').onclick = closeModal;
    $('#mOk').onclick = () => finish('QRIS', total);
  });

  function nextTrxId(date = new Date()) {
    const d = ymd(date).replace(/-/g, '');
    const n = trx.filter(t => t.id.startsWith('TRX-' + d)).length + 1;
    return `TRX-${d}-${String(n).padStart(4, '0')}`;
  }

  function finish(metode, bayar) {
    const total = cartTotal();
    const t = {
      id: nextTrxId(), waktu: Date.now(), metode, total, bayar, kembali: metode === 'Tunai' ? bayar - total : 0,
      items: cart.map(c => ({ id: c.id, nama: c.nama, kategori: c.kategori, harga: c.harga, qty: c.qty, mie: c.mie })),
      status: 'Lunas', kasir: role
    };
    trx.push(t);
    if (!saveTrx()) { trx.pop(); return; }
    cart = []; renderKasir();
    openModal(`
      <div class="success-icon">✓</div>
      <h3 style="text-align:center">Transaksi berhasil</h3>
      <p class="qr-meta">${t.id} · ${metode}${metode === 'Tunai' ? ' · Kembalian ' + rp(t.kembali) : ''}</p>
      ${receiptHtml(t)}
      <div class="modal-actions"><button class="btn" id="mPrint">Cetak Struk</button><button class="btn primary" id="mOk">Transaksi Baru</button></div>`);
    $('#mPrint').onclick = () => printReceipt(t);
    $('#mOk').onclick = closeModal;
  }

  // ---------- Struk ----------
  function receiptHtml(t) {
    const d = new Date(t.waktu);
    return `<div class="receipt">
      <div class="c"><b>${esc(settings.nama)}</b><br>${esc(settings.alamat)}</div><hr>
      <div class="row"><span>${t.id}</span></div>
      <div class="row"><span>${fmtTgl(d)}</span><span>${fmtJam(d)}</span></div><hr>
      ${t.items.map(i => `<div>${esc(i.nama)}${i.kategori === 'Porsi Ekonomis' ? ' (Eko)' : ''}${i.mie && i.mie !== 'Mie' ? ' - ' + esc(i.mie) : ''}</div>
        <div class="row"><span>${i.qty} x ${num(i.harga)}</span><span>${num(i.harga * i.qty)}</span></div>`).join('')}
      <hr><div class="row"><b>TOTAL</b><b>${num(t.total)}</b></div>
      <div class="row"><span>${t.metode}</span><span>${num(t.bayar)}</span></div>
      ${t.metode === 'Tunai' ? `<div class="row"><span>Kembali</span><span>${num(t.kembali)}</span></div>` : ''}
      ${t.status === 'Batal' ? '<hr><div class="c"><b>*** DIBATALKAN ***</b></div>' : ''}
      <hr><div class="c">Terima kasih!</div></div>`;
  }
  function printReceipt(t) {
    $('#receiptPrint').innerHTML = receiptHtml(t);
    document.body.classList.add('print-receipt');
    window.print();
    setTimeout(() => document.body.classList.remove('print-receipt'), 500);
  }

  // ---------- Riwayat ----------
  $('#histDate').addEventListener('change', renderRiwayat);
  function renderRiwayat() {
    const inp = $('#histDate'); if (!inp.value) inp.value = ymd(new Date());
    const day = inp.value;
    const list = trx.filter(t => ymd(new Date(t.waktu)) === day).sort((a, b) => b.waktu - a.waktu);
    const lunas = list.filter(t => t.status === 'Lunas');
    $('#histSummary').textContent = `${lunas.length} transaksi lunas · ${rp(lunas.reduce((a, t) => a + t.total, 0))}` + (list.length > lunas.length ? ` · ${list.length - lunas.length} dibatalkan` : '');
    $('#histTable').innerHTML = `<tr><th>No. Transaksi</th><th>Jam</th><th>Pesanan</th><th>Metode</th><th class="num">Total</th><th>Status</th><th></th></tr>` +
      (list.map(t => `<tr class="${t.status === 'Batal' ? 'row-batal' : ''}">
        <td>${t.id}</td><td>${fmtJam(new Date(t.waktu))}</td>
        <td>${esc(t.items.map(i => i.qty + 'x ' + i.nama).join(', '))}</td>
        <td><span class="badge ${t.metode === 'QRIS' ? 'qris' : 'tunai'}">${t.metode}</span></td>
        <td class="num">${rp(t.total)}</td>
        <td><span class="badge ${t.status === 'Lunas' ? 'ok' : 'batal'}">${t.status}</span></td>
        <td><button class="link" data-struk="${t.id}">Struk</button>${t.status === 'Lunas' ? ` <button class="link" data-batal="${t.id}">Batalkan</button>` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="7" class="muted">Belum ada transaksi pada tanggal ini.</td></tr>');
  }
  $('#histTable').addEventListener('click', e => {
    const s = e.target.closest('[data-struk]'), b = e.target.closest('[data-batal]');
    if (s) {
      const t = trx.find(x => x.id === s.dataset.struk);
      openModal(`${receiptHtml(t)}${t.alasanBatal ? `<p class="muted">Alasan batal: ${esc(t.alasanBatal)}</p>` : ''}
        <div class="modal-actions"><button class="btn" id="mClose">Tutup</button><button class="btn primary" id="mPrint">Cetak</button></div>`);
      $('#mClose').onclick = closeModal; $('#mPrint').onclick = () => printReceipt(t);
    }
    if (b) {
      const t = trx.find(x => x.id === b.dataset.batal);
      openModal(`<h3>Batalkan ${t.id}</h3><p class="muted">Pembatalan hanya dapat dilakukan pemilik dan tetap tercatat di riwayat.</p>
        <form id="batalForm" class="form">
          <label>Alasan pembatalan <input id="bAlasan" required placeholder="Contoh: salah input menu"></label>
          ${role !== 'pemilik' ? '<label>PIN pemilik <input id="bPin" type="password" inputmode="numeric" required></label>' : ''}
          <p id="bErr" class="error" hidden>PIN pemilik salah.</p>
          <div class="modal-actions"><button type="button" class="btn" id="mCancel">Kembali</button><button class="btn primary">Batalkan Transaksi</button></div>
        </form>`);
      $('#mCancel').onclick = closeModal;
      $('#batalForm').onsubmit = ev => {
        ev.preventDefault();
        if (role !== 'pemilik' && $('#bPin').value !== settings.pinPemilik) { $('#bErr').hidden = false; return; }
        t.status = 'Batal'; t.alasanBatal = $('#bAlasan').value.trim(); t.waktuBatal = Date.now();
        saveTrx(); closeModal(); renderRiwayat(); toast('Transaksi dibatalkan dan tercatat.');
      };
    }
  });

  // ---------- Laporan ----------
  let period = 'harian';
  (function initYears() {
    const now = new Date().getFullYear();
    $('#repYear').innerHTML = [now, now - 1, now - 2].map(y => `<option>${y}</option>`).join('');
    $('#repDate').value = ymd(new Date()); $('#repMonth').value = ym(new Date());
  })();
  $('#periodChips').addEventListener('click', e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    period = b.dataset.p;
    $$('#periodChips .chip').forEach(x => x.classList.toggle('active', x === b));
    $('#repDate').hidden = period !== 'harian'; $('#repMonth').hidden = period !== 'bulanan'; $('#repYear').hidden = period !== 'tahunan';
    renderLaporan();
  });
  ['#repDate', '#repMonth', '#repYear'].forEach(s => $(s).addEventListener('change', renderLaporan));

  function periodData() {
    let filter, buckets, keyOf, label;
    if (period === 'harian') {
      const day = $('#repDate').value || ymd(new Date());
      filter = d => ymd(d) === day;
      buckets = Array.from({ length: 15 }, (_, i) => i + 7).map(h => ({ k: h, l: pad(h) }));
      keyOf = d => Math.min(Math.max(d.getHours(), 7), 21);
      const d0 = new Date(day + 'T00:00'); label = 'Harian, ' + fmtTgl(d0);
    } else if (period === 'bulanan') {
      const m = $('#repMonth').value || ym(new Date());
      const [y, mo] = m.split('-').map(Number);
      filter = d => ym(d) === m;
      const days = new Date(y, mo, 0).getDate();
      buckets = Array.from({ length: days }, (_, i) => ({ k: i + 1, l: String(i + 1) }));
      keyOf = d => d.getDate(); label = `Bulanan, ${BULAN[mo - 1]} ${y}`;
    } else {
      const y = +$('#repYear').value;
      filter = d => d.getFullYear() === y;
      buckets = BLN.map((b, i) => ({ k: i, l: b }));
      keyOf = d => d.getMonth(); label = 'Tahunan, ' + y;
    }
    const list = trx.filter(t => t.status === 'Lunas' && filter(new Date(t.waktu)));
    const sums = new Map(buckets.map(b => [b.k, 0]));
    list.forEach(t => { const k = keyOf(new Date(t.waktu)); sums.set(k, (sums.get(k) || 0) + t.total); });
    const batal = trx.filter(t => t.status === 'Batal' && filter(new Date(t.waktu))).length;
    return { list, buckets: buckets.map(b => ({ ...b, v: sums.get(b.k) || 0 })), label, batal };
  }

  function renderLaporan() {
    const { list, buckets, label, batal } = periodData();
    const total = list.reduce((a, t) => a + t.total, 0);
    const tunai = list.filter(t => t.metode === 'Tunai').reduce((a, t) => a + t.total, 0);
    const qris = total - tunai;
    $('#repTitle').textContent = `Laporan Pendapatan ${settings.nama} — ${label}`;
    $('#repTiles').innerHTML = `
      <div class="tile main"><small>Total pendapatan</small><b>${rp(total)}</b></div>
      <div class="tile"><small>Jumlah transaksi</small><b>${num(list.length)}</b>${batal ? `<small>${batal} dibatalkan</small>` : ''}</div>
      <div class="tile"><small>Tunai</small><b>${rp(tunai)}</b></div>
      <div class="tile"><small>QRIS</small><b>${rp(qris)}</b></div>`;
    $('#chartTitle').textContent = period === 'harian' ? 'Pendapatan per jam' : period === 'bulanan' ? 'Pendapatan per hari' : 'Pendapatan per bulan';
    const max = Math.max(...buckets.map(b => b.v), 0);
    $('#repChart').innerHTML = max ? buckets.map(b => `<div class="bar" title="${esc(b.l)}: ${rp(b.v)}"><i style="height:${(b.v / max * 100).toFixed(1)}%"></i></div>`).join('') : '<span class="empty-chart">Belum ada transaksi pada periode ini.</span>';
    $('#repChart').nextElementSibling?.classList.contains('bar-labels') && $('#repChart').nextElementSibling.remove();
    if (max) $('#repChart').insertAdjacentHTML('afterend', `<div class="bar-labels">${buckets.map((b, i) => `<span>${buckets.length > 16 && i % 2 ? '' : esc(b.l)}</span>`).join('')}</div>`);
    const agg = new Map();
    list.forEach(t => t.items.forEach(i => {
      const k = i.nama + (i.kategori === 'Porsi Ekonomis' ? ' (Ekonomis)' : '');
      const a = agg.get(k) || { q: 0, v: 0 }; a.q += i.qty; a.v += i.qty * i.harga; agg.set(k, a);
    }));
    const top = [...agg].sort((a, b) => b[1].q - a[1].q).slice(0, 8);
    $('#topTable').innerHTML = `<tr><th>Menu</th><th class="num">Porsi</th><th class="num">Pendapatan</th></tr>` +
      (top.map(([n, a]) => `<tr><td>${esc(n)}</td><td class="num">${num(a.q)}</td><td class="num">${rp(a.v)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Belum ada data.</td></tr>');
  }

  $('#exportCsv').addEventListener('click', () => {
    const { list, label } = periodData();
    const rows = [['No Transaksi', 'Tanggal', 'Jam', 'Metode', 'Item', 'Total']];
    list.forEach(t => { const d = new Date(t.waktu); rows.push([t.id, ymd(d), fmtJam(d), t.metode, t.items.map(i => `${i.qty}x ${i.nama}`).join('; '), t.total]); });
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(`Laporan NANDO - ${label.replace(/[^\w\s-]/g, '')}.csv`, '﻿' + csv, 'text/csv');
  });
  $('#printReport').addEventListener('click', () => {
    document.body.classList.add('print-report'); window.print();
    setTimeout(() => document.body.classList.remove('print-report'), 500);
  });
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Kelola Menu ----------
  function renderMenuTable() {
    $('#menuTable').innerHTML = `<tr><th>Nama menu</th><th>Kategori</th><th class="num">Harga</th><th>Status</th><th></th></tr>` +
      KATEGORI.flatMap(k => menu.filter(m => m.kategori === k)).map(m => `<tr>
        <td>${esc(m.nama)}</td><td>${esc(m.kategori)}</td><td class="num">${rp(m.harga)}</td>
        <td><button class="link" data-toggle="${m.id}">${m.aktif ? '<span class="badge ok">Tersedia</span>' : '<span class="badge batal">Habis</span>'}</button></td>
        <td><button class="link" data-edit="${m.id}">Ubah</button> <button class="link" data-del="${m.id}">Hapus</button></td></tr>`).join('');
  }
  $('#menuTable').addEventListener('click', e => {
    const t = e.target.closest('[data-toggle]'), ed = e.target.closest('[data-edit]'), d = e.target.closest('[data-del]');
    if (t) { const m = menu.find(x => x.id === t.dataset.toggle); m.aktif = !m.aktif; saveMenu(); renderMenuTable(); }
    if (ed) menuForm(menu.find(x => x.id === ed.dataset.edit));
    if (d) { const m = menu.find(x => x.id === d.dataset.del); if (confirm(`Hapus menu "${m.nama}"?`)) { menu = menu.filter(x => x !== m); saveMenu(); renderMenuTable(); } }
  });
  $('#addMenu').addEventListener('click', () => menuForm(null));
  function menuForm(m) {
    openModal(`<h3>${m ? 'Ubah Menu' : 'Tambah Menu'}</h3>
      <form id="menuForm" class="form">
        <label>Nama menu <input id="fNama" required value="${esc(m?.nama || '')}"></label>
        <label>Kategori <select id="fKat">${KATEGORI.map(k => `<option ${m?.kategori === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
        <label>Harga (Rp) <input id="fHarga" required inputmode="numeric" value="${m ? m.harga : ''}"></label>
        <div class="modal-actions"><button type="button" class="btn" id="mCancel">Batal</button><button class="btn primary">Simpan</button></div>
      </form>`);
    $('#mCancel').onclick = closeModal;
    $('#menuForm').onsubmit = e => {
      e.preventDefault();
      const harga = parseInt($('#fHarga').value.replace(/\D/g, ''), 10);
      if (!harga) { toast('Harga belum diisi.'); return; }
      const data = { nama: $('#fNama').value.trim(), kategori: $('#fKat').value, harga };
      if (m) Object.assign(m, data); else menu.push({ id: 'M' + Date.now(), aktif: true, ...data });
      saveMenu(); closeModal(); renderMenuTable(); toast('Menu tersimpan.');
    };
  }

  // ---------- Pengaturan ----------
  function renderSettings() {
    $('#setNama').value = settings.nama; $('#setAlamat').value = settings.alamat; $('#setQris').value = settings.qris;
    $('#setPinKasir').value = settings.pinKasir; $('#setPinPemilik').value = settings.pinPemilik; $('#setSaved').hidden = true;
  }
  $('#settingsForm').addEventListener('submit', e => {
    e.preventDefault();
    const q = $('#setQris').value.trim();
    if (q && !qrisValid(q)) { toast('Kode QRIS tidak valid. Pastikan teks disalin utuh dari QRIS toko.'); return; }
    const pk = $('#setPinKasir').value.trim(), pp = $('#setPinPemilik').value.trim();
    if (!/^\d{4,6}$/.test(pk) || !/^\d{4,6}$/.test(pp) || pk === pp) { toast('PIN harus 4–6 angka dan PIN kasir berbeda dengan PIN pemilik.'); return; }
    Object.assign(settings, { nama: $('#setNama').value.trim(), alamat: $('#setAlamat').value.trim(), qris: q || demoQris(), pinKasir: pk, pinPemilik: pp });
    saveSettings(); $('#setSaved').hidden = false;
  });
  $('#backupBtn').addEventListener('click', () => download(`Backup POS NANDO ${ymd(new Date())}.json`, JSON.stringify({ app: 'pos-nando', versi: 1, menu, settings, trx }, null, 1), 'application/json'));
  $('#restoreFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== 'pos-nando') throw 0;
      if (!confirm(`Pulihkan backup? Data sekarang (${trx.length} transaksi) akan diganti dengan ${d.trx.length} transaksi dari file.`)) return;
      menu = d.menu; settings = Object.assign(defaultSettings(), d.settings); trx = d.trx;
      saveMenu(); saveSettings(); saveTrx(); renderSettings(); toast('Backup berhasil dipulihkan.');
    } catch { toast('File backup tidak dikenali.'); }
    e.target.value = '';
  });
  $('#wipeBtn').addEventListener('click', () => {
    if (confirm('Hapus SEMUA transaksi di perangkat ini? Tindakan ini tidak bisa dibatalkan. Sebaiknya backup dulu.')) { trx = []; saveTrx(); toast('Semua transaksi dihapus.'); }
  });
  $('#demoBtn').addEventListener('click', () => {
    if (!confirm('Tambahkan data transaksi contoh untuk 60 hari terakhir? Data contoh berguna untuk demo laporan.')) return;
    let seed = 20261216;
    const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const pick = a => a[Math.floor(rnd() * a.length)];
    const mains = menu.filter(m => m.kategori !== 'Minuman'), drinks = menu.filter(m => m.kategori === 'Minuman');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const added = [];
    for (let back = 60; back >= 1; back--) {
      const day = new Date(today); day.setDate(day.getDate() - back);
      const n = 35 + Math.floor(rnd() * 50) + (day.getDay() === 0 || day.getDay() === 6 ? 25 : 0);
      const times = Array.from({ length: n }, () => { const peak = rnd() < .55; const h = peak ? (rnd() < .5 ? 11 + rnd() * 2.5 : 17 + rnd() * 3) : 9 + rnd() * 12; return h; }).sort((a, b) => a - b);
      times.forEach((h, i) => {
        const w = new Date(day); w.setHours(Math.floor(h), Math.floor((h % 1) * 60), Math.floor(rnd() * 60));
        const items = [];
        const porsi = 1 + Math.floor(rnd() * rnd() * 4);
        for (let p = 0; p < porsi; p++) { const m = pick(mains); const ex = items.find(x => x.id === m.id); if (ex) ex.qty++; else items.push({ id: m.id, nama: m.nama, kategori: m.kategori, harga: m.harga, qty: 1, mie: MIE_KATEGORI.includes(m.kategori) ? pick(['Mie', 'Mie', 'Mie', 'Bihun', 'Mie Lebar']) : '' }); }
        if (rnd() < .7) { const dk = pick(drinks); items.push({ id: dk.id, nama: dk.nama, kategori: dk.kategori, harga: dk.harga, qty: porsi, mie: '' }); }
        const total = items.reduce((a, x) => a + x.harga * x.qty, 0);
        const metode = rnd() < .52 ? 'QRIS' : 'Tunai';
        const bayar = metode === 'Tunai' ? Math.ceil(total / 10000) * 10000 + (rnd() < .3 ? 50000 : 0) : total;
        added.push({ id: `TRX-${ymd(w).replace(/-/g, '')}-${String(i + 1).padStart(4, '0')}`, waktu: w.getTime(), metode, total, bayar, kembali: metode === 'Tunai' ? bayar - total : 0, items, status: rnd() < .01 ? 'Batal' : 'Lunas', alasanBatal: '', kasir: 'kasir', contoh: true });
      });
    }
    const ids = new Set(trx.map(t => t.id));
    trx = trx.concat(added.filter(t => !ids.has(t.id))).sort((a, b) => a.waktu - b.waktu);
    if (saveTrx()) toast(`${added.length} transaksi contoh ditambahkan.`);
  });

  // ---------- PWA ----------
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installBtn').hidden = true; });
  const net = () => { $('#netStatus').textContent = navigator.onLine ? '● Online' : '● Offline'; };
  window.addEventListener('online', net); window.addEventListener('offline', net); net();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  // test hooks (dipakai saat pengujian otomatis)
  window.__nando = { qrisValid, qrisWithAmount, demoQris, crc16 };

  if (role) enterApp();
})();
