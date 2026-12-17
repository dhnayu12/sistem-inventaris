/**
 * Auth.js
 * Login, sesi, hak akses (Admin / Staf), dan log aktivitas.
 *
 * Prinsip keamanan:
 * 1. Hanya doGet, include, login, logout, cekSesi, dan api yang bisa dipanggil dari browser.
 *    Semua fungsi lain berakhiran "_" (privat) sehingga tidak bisa dipanggil langsung.
 * 2. Semua aksi data lewat api(), yang memeriksa sesi DAN peran pengguna di server.
 * 3. Password tidak pernah disimpan; hanya hash + salt.
 */

const SESI_DETIK = 21600;       // 6 jam (batas maksimum CacheService)
const MAKS_GAGAL_LOGIN = 5;     // percobaan gagal sebelum dikunci sementara
const KUNCI_LOGIN_DETIK = 900;  // 15 menit

// Pengguna yang sedang memproses permintaan (diisi oleh api()).
var PENGGUNA_AKTIF_ = null;

// ---------- Password ----------
// SHA-256 yang diulang 1000 kali dengan salt, supaya sulit ditebak lewat percobaan massal.
function hashPassword_(password, salt) {
  let h = salt + password;
  for (let i = 0; i < 1000; i++) {
    const bytes = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8);
    h = bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
  }
  return h;
}

// Perbandingan teks yang waktunya tidak bergantung pada letak perbedaan.
function samaAman_(a, b) {
  if (a.length !== b.length) return false;
  let selisih = 0;
  for (let i = 0; i < a.length; i++) {
    selisih |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return selisih === 0;
}

// ---------- Admin pertama ----------
// Cara pakai: isi Script Property ADMIN_PASSWORD (Project Settings), lalu jalankan fungsi ini.
// Password tidak ditulis di kode, jadi aman walau repository GitHub bersifat publik.
function buatAdminAwal() {
  const props = PropertiesService.getScriptProperties();
  const password = props.getProperty('ADMIN_PASSWORD');
  if (!password) {
    throw new Error('Isi dulu Script Property ADMIN_PASSWORD di Project Settings.');
  }
  if (password.length < 8) {
    throw new Error('Password minimal 8 karakter.');
  }
  if (bacaSemua_(SHEET_USERS).length > 0) {
    throw new Error('Pengguna sudah ada. Fungsi ini hanya untuk pengguna pertama.');
  }
  const salt = Utilities.getUuid();
  const sheet = ambilSheet_(SHEET_USERS);
  const baris = sheet.getLastRow() + 1;
  // Format teks agar hash/salt tidak pernah dibaca Sheets sebagai angka.
  sheet.getRange(baris, 1, 1, 7).setNumberFormat('@').setValues([[
    'USR001', 'Administrator', 'admin', hashPassword_(password, salt), salt, 'admin', 'Aktif'
  ]]);
  props.deleteProperty('ADMIN_PASSWORD');
  Logger.log('Admin awal dibuat. Username: admin. Script Property ADMIN_PASSWORD sudah dihapus.');
}

// ---------- Log aktivitas ----------
function catatLog_(idUser, aksi, detail) {
  try {
    denganKunci_(function () {
      const sheet = ambilSheet_(SHEET_LOG);
      const id = buatId_(SHEET_LOG, 'LOG');
      sheet.appendRow([id, new Date(), idUser, aksi, bersihkanTeks_(detail).slice(0, 300)]);
      sheet.getRange(sheet.getLastRow(), 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    });
  } catch (e) {
    Logger.log('Gagal mencatat log: ' + e.message); // kegagalan log tidak boleh menggagalkan aksi utama
  }
}

// ---------- Login / sesi ----------
function cariPengguna_(filter) {
  return bacaSemua_(SHEET_USERS).filter(filter)[0];
}

function infoPengguna_(u) {
  return {
    id_user: String(u.id_user),
    nama: String(u.nama),
    username: String(u.username),
    role: String(u.role).toLowerCase()
  };
}

// Dipanggil dari halaman login. Mengembalikan token sesi.
function login(username, password) {
  username = String(username || '').trim().toLowerCase();
  password = String(password || '');
  if (!username || !password) {
    throw new Error('Username dan password wajib diisi.');
  }
  const pesanGagal = 'Username atau password salah.';
  if (username.length > 50 || password.length > 200) {
    throw new Error(pesanGagal);
  }

  const cache = CacheService.getScriptCache();
  const kunciGagal = 'gagal_' + Utilities.base64EncodeWebSafe(username);
  const gagal = Number(cache.get(kunciGagal) || 0);
  if (gagal >= MAKS_GAGAL_LOGIN) {
    throw new Error('Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.');
  }

  const user = cariPengguna_(function (u) {
    return String(u.username).toLowerCase() === username;
  });
  // Hash tetap dihitung walau pengguna tidak ada, agar waktu respons tidak membocorkan username.
  const hashDicoba = hashPassword_(password, user ? String(user.salt) : 'garam-palsu');
  const cocok = user && samaAman_(hashDicoba, String(user.password_hash));

  if (!cocok) {
    cache.put(kunciGagal, String(gagal + 1), KUNCI_LOGIN_DETIK);
    Utilities.sleep(700);
    catatLog_('-', 'LOGIN_GAGAL', username);
    throw new Error(pesanGagal);
  }
  if (String(user.status) !== 'Aktif') {
    throw new Error('Akun tidak aktif. Hubungi admin.');
  }

  const token = Utilities.getUuid() + Utilities.getUuid();
  // Sesi menyimpan ID + potongan hash password: jika password diganti, sesi lama otomatis tidak berlaku.
  cache.put('sesi_' + token, String(user.id_user) + '|' + String(user.password_hash).slice(0, 16), SESI_DETIK);
  cache.remove(kunciGagal);
  catatLog_(String(user.id_user), 'LOGIN', '');

  const info = infoPengguna_(user);
  info.token = token;
  return info;
}

function logout(token) {
  try {
    const user = penggunaDariSesi_(token);
    catatLog_(user.id_user, 'LOGOUT', '');
  } catch (e) { /* sesi sudah berakhir, tidak apa-apa */ }
  CacheService.getScriptCache().remove('sesi_' + String(token || ''));
  return true;
}

// Memeriksa token. Data pengguna dibaca ulang dari sheet setiap kali, sehingga
// perubahan peran atau penonaktifan akun langsung berlaku.
function penggunaDariSesi_(token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9-]{20,100}$/.test(token)) {
    throw new Error('SESI_HABIS');
  }
  const cache = CacheService.getScriptCache();
  const nilai = cache.get('sesi_' + token);
  if (!nilai) {
    throw new Error('SESI_HABIS');
  }
  const bagian = nilai.split('|');
  const user = cariPengguna_(function (u) { return String(u.id_user) === bagian[0]; });
  if (!user || String(user.status) !== 'Aktif' ||
      String(user.password_hash).slice(0, 16) !== bagian[1]) {
    cache.remove('sesi_' + token);
    throw new Error('SESI_HABIS');
  }
  cache.put('sesi_' + token, nilai, SESI_DETIK); // perpanjang selama masih aktif digunakan
  return infoPengguna_(user);
}

// Dipanggil saat halaman dibuka ulang, untuk memeriksa apakah token masih berlaku.
function cekSesi(token) {
  return penggunaDariSesi_(token);
}

// ---------- Pintu masuk tunggal untuk semua aksi data ----------
// Daftar putih: hanya fungsi di sini yang bisa dipanggil, dan hanya oleh peran yang ditentukan.
function petaApi_() {
  const semua = ['admin', 'staf'];
  const admin = ['admin'];
  return {
    getDashboard: { fn: getDashboard_, peran: semua },
    getKategori: { fn: getKategori_, peran: semua },
    tambahKategori: { fn: tambahKategori_, peran: admin, log: 'TAMBAH_KATEGORI' },
    ubahKategori: { fn: ubahKategori_, peran: admin, log: 'UBAH_KATEGORI' },
    hapusKategori: { fn: hapusKategori_, peran: admin, log: 'HAPUS_KATEGORI' },
    getBarang: { fn: getBarang_, peran: semua },
    tambahBarang: { fn: tambahBarang_, peran: admin, log: 'TAMBAH_BARANG' },
    ubahBarang: { fn: ubahBarang_, peran: admin, log: 'UBAH_BARANG' },
    hapusBarang: { fn: hapusBarang_, peran: admin, log: 'HAPUS_BARANG' },
    getBarangMasuk: { fn: getBarangMasuk_, peran: semua },
    getBarangKeluar: { fn: getBarangKeluar_, peran: semua },
    tambahBarangMasuk: { fn: tambahBarangMasuk_, peran: semua, log: 'BARANG_MASUK' },
    tambahBarangKeluar: { fn: tambahBarangKeluar_, peran: semua, log: 'BARANG_KELUAR' },
    hapusBarangMasuk: { fn: hapusBarangMasuk_, peran: admin, log: 'HAPUS_MASUK' },
    hapusBarangKeluar: { fn: hapusBarangKeluar_, peran: admin, log: 'HAPUS_KELUAR' },
    getLaporan: { fn: getLaporan_, peran: semua },
    unduhLaporanPdf: { fn: unduhLaporanPdf_, peran: semua, log: 'CETAK_PDF' },
    // Pengguna dan log. Fungsi berisi password memakai detail khusus agar password TIDAK masuk log.
    getPengguna: { fn: getPengguna_, peran: admin },
    tambahPengguna: { fn: tambahPengguna_, peran: admin, log: 'TAMBAH_PENGGUNA',
      detail: function (a) { const d = a[0] || {}; return 'username=' + d.username + ', role=' + d.role; } },
    ubahPengguna: { fn: ubahPengguna_, peran: admin, log: 'UBAH_PENGGUNA',
      detail: function (a) { const d = a[1] || {}; return a[0] + ' -> role=' + d.role + ', status=' + d.status; } },
    resetPassword: { fn: resetPassword_, peran: admin, log: 'RESET_PASSWORD',
      detail: function (a) { return String(a[0]); } },
    gantiPasswordSaya: { fn: gantiPasswordSaya_, peran: semua, log: 'GANTI_PASSWORD',
      detail: function () { return ''; } },
    getLog: { fn: getLog_, peran: admin }
  };
}

function api(token, nama, args) {
  const def = petaApi_()[String(nama)];
  if (!def) {
    throw new Error('Perintah tidak dikenal.');
  }
  const user = penggunaDariSesi_(token);
  if (def.peran.indexOf(user.role) === -1) {
    catatLog_(user.id_user, 'AKSES_DITOLAK', nama);
    throw new Error('Anda tidak memiliki izin untuk aksi ini.');
  }
  PENGGUNA_AKTIF_ = user;
  const daftarArgumen = Array.isArray(args) ? args : [];
  const hasil = def.fn.apply(null, daftarArgumen);
  if (def.log) {
    let detail = '';
    try { detail = def.detail ? def.detail(daftarArgumen) : JSON.stringify(daftarArgumen); } catch (e) {}
    catatLog_(user.id_user, def.log, detail);
  }
  return hasil;
}

// ---------- Fungsi uji (tidak butuh password admin) ----------
function ujiAuth() {
  const mulai = Date.now();
  const h1 = hashPassword_('rahasia123', 'garam');
  const lama = Date.now() - mulai;
  const h2 = hashPassword_('rahasia123', 'garam');
  const h3 = hashPassword_('rahasia123', 'garam2');
  Logger.log('Hash konsisten: ' + (h1 === h2) + ' | salt beda = hash beda: ' + (h1 !== h3) +
    ' | panjang: ' + h1.length + ' | waktu 1 hash: ' + lama + ' ms');

  const coba = function (label, fungsi) {
    try { fungsi(); Logger.log('GAGAL (seharusnya ditolak): ' + label); }
    catch (e) { Logger.log('OK ditolak - ' + label + ': ' + e.message); }
  };
  coba('token palsu', function () { api('token-palsu-yang-tidak-ada-1234567890', 'getBarang', []); });
  coba('perintah tidak dikenal', function () { api('x', 'hapusSemua', []); });
  coba('fungsi privat tidak ada di daftar', function () { api('x', 'getBarang_', []); });
  coba('login salah', function () { login('tidakada', 'salahsemua'); });
}
