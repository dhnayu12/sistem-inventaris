/**
 * Laporan.js
 * Laporan stok, barang masuk, barang keluar, dan riwayat transaksi.
 * Satu fungsi (getLaporan_) menyiapkan data untuk layar DAN untuk PDF,
 * sehingga isi keduanya selalu sama.
 */

const JUDUL_LAPORAN = {
  stok: 'Laporan Stok Barang',
  masuk: 'Laporan Barang Masuk',
  keluar: 'Laporan Barang Keluar',
  riwayat: 'Riwayat Transaksi'
};

function tanggalOpsional_(nilai, nama) {
  const t = String(nilai || '').trim();
  if (t === '') return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    throw new Error(nama + ' tidak valid.');
  }
  return t;
}

// Hasil: { judul, periode, ringkasan, kolom: [...], baris: [[...], ...] }
function getLaporan_(jenis, dari, sampai) {
  if (!JUDUL_LAPORAN[jenis]) {
    throw new Error('Jenis laporan tidak dikenal.');
  }
  dari = tanggalOpsional_(dari, 'Tanggal awal');
  sampai = tanggalOpsional_(sampai, 'Tanggal akhir');
  if (dari && sampai && dari > sampai) {
    throw new Error('Tanggal awal tidak boleh setelah tanggal akhir.');
  }

  const dalamRentang = function (t) {
    return (!dari || t.tanggal >= dari) && (!sampai || t.tanggal <= sampai);
  };
  const periode = jenis === 'stok'
    ? 'Posisi stok per ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy')
    : 'Periode: ' + (dari || 'awal') + ' s/d ' + (sampai || 'sekarang');

  const hasil = { judul: JUDUL_LAPORAN[jenis], periode: periode };

  if (jenis === 'stok') {
    const barang = getBarang_();
    hasil.kolom = ['Kode', 'Nama', 'Kategori', 'Satuan', 'Stok Awal', 'Masuk', 'Keluar', 'Stok Akhir', 'Status'];
    hasil.baris = barang.map(function (b) {
      return [b.kode, b.nama, b.nama_kategori, b.satuan, b.stok_awal, b.total_masuk,
        b.total_keluar, b.stok_akhir, b.status_stok];
    });
    const menipis = barang.filter(function (b) { return b.status_stok === 'Menipis'; }).length;
    const habis = barang.filter(function (b) { return b.status_stok === 'Habis'; }).length;
    hasil.ringkasan = barang.length + ' barang, ' + menipis + ' menipis, ' + habis + ' habis';
    return hasil;
  }

  if (jenis === 'masuk' || jenis === 'keluar') {
    const data = getTransaksi_(jenis).filter(dalamRentang);
    hasil.kolom = ['Tanggal', 'Kode', 'Barang', 'Jumlah', jenis === 'masuk' ? 'Supplier' : 'Penerima', 'Keterangan'];
    hasil.baris = data.map(function (t) {
      return [t.tanggal, t.kode, t.nama_barang, t.jumlah + ' ' + t.satuan, t.pihak, t.keterangan];
    });
    hasil.ringkasan = data.length + ' transaksi';
    return hasil;
  }

  // riwayat: gabungan masuk + keluar, terbaru di atas
  const gabungan = [];
  ['masuk', 'keluar'].forEach(function (j) {
    getTransaksi_(j).filter(dalamRentang).forEach(function (t) {
      gabungan.push({ jenis: j === 'masuk' ? 'Masuk' : 'Keluar', t: t });
    });
  });
  gabungan.sort(function (a, b) {
    if (a.t.tanggal !== b.t.tanggal) return a.t.tanggal < b.t.tanggal ? 1 : -1;
    return a.t.id < b.t.id ? 1 : -1;
  });
  hasil.kolom = ['Tanggal', 'Jenis', 'Kode', 'Barang', 'Jumlah', 'Pihak', 'Keterangan'];
  hasil.baris = gabungan.map(function (g) {
    return [g.t.tanggal, g.jenis, g.t.kode, g.t.nama_barang, g.t.jumlah + ' ' + g.t.satuan,
      g.t.pihak, g.t.keterangan];
  });
  hasil.ringkasan = gabungan.length + ' transaksi';
  return hasil;
}

// ---------- PDF ----------
function escHtml_(nilai) {
  return String(nilai === null || nilai === undefined ? '' : nilai)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bangunHtmlLaporan_(lap) {
  const sel = 'border:1px solid #94a3b8;padding:4px 6px;';
  const kepala = lap.kolom.map(function (k) {
    return '<th style="' + sel + 'background:#e2e8f0;text-align:left;">' + escHtml_(k) + '</th>';
  }).join('');
  const isi = lap.baris.length
    ? lap.baris.map(function (baris) {
        return '<tr>' + baris.map(function (c) {
          return '<td style="' + sel + '">' + escHtml_(c) + '</td>';
        }).join('') + '</tr>';
      }).join('')
    : '<tr><td style="' + sel + '" colspan="' + lap.kolom.length + '">Tidak ada data.</td></tr>';
  const dicetak = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy HH:mm');

  return '<html><body style="font-family:Arial,sans-serif;font-size:10px;color:#0f172a;">' +
    '<h2 style="margin:0 0 4px;">' + escHtml_(lap.judul) + '</h2>' +
    '<div>' + escHtml_(lap.periode) + '</div>' +
    '<div style="margin-bottom:10px;">' + escHtml_(lap.ringkasan) + ' | Dicetak: ' + dicetak + '</div>' +
    '<table style="border-collapse:collapse;width:100%;"><tr>' + kepala + '</tr>' + isi + '</table>' +
    '</body></html>';
}

// Mengembalikan file PDF dalam bentuk teks base64 agar bisa dikirim ke browser.
function unduhLaporanPdf_(jenis, dari, sampai) {
  const lap = getLaporan_(jenis, dari, sampai);
  const blob = Utilities.newBlob(bangunHtmlLaporan_(lap), 'text/html', 'laporan.html')
    .getAs('application/pdf');
  const tgl = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  return {
    nama: 'Laporan_' + jenis + '_' + tgl + '.pdf',
    base64: Utilities.base64Encode(blob.getBytes())
  };
}

// ---------- Fungsi uji ----------
function ujiLaporan() {
  ['stok', 'masuk', 'keluar', 'riwayat'].forEach(function (j) {
    const l = getLaporan_(j, '', '');
    Logger.log(j + ': ' + l.kolom.length + ' kolom, ' + l.baris.length + ' baris | ' + l.ringkasan);
  });
  try {
    getLaporan_('stok', '2026-12-31', '2026-01-01');
    Logger.log('GAGAL: rentang terbalik seharusnya ditolak.');
  } catch (e) {
    Logger.log('OK ditolak - rentang terbalik: ' + e.message);
  }
  const pdf = unduhLaporanPdf_('stok', '', '');
  Logger.log('PDF: ' + pdf.nama + ', ' + pdf.base64.length + ' karakter base64');
}
