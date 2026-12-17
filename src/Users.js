/**
 * Users.js
 * Manajemen pengguna, penggantian password, dan pembaca log aktivitas.
 * Kolom Users: id_user | nama | username | password_hash | salt | role | status
 *
 * Pengguna tidak dihapus, hanya dinonaktifkan, agar jejak di Log_Aktivitas
 * dan kolom id_user pada transaksi tetap bisa ditelusuri.
 */

const DAFTAR_ROLE = ['admin', 'staf'];
const DAFTAR_STATUS = ['Aktif', 'Nonaktif'];

function validasiPassword_(password) {
  const p = String(password || '');
  if (p.length < 8) throw new Error('Password minimal 8 karakter.');
  if (p.length > 100) throw new Error('Password maksimal 100 karakter.');
  return p;
}

function validasiNama_(nilai) {
  const nama = bersihkanTeks_(nilai);
  if (!nama) throw new Error('Nama wajib diisi.');
  if (nama.length > 50) throw new Error('Nama maksimal 50 karakter.');
  return nama;
}

// Data pengguna untuk ditampilkan. TIDAK pernah menyertakan hash atau salt.
function tampilPengguna_(u) {
  return {
    id_user: String(u.id_user),
    nama: String(u.nama),
    username: String(u.username),
    role: String(u.role).toLowerCase(),
    status: String(u.status)
  };
}

// ---------- READ ----------
function getPengguna_() {
  return bacaSemua_(SHEET_USERS).map(tampilPengguna_);
}

// ---------- CREATE ----------
function tambahPengguna_(data) {
  return denganKunci_(function () {
    const nama = validasiNama_(data.nama);
    const username = String(data.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      throw new Error('Username 3-30 karakter: huruf kecil, angka, titik, - dan _.');
    }
    const role = String(data.role || '').toLowerCase();
    if (DAFTAR_ROLE.indexOf(role) === -1) throw new Error('Peran tidak valid.');
    const status = data.status ? String(data.status) : 'Aktif';
    if (DAFTAR_STATUS.indexOf(status) === -1) throw new Error('Status tidak valid.');
    const password = validasiPassword_(data.password);

    const kembar = bacaSemua_(SHEET_USERS).some(function (u) {
      return String(u.username).toLowerCase() === username;
    });
    if (kembar) throw new Error('Username sudah dipakai.');

    const salt = Utilities.getUuid();
    const id = buatId_(SHEET_USERS, 'USR');
    const sheet = ambilSheet_(SHEET_USERS);
    const baris = sheet.getLastRow() + 1;
    sheet.getRange(baris, 1, 1, 7).setNumberFormat('@').setValues([[
      id, nama, username, hashPassword_(password, salt), salt, role, status
    ]]);
    return { id_user: id, nama: nama, username: username, role: role, status: status };
  });
}

// ---------- UPDATE (nama, peran, status) ----------
function ubahPengguna_(id, data) {
  return denganKunci_(function () {
    const sheet = ambilSheet_(SHEET_USERS);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) throw new Error('Pengguna tidak ditemukan: ' + id);

    const nama = validasiNama_(data.nama);
    const role = String(data.role || '').toLowerCase();
    const status = String(data.status || '');
    if (DAFTAR_ROLE.indexOf(role) === -1) throw new Error('Peran tidak valid.');
    if (DAFTAR_STATUS.indexOf(status) === -1) throw new Error('Status tidak valid.');

    // Mencegah admin mengunci dirinya sendiri.
    const diriSendiri = PENGGUNA_AKTIF_ && PENGGUNA_AKTIF_.id_user === String(id);
    if (diriSendiri && (role !== 'admin' || status !== 'Aktif')) {
      throw new Error('Anda tidak bisa menurunkan peran atau menonaktifkan akun Anda sendiri.');
    }

    // Harus selalu ada minimal satu admin aktif.
    const adminAktifLain = bacaSemua_(SHEET_USERS).filter(function (u) {
      return String(u.id_user) !== String(id) &&
        String(u.role).toLowerCase() === 'admin' && String(u.status) === 'Aktif';
    }).length;
    const tetapAdminAktif = role === 'admin' && status === 'Aktif' ? 1 : 0;
    if (adminAktifLain + tetapAdminAktif < 1) {
      throw new Error('Harus ada minimal satu admin yang aktif.');
    }

    sheet.getRange(baris, 2).setValue(nama);
    sheet.getRange(baris, 6, 1, 2).setValues([[role, status]]);
    return tampilPengguna_(bacaSemua_(SHEET_USERS).filter(function (u) {
      return String(u.id_user) === String(id);
    })[0]);
  });
}

// ---------- Password ----------
function simpanPasswordBaru_(sheet, baris, passwordBaru) {
  const salt = Utilities.getUuid();
  // Hash berubah, sehingga semua sesi lama pengguna ini otomatis tidak berlaku lagi.
  sheet.getRange(baris, 4, 1, 2).setNumberFormat('@').setValues([[hashPassword_(passwordBaru, salt), salt]]);
}

// Admin mengatur ulang password pengguna lain.
function resetPassword_(id, passwordBaru) {
  return denganKunci_(function () {
    const sheet = ambilSheet_(SHEET_USERS);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) throw new Error('Pengguna tidak ditemukan: ' + id);
    simpanPasswordBaru_(sheet, baris, validasiPassword_(passwordBaru));
    return { id_user: String(id), direset: true };
  });
}

// Pengguna mengganti password sendiri; password lama wajib benar.
function gantiPasswordSaya_(passwordLama, passwordBaru) {
  return denganKunci_(function () {
    const sheet = ambilSheet_(SHEET_USERS);
    const baris = cariBaris_(sheet, PENGGUNA_AKTIF_.id_user);
    const user = cariPengguna_(function (u) { return String(u.id_user) === PENGGUNA_AKTIF_.id_user; });
    const cocok = samaAman_(hashPassword_(String(passwordLama || ''), String(user.salt)),
      String(user.password_hash));
    if (!cocok) {
      Utilities.sleep(700);
      throw new Error('Password lama salah.');
    }
    simpanPasswordBaru_(sheet, baris, validasiPassword_(passwordBaru));
    return true;
  });
}

// ---------- Log aktivitas (terbaru di atas) ----------
function getLog_(batas) {
  batas = Math.min(Math.max(parseInt(batas, 10) || 100, 1), 500);
  const namaUser = {};
  bacaSemua_(SHEET_USERS).forEach(function (u) { namaUser[String(u.id_user)] = String(u.username); });
  const zona = Session.getScriptTimeZone();

  return bacaSemua_(SHEET_LOG).slice(-batas).reverse().map(function (l) {
    return {
      waktu: l.waktu instanceof Date ? Utilities.formatDate(l.waktu, zona, 'yyyy-MM-dd HH:mm:ss') : String(l.waktu),
      pengguna: namaUser[String(l.id_user)] || String(l.id_user),
      aksi: String(l.aksi),
      detail: String(l.detail)
    };
  });
}

// ---------- Fungsi uji (membersihkan dirinya sendiri) ----------
function ujiPengguna() {
  const coba = function (label, fungsi) {
    try { fungsi(); Logger.log('GAGAL (seharusnya ditolak): ' + label); }
    catch (e) { Logger.log('OK ditolak - ' + label + ': ' + e.message); }
  };

  // Diuji lebih dulu; jika ternyata lolos, peran admin dikembalikan.
  try {
    ubahPengguna_('USR001', { nama: 'Administrator', role: 'staf', status: 'Aktif' });
    Logger.log('GAGAL: admin terakhir berhasil diturunkan.');
    ubahPengguna_('USR001', { nama: 'Administrator', role: 'admin', status: 'Aktif' });
  } catch (e) {
    Logger.log('OK ditolak - menurunkan admin terakhir: ' + e.message);
  }

  const baru = tambahPengguna_({ nama: 'Pengguna Uji', username: 'uji.user', password: 'passwordUji1', role: 'staf' });
  try {
    Logger.log('1. Tambah    : ' + JSON.stringify(baru));
    const info = login('uji.user', 'passwordUji1');
    Logger.log('2. Login uji : role=' + info.role + ', sesi valid=' + (cekSesi(info.token).username === 'uji.user'));

    resetPassword_(baru.id_user, 'passwordBaru99');
    coba('sesi lama setelah password direset', function () { cekSesi(info.token); });
    login('uji.user', 'passwordBaru99');
    Logger.log('3. Login dengan password baru berhasil.');

    ubahPengguna_(baru.id_user, { nama: 'Pengguna Uji', role: 'staf', status: 'Nonaktif' });
    coba('login akun nonaktif', function () { login('uji.user', 'passwordBaru99'); });
    coba('username kembar', function () {
      tambahPengguna_({ nama: 'X', username: 'uji.user', password: 'passwordUji1', role: 'staf' });
    });
    coba('password pendek', function () {
      tambahPengguna_({ nama: 'X', username: 'uji.lain', password: '123', role: 'staf' });
    });
    coba('username tidak valid', function () {
      tambahPengguna_({ nama: 'X', username: 'A B', password: 'passwordUji1', role: 'staf' });
    });
  } finally {
    const sheet = ambilSheet_(SHEET_USERS);
    sheet.deleteRow(cariBaris_(sheet, baru.id_user));
    Logger.log('4. Data uji dibersihkan.');
  }
}
