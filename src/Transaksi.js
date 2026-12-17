/**
 * Transaksi.js
 * Barang Masuk dan Barang Keluar. Stok akhir ikut berubah otomatis
 * karena getBarang_() menghitungnya dari dua sheet ini.
 * Catatan: transaksi tidak diubah, hanya ditambah atau dihapus (koreksi = hapus lalu input ulang).
 */

const JENIS_TRANSAKSI = {
  masuk: { sheet: SHEET_MASUK, prefix: 'MSK', kolomId: 'id_masuk', pihak: 'supplier' },
  keluar: { sheet: SHEET_KELUAR, prefix: 'KLR', kolomId: 'id_keluar', pihak: 'penerima' }
};

// ID pengguna yang sedang login (diisi oleh api() di Auth.js).
function idUserSaatIni_() {
  return PENGGUNA_AKTIF_ ? PENGGUNA_AKTIF_.id_user : 'SISTEM';
}

function formatTanggal_(nilai) {
  if (nilai instanceof Date) {
    return Utilities.formatDate(nilai, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(nilai);
}

// ---------- READ ----------
function getTransaksi_(jenis) {
  const cfg = JENIS_TRANSAKSI[jenis];
  const infoBarang = {};
  getBarang_().forEach(function (b) { infoBarang[b.id_barang] = b; });

  return bacaSemua_(cfg.sheet)
    .map(function (t) {
      const b = infoBarang[String(t.id_barang)] || {};
      return {
        id: t[cfg.kolomId],
        tanggal: formatTanggal_(t.tanggal), // Date tidak bisa dikirim ke browser, jadi diubah ke teks
        id_barang: t.id_barang,
        kode: b.kode || '-',
        nama_barang: b.nama || '(barang dihapus)',
        satuan: b.satuan || '',
        jumlah: Number(t.jumlah) || 0,
        pihak: t[cfg.pihak],
        keterangan: t.keterangan,
        id_user: t.id_user
      };
    })
    .sort(function (a, b) { // terbaru di atas
      if (a.tanggal !== b.tanggal) return a.tanggal < b.tanggal ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
}

function getBarangMasuk_() { return getTransaksi_('masuk'); }
function getBarangKeluar_() { return getTransaksi_('keluar'); }

// ---------- CREATE ----------
function tambahTransaksi_(jenis, data) {
  const cfg = JENIS_TRANSAKSI[jenis];
  return denganKunci_(function () {
    const teksTanggal = String(data.tanggal || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(teksTanggal)) {
      throw new Error('Tanggal tidak valid.');
    }
    const zona = Session.getScriptTimeZone();
    const tanggal = Utilities.parseDate(teksTanggal, zona, 'yyyy-MM-dd');
    if (Utilities.formatDate(tanggal, zona, 'yyyy-MM-dd') !== teksTanggal) {
      throw new Error('Tanggal tidak valid.'); // misalnya 2026-02-31
    }

    const barang = getBarang_().filter(function (b) {
      return b.id_barang === String(data.id_barang);
    })[0];
    if (!barang) {
      throw new Error('Barang tidak valid atau tidak ditemukan.');
    }

    const jumlah = parseAngka_(data.jumlah, 'Jumlah');
    if (jumlah <= 0) {
      throw new Error('Jumlah harus lebih dari 0.');
    }
    // Aturan utama barang keluar: tidak boleh melebihi stok yang ada.
    if (jenis === 'keluar' && jumlah > barang.stok_akhir) {
      throw new Error('Stok tidak cukup. Stok tersedia: ' + barang.stok_akhir + ' ' + barang.satuan + '.');
    }

    const pihak = bersihkanTeks_(data[cfg.pihak]);
    const keterangan = bersihkanTeks_(data.keterangan);
    if (pihak.length > 100) throw new Error('Nama ' + cfg.pihak + ' maksimal 100 karakter.');
    if (keterangan.length > 200) throw new Error('Keterangan maksimal 200 karakter.');

    const sheet = ambilSheet_(cfg.sheet);
    const id = buatId_(cfg.sheet, cfg.prefix);
    sheet.appendRow([id, tanggal, barang.id_barang, jumlah, pihak, keterangan, idUserSaatIni_()]);
    sheet.getRange(sheet.getLastRow(), 2).setNumberFormat('yyyy-mm-dd');
    return { id: id };
  });
}

function tambahBarangMasuk_(data) { return tambahTransaksi_('masuk', data); }
function tambahBarangKeluar_(data) { return tambahTransaksi_('keluar', data); }

// ---------- DELETE ----------
function hapusTransaksi_(jenis, id) {
  const cfg = JENIS_TRANSAKSI[jenis];
  return denganKunci_(function () {
    const sheet = ambilSheet_(cfg.sheet);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) {
      throw new Error('Transaksi tidak ditemukan: ' + id);
    }

    // Menghapus barang masuk mengurangi stok, jadi stok tidak boleh jadi negatif.
    if (jenis === 'masuk') {
      const t = getTransaksi_('masuk').filter(function (x) { return x.id === id; })[0];
      const barang = getBarang_().filter(function (b) { return b.id_barang === String(t.id_barang); })[0];
      if (barang && barang.stok_akhir - t.jumlah < 0) {
        throw new Error('Tidak bisa dihapus: stok akhir akan menjadi negatif (barang sudah keluar).');
      }
    }
    sheet.deleteRow(baris);
    return { id: id, dihapus: true };
  });
}

function hapusBarangMasuk_(id) { return hapusTransaksi_('masuk', id); }
function hapusBarangKeluar_(id) { return hapusTransaksi_('keluar', id); }

// ---------- Fungsi uji (membersihkan dirinya sendiri) ----------
function ujiTransaksi() {
  const hariIni = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const brg = tambahBarang_({
    kode: 'TRX-UJI', nama: 'Barang Uji Transaksi', id_kategori: 'KAT001',
    satuan: 'pcs', stok_awal: 0, stok_minimum: 2
  });
  const stok = function () { return getBarangById_(brg.id_barang).stok_akhir; };
  const coba = function (label, fungsi) {
    try { fungsi(); Logger.log('GAGAL (seharusnya ditolak): ' + label); }
    catch (e) { Logger.log('OK ditolak - ' + label + ': ' + e.message); }
  };

  const masuk = tambahBarangMasuk_({ tanggal: hariIni, id_barang: brg.id_barang, jumlah: 10, supplier: 'Uji' });
  Logger.log('1. Masuk 10        -> stok ' + stok() + ' (harus 10)');

  const keluar = tambahBarangKeluar_({ tanggal: hariIni, id_barang: brg.id_barang, jumlah: 4, penerima: 'Uji' });
  Logger.log('2. Keluar 4        -> stok ' + stok() + ' (harus 6)');

  coba('keluar melebihi stok', function () {
    tambahBarangKeluar_({ tanggal: hariIni, id_barang: brg.id_barang, jumlah: 7 });
  });
  coba('jumlah 0', function () {
    tambahBarangMasuk_({ tanggal: hariIni, id_barang: brg.id_barang, jumlah: 0 });
  });
  coba('tanggal tidak valid', function () {
    tambahBarangMasuk_({ tanggal: '2026-02-31', id_barang: brg.id_barang, jumlah: 1 });
  });
  coba('hapus masuk yang sudah terpakai', function () { hapusBarangMasuk_(masuk.id); });

  hapusBarangKeluar_(keluar.id);
  Logger.log('3. Hapus keluar    -> stok ' + stok() + ' (harus 10)');
  hapusBarangMasuk_(masuk.id);
  Logger.log('4. Hapus masuk     -> stok ' + stok() + ' (harus 0)');

  hapusBarang_(brg.id_barang);
  Logger.log('5. Data uji dibersihkan.');
}
