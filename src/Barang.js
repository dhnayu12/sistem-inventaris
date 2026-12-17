/**
 * Barang.js
 * CRUD untuk sheet Barang + perhitungan stok otomatis.
 * Kolom: id_barang | kode | nama | id_kategori | satuan | stok_awal | stok_minimum
 *
 * Stok Akhir = Stok Awal + Total Barang Masuk - Total Barang Keluar
 * (stok akhir TIDAK disimpan di sheet, selalu dihitung dari transaksi)
 */

// ---------- Fungsi bantu umum ----------

// Menjalankan sebuah fungsi di dalam kunci (lock) agar aman dari
// penulisan bersamaan. Kunci selalu dilepas, bahkan jika terjadi error.
function denganKunci_(fungsi) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fungsi();
  } finally {
    lock.releaseLock();
  }
}

// Mengubah input menjadi angka yang valid (tidak negatif).
function parseAngka_(nilai, namaField) {
  if (nilai === '' || nilai === null || nilai === undefined) {
    throw new Error(namaField + ' wajib diisi.');
  }
  const angka = Number(String(nilai).replace(',', '.'));
  if (!isFinite(angka)) {
    throw new Error(namaField + ' harus berupa angka.');
  }
  if (angka < 0) {
    throw new Error(namaField + ' tidak boleh negatif.');
  }
  if (angka > 1000000000) {
    throw new Error(namaField + ' terlalu besar.');
  }
  return angka;
}

// Menjumlahkan kolom "jumlah" per id_barang dari sheet transaksi.
// Hasil: { BRG001: 25, BRG002: 3, ... }
function totalPerBarang_(namaSheet) {
  const total = {};
  bacaSemua_(namaSheet).forEach(function (baris) {
    const id = String(baris.id_barang);
    total[id] = (total[id] || 0) + (Number(baris.jumlah) || 0);
  });
  return total;
}

// ---------- READ ----------

// Mengambil semua barang lengkap dengan nama kategori, stok akhir, dan status stok.
function getBarang_() {
  const masuk = totalPerBarang_(SHEET_MASUK);
  const keluar = totalPerBarang_(SHEET_KELUAR);

  const namaKategori = {};
  getKategori_().forEach(function (k) {
    namaKategori[String(k.id_kategori)] = k.nama_kategori;
  });

  return bacaSemua_(SHEET_BARANG).map(function (b) {
    const id = String(b.id_barang);
    const stokAwal = Number(b.stok_awal) || 0;
    const stokMinimum = Number(b.stok_minimum) || 0;
    const stokAkhir = stokAwal + (masuk[id] || 0) - (keluar[id] || 0);

    let status = 'Aman';
    if (stokAkhir <= 0) {
      status = 'Habis';
    } else if (stokAkhir <= stokMinimum) {
      status = 'Menipis';
    }

    return {
      id_barang: id,
      kode: b.kode,
      nama: b.nama,
      id_kategori: b.id_kategori,
      nama_kategori: namaKategori[String(b.id_kategori)] || '(tanpa kategori)',
      satuan: b.satuan,
      stok_awal: stokAwal,
      stok_minimum: stokMinimum,
      total_masuk: masuk[id] || 0,
      total_keluar: keluar[id] || 0,
      stok_akhir: stokAkhir,
      status_stok: status
    };
  });
}

function getBarangById_(id) {
  const hasil = getBarang_().filter(function (b) {
    return b.id_barang === String(id);
  });
  if (hasil.length === 0) {
    throw new Error('Barang tidak ditemukan: ' + id);
  }
  return hasil[0];
}

// ---------- Validasi ----------

// Memeriksa dan membersihkan data barang. Mengembalikan data yang sudah bersih.
// idDikecualikan dipakai saat edit agar kode tidak dianggap bentrok dengan dirinya sendiri.
function validasiBarang_(data, idDikecualikan) {
  const kode = String(data.kode || '').trim().toUpperCase();
  const nama = bersihkanTeks_(data.nama);
  const satuan = bersihkanTeks_(data.satuan);
  const idKategori = String(data.id_kategori || '').trim();

  if (!kode) {
    throw new Error('Kode barang wajib diisi.');
  }
  if (!/^[A-Z0-9][A-Z0-9\-_]*$/.test(kode) || kode.length > 20) {
    throw new Error('Kode hanya boleh huruf, angka, - dan _ (maksimal 20 karakter).');
  }
  if (!nama) {
    throw new Error('Nama barang wajib diisi.');
  }
  if (nama.length > 100) {
    throw new Error('Nama barang maksimal 100 karakter.');
  }
  if (!satuan) {
    throw new Error('Satuan wajib diisi.');
  }
  if (satuan.length > 20) {
    throw new Error('Satuan maksimal 20 karakter.');
  }

  // Relasi: kategori harus benar-benar ada.
  const kategoriAda = getKategori_().some(function (k) {
    return String(k.id_kategori) === idKategori;
  });
  if (!kategoriAda) {
    throw new Error('Kategori tidak valid atau tidak ditemukan.');
  }

  // Kode barang tidak boleh kembar.
  const kodeKembar = bacaSemua_(SHEET_BARANG).some(function (b) {
    return (
      String(b.id_barang) !== String(idDikecualikan) &&
      String(b.kode).toUpperCase() === kode
    );
  });
  if (kodeKembar) {
    throw new Error('Kode barang sudah dipakai.');
  }

  return {
    kode: kode,
    nama: nama,
    id_kategori: idKategori,
    satuan: satuan,
    stok_awal: parseAngka_(data.stok_awal, 'Stok awal'),
    stok_minimum: parseAngka_(data.stok_minimum, 'Stok minimum')
  };
}

// ---------- CREATE ----------
function tambahBarang_(data) {
  return denganKunci_(function () {
    const b = validasiBarang_(data, null);
    const id = buatId_(SHEET_BARANG, 'BRG');
    ambilSheet_(SHEET_BARANG).appendRow([
      id, b.kode, b.nama, b.id_kategori, b.satuan, b.stok_awal, b.stok_minimum
    ]);
    return getBarangById_(id);
  });
}

// ---------- UPDATE ----------
function ubahBarang_(id, data) {
  return denganKunci_(function () {
    const sheet = ambilSheet_(SHEET_BARANG);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) {
      throw new Error('Barang tidak ditemukan: ' + id);
    }

    const b = validasiBarang_(data, id);

    // Aturan bisnis: perubahan stok awal tidak boleh membuat stok akhir negatif.
    const masuk = totalPerBarang_(SHEET_MASUK)[String(id)] || 0;
    const keluar = totalPerBarang_(SHEET_KELUAR)[String(id)] || 0;
    if (b.stok_awal + masuk - keluar < 0) {
      throw new Error('Stok awal terlalu kecil: stok akhir akan menjadi negatif.');
    }

    // Tulis kolom 2 sampai 7 (kode ... stok_minimum) pada baris tersebut.
    sheet.getRange(baris, 2, 1, 6).setValues([[
      b.kode, b.nama, b.id_kategori, b.satuan, b.stok_awal, b.stok_minimum
    ]]);
    return getBarangById_(id);
  });
}

// ---------- DELETE ----------
function hapusBarang_(id) {
  return denganKunci_(function () {
    const sheet = ambilSheet_(SHEET_BARANG);
    const baris = cariBaris_(sheet, id);
    if (baris === -1) {
      throw new Error('Barang tidak ditemukan: ' + id);
    }

    // Aturan integritas: barang yang sudah punya riwayat transaksi tidak boleh dihapus.
    const adaTransaksi = [SHEET_MASUK, SHEET_KELUAR].some(function (namaSheet) {
      return bacaSemua_(namaSheet).some(function (t) {
        return String(t.id_barang) === String(id);
      });
    });
    if (adaTransaksi) {
      throw new Error('Barang sudah memiliki riwayat transaksi, tidak bisa dihapus.');
    }

    sheet.deleteRow(baris);
    return { id_barang: id, dihapus: true };
  });
}

// ---------- Fungsi uji (jalankan manual dari editor) ----------
function ujiBarang() {
  const baru = tambahBarang_({
    kode: 'tes-001',
    nama: 'Barang Uji',
    id_kategori: 'KAT001',
    satuan: 'pcs',
    stok_awal: 10,
    stok_minimum: 5
  });
  Logger.log('1. Tambah : ' + JSON.stringify(baru));

  const diubah = ubahBarang_(baru.id_barang, {
    kode: 'TES-001',
    nama: 'Barang Uji Ubah',
    id_kategori: 'KAT002',
    satuan: 'unit',
    stok_awal: 3,
    stok_minimum: 5
  });
  Logger.log('2. Ubah   : stok_akhir=' + diubah.stok_akhir + ', status=' + diubah.status_stok +
    ', kategori=' + diubah.nama_kategori);

  Logger.log('3. Hapus  : ' + JSON.stringify(hapusBarang_(baru.id_barang)));
  Logger.log('4. Setelah: ' + getBarang_().length + ' barang');
}

// Menguji semua aturan validasi. Setiap kasus HARUS ditolak.
function ujiValidasiBarang() {
  const dasar = {
    kode: 'VAL-001', nama: 'Uji Validasi', id_kategori: 'KAT001',
    satuan: 'pcs', stok_awal: 1, stok_minimum: 1
  };
  const kasus = [
    ['Kode kembar', { kode: 'atk-001' }],
    ['Kode berisi spasi', { kode: 'AB CD' }],
    ['Kategori tidak ada', { id_kategori: 'KAT999' }],
    ['Stok awal negatif', { stok_awal: -5 }],
    ['Stok awal bukan angka', { stok_awal: 'abc' }],
    ['Nama kosong', { nama: '   ' }]
  ];

  kasus.forEach(function (k) {
    const data = Object.assign({}, dasar, k[1]);
    try {
      tambahBarang_(data);
      Logger.log('GAGAL (seharusnya ditolak): ' + k[0]);
    } catch (e) {
      Logger.log('OK ditolak - ' + k[0] + ': ' + e.message);
    }
  });
}

// Menguji relasi: barang yang punya transaksi tidak boleh dihapus,
// dan stok akhir ikut berubah. Data uji dibersihkan di akhir.
function ujiHapusBarangTerpakai() {
  const baru = tambahBarang_({
    kode: 'TRX-001', nama: 'Barang Transaksi', id_kategori: 'KAT001',
    satuan: 'pcs', stok_awal: 10, stok_minimum: 5
  });
  const sheetMasuk = ambilSheet_(SHEET_MASUK);
  sheetMasuk.appendRow(['TES', new Date(), baru.id_barang, 5, 'Uji', '', '']);

  try {
    Logger.log('Stok akhir setelah masuk 5: ' + getBarangById_(baru.id_barang).stok_akhir);
    try {
      hapusBarang_(baru.id_barang);
      Logger.log('GAGAL: seharusnya ditolak.');
    } catch (e) {
      Logger.log('OK ditolak: ' + e.message);
    }
  } finally {
    // Bersihkan data uji.
    sheetMasuk.deleteRow(cariBaris_(sheetMasuk, 'TES'));
    hapusBarang_(baru.id_barang);
    Logger.log('Data uji dibersihkan.');
  }
}
