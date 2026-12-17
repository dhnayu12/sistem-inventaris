/**
 * Kategori.js
 * CRUD (Create, Read, Update, Delete) untuk sheet Kategori.
 * Kolom: id_kategori | nama_kategori | deskripsi
 */

// ---------- READ: membaca semua kategori ----------
function getKategori_() {
  return bacaSemua_(SHEET_KATEGORI);
}

// ---------- CREATE: menambah kategori ----------
// data = { nama_kategori: '...', deskripsi: '...' }
function tambahKategori_(data) {
  const nama = bersihkanTeks_(data.nama_kategori);
  const deskripsi = bersihkanTeks_(data.deskripsi);

  if (!nama) {
    throw new Error('Nama kategori wajib diisi.');
  }
  if (nama.length > 50) {
    throw new Error('Nama kategori maksimal 50 karakter.');
  }

  // Kunci: mencegah dua orang menambah data di detik yang sama
  // sehingga mendapat ID kembar.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (namaKategoriSudahAda_(nama, null)) {
      throw new Error('Nama kategori sudah dipakai.');
    }
    const id = buatId_(SHEET_KATEGORI, 'KAT');
    ambilSheet_(SHEET_KATEGORI).appendRow([id, nama, deskripsi]);
    return { id_kategori: id, nama_kategori: nama, deskripsi: deskripsi };
  } finally {
    lock.releaseLock();
  }
}

// ---------- UPDATE: mengubah kategori ----------
function ubahKategori_(id, data) {
  const nama = bersihkanTeks_(data.nama_kategori);
  const deskripsi = bersihkanTeks_(data.deskripsi);

  if (!nama) {
    throw new Error('Nama kategori wajib diisi.');
  }
  if (nama.length > 50) {
    throw new Error('Nama kategori maksimal 50 karakter.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ambilSheet_(SHEET_KATEGORI);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) {
      throw new Error('Kategori tidak ditemukan: ' + id);
    }
    if (namaKategoriSudahAda_(nama, id)) {
      throw new Error('Nama kategori sudah dipakai.');
    }
    // Tulis ke kolom 2 dan 3 (nama_kategori, deskripsi) pada baris tersebut.
    sheet.getRange(baris, 2, 1, 2).setValues([[nama, deskripsi]]);
    return { id_kategori: id, nama_kategori: nama, deskripsi: deskripsi };
  } finally {
    lock.releaseLock();
  }
}

// ---------- DELETE: menghapus kategori ----------
function hapusKategori_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ambilSheet_(SHEET_KATEGORI);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) {
      throw new Error('Kategori tidak ditemukan: ' + id);
    }

    // Aturan integritas data: kategori yang masih dipakai barang
    // tidak boleh dihapus.
    const dipakai = bacaSemua_(SHEET_BARANG).some(function (barang) {
      return String(barang.id_kategori) === String(id);
    });
    if (dipakai) {
      throw new Error('Kategori masih dipakai oleh data barang, tidak bisa dihapus.');
    }

    sheet.deleteRow(baris);
    return { id_kategori: id, dihapus: true };
  } finally {
    lock.releaseLock();
  }
}

// ---------- Fungsi internal ----------
// Cek apakah nama sudah dipakai kategori lain (tidak peduli huruf besar/kecil).
// idDikecualikan dipakai saat edit agar data tidak dianggap bentrok dengan dirinya sendiri.
function namaKategoriSudahAda_(nama, idDikecualikan) {
  return getKategori_().some(function (k) {
    return (
      String(k.id_kategori) !== String(idDikecualikan) &&
      String(k.nama_kategori).toLowerCase() === nama.toLowerCase()
    );
  });
}

// ---------- Fungsi uji (jalankan manual dari editor) ----------
function ujiKategori() {
  const baru = tambahKategori_({ nama_kategori: 'Uji Coba', deskripsi: 'Data sementara' });
  Logger.log('1. Tambah  : ' + JSON.stringify(baru));

  Logger.log('2. Baca    : ' + getKategori_().length + ' kategori');

  const diubah = ubahKategori_(baru.id_kategori, {
    nama_kategori: 'Uji Coba Ubah',
    deskripsi: 'Sudah diubah'
  });
  Logger.log('3. Ubah    : ' + JSON.stringify(diubah));

  Logger.log('4. Hapus   : ' + JSON.stringify(hapusKategori_(baru.id_kategori)));
  Logger.log('5. Setelah : ' + getKategori_().length + ' kategori');
}

// Menguji aturan: kategori yang dipakai barang tidak boleh dihapus.
function ujiHapusKategoriTerpakai() {
  try {
    hapusKategori_('KAT001');
    Logger.log('GAGAL: seharusnya ditolak.');
  } catch (e) {
    Logger.log('BERHASIL ditolak: ' + e.message);
  }
}

// Menguji validasi: nama kosong dan nama kembar.
function ujiValidasiKategori() {
  try {
    tambahKategori_({ nama_kategori: '   ', deskripsi: '' });
    Logger.log('GAGAL: nama kosong seharusnya ditolak.');
  } catch (e) {
    Logger.log('Nama kosong ditolak: ' + e.message);
  }
  try {
    tambahKategori_({ nama_kategori: 'alat tulis', deskripsi: '' });
    Logger.log('GAGAL: nama kembar seharusnya ditolak.');
  } catch (e) {
    Logger.log('Nama kembar ditolak: ' + e.message);
  }
}
