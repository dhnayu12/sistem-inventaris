/**
 * Database.js
 * Membuat struktur database (6 sheet) di Google Sheets.
 * Jalankan setupDatabase() sekali saja di awal project.
 */

// 1. SKEMA: daftar sheet beserta nama kolomnya.
//    Ingin menambah kolom? Cukup ubah daftar ini lalu jalankan ulang
//    setupDatabase() pada sheet yang masih kosong.
const SKEMA_DATABASE = {
  Barang: ['id_barang', 'kode', 'nama', 'id_kategori', 'satuan', 'stok_awal', 'stok_minimum'],
  Kategori: ['id_kategori', 'nama_kategori', 'deskripsi'],
  Barang_Masuk: ['id_masuk', 'tanggal', 'id_barang', 'jumlah', 'supplier', 'keterangan', 'id_user'],
  Barang_Keluar: ['id_keluar', 'tanggal', 'id_barang', 'jumlah', 'penerima', 'keterangan', 'id_user'],
  Users: ['id_user', 'nama', 'username', 'password_hash', 'salt', 'role', 'status'],
  Log_Aktivitas: ['id_log', 'waktu', 'id_user', 'aksi', 'detail']
};

// 2. FUNGSI UTAMA: membuat semua sheet dan header-nya.
function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const daftarNama = Object.keys(SKEMA_DATABASE);

  daftarNama.forEach(function (nama) {
    // Ambil sheet jika sudah ada, kalau belum ada buat baru.
    let sheet = ss.getSheetByName(nama);
    if (!sheet) {
      sheet = ss.insertSheet(nama);
    }

    // Tulis header hanya jika sheet masih kosong (aman dijalankan ulang).
    if (sheet.getLastRow() === 0) {
      const header = SKEMA_DATABASE[nama];
      sheet
        .getRange(1, 1, 1, header.length)
        .setValues([header])
        .setFontWeight('bold')
        .setBackground('#1e293b')
        .setFontColor('#ffffff');
      sheet.setFrozenRows(1); // baris header tidak ikut tergulung
    }
  });

  hapusSheetBawaan_(ss);
  ss.toast('Database siap: ' + daftarNama.length + ' sheet.', 'Setup selesai');
}

// 3. Menghapus sheet bawaan kosong ("Sheet1" / "Lembar1").
//    Tanda _ di akhir nama = fungsi internal, bukan untuk dipanggil dari web.
function hapusSheetBawaan_(ss) {
  const namaBawaan = ['Sheet1', 'Lembar1', 'Sheet 1'];
  ss.getSheets().forEach(function (sheet) {
    const kosong = sheet.getLastRow() === 0 && sheet.getLastColumn() === 0;
    if (kosong && namaBawaan.indexOf(sheet.getName()) !== -1) {
      ss.deleteSheet(sheet);
    }
  });
}

// 4. OPSIONAL: data contoh untuk percobaan. Hanya diisi jika sheet masih kosong.
function isiDataContoh() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const kategori = ss.getSheetByName('Kategori');
  if (kategori.getLastRow() === 1) {
    kategori.appendRow(['KAT001', 'Alat Tulis', 'Pulpen, pensil, buku']);
    kategori.appendRow(['KAT002', 'Elektronik', 'Kabel, charger, mouse']);
    kategori.appendRow(['KAT003', 'Perlengkapan Kantor', 'Kertas, map, staples']);
  }

  const barang = ss.getSheetByName('Barang');
  if (barang.getLastRow() === 1) {
    barang.appendRow(['BRG001', 'ATK-001', 'Pulpen Hitam', 'KAT001', 'pcs', 100, 20]);
    barang.appendRow(['BRG002', 'ELK-001', 'Mouse USB', 'KAT002', 'unit', 15, 5]);
    barang.appendRow(['BRG003', 'KTR-001', 'Kertas A4 80gsm', 'KAT003', 'rim', 30, 10]);
  }

  ss.toast('Data contoh ditambahkan.', 'Selesai');
}
