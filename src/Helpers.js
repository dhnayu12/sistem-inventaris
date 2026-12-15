/**
 * Helpers.js
 * Fungsi bantu yang dipakai bersama oleh semua modul
 * (Kategori, Barang, Transaksi, dst).
 * Awalan nama "_" di akhir = fungsi internal.
 */

// Nama sheet disimpan di satu tempat agar tidak salah ketik.
const SHEET_BARANG = 'Barang';
const SHEET_KATEGORI = 'Kategori';
const SHEET_MASUK = 'Barang_Masuk';
const SHEET_KELUAR = 'Barang_Keluar';
const SHEET_USERS = 'Users';
const SHEET_LOG = 'Log_Aktivitas';

// Mengambil objek sheet berdasarkan nama.
function ambilSheet_(nama) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nama);
  if (!sheet) {
    throw new Error('Sheet tidak ditemukan: ' + nama);
  }
  return sheet;
}

// Membaca seluruh data sheet menjadi array objek.
// Contoh hasil: [{id_kategori: 'KAT001', nama_kategori: 'Alat Tulis', ...}, ...]
function bacaSemua_(namaSheet) {
  const sheet = ambilSheet_(namaSheet);
  const data = sheet.getDataRange().getValues();
  const header = data[0];

  return data
    .slice(1)
    .filter(function (baris) {
      return baris[0] !== ''; // abaikan baris tanpa ID
    })
    .map(function (baris) {
      const obj = {};
      header.forEach(function (kolom, i) {
        obj[kolom] = baris[i];
      });
      return obj;
    });
}

// Mencari nomor baris (di sheet) dari sebuah ID. Hasil -1 jika tidak ada.
function cariBaris_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return -1;
  }
  const daftarId = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < daftarId.length; i++) {
    if (String(daftarId[i][0]) === String(id)) {
      return i + 2; // +2: indeks mulai 0 dan baris 1 adalah header
    }
  }
  return -1;
}

// Membuat ID berikutnya, misalnya KAT001 -> KAT002.
function buatId_(namaSheet, prefix) {
  const sheet = ambilSheet_(namaSheet);
  const lastRow = sheet.getLastRow();
  let terbesar = 0;

  if (lastRow >= 2) {
    sheet
      .getRange(2, 1, lastRow - 1, 1)
      .getValues()
      .forEach(function (baris) {
        const angka = parseInt(String(baris[0]).replace(prefix, ''), 10);
        if (!isNaN(angka) && angka > terbesar) {
          terbesar = angka;
        }
      });
  }
  return prefix + String(terbesar + 1).padStart(3, '0');
}

// Membersihkan teks dari input pengguna.
function bersihkanTeks_(nilai) {
  let teks = String(nilai === null || nilai === undefined ? '' : nilai).trim();
  // Keamanan: teks berawalan = + - @ akan dibaca Sheets sebagai rumus.
  // Tanda petik di depan memaksanya tetap menjadi teks biasa.
  if (/^[=+\-@]/.test(teks)) {
    teks = "'" + teks;
  }
  return teks;
}
