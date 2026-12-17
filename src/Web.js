/**
 * Web.js
 * Pintu masuk aplikasi web + data untuk dashboard.
 */

// Dijalankan otomatis saat alamat Web App dibuka di browser.
function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Sistem Inventaris')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Menyisipkan isi file HTML lain (Style, Script) ke dalam Index.
function include(nama) {
  return HtmlService.createHtmlOutputFromFile(nama).getContent();
}

// Data ringkasan untuk kartu statistik dan tabel peringatan stok.
function getDashboard_() {
  const barang = getBarang_();
  const perluRestok = barang.filter(function (b) {
    return b.status_stok !== 'Aman';
  });
  return {
    total_barang: barang.length,
    total_kategori: getKategori_().length,
    menipis: perluRestok.filter(function (b) { return b.status_stok === 'Menipis'; }).length,
    habis: perluRestok.filter(function (b) { return b.status_stok === 'Habis'; }).length,
    perlu_restok: perluRestok
  };
}
