/**
 * Pemulihan.js
 * Pemulihan darurat akun yang lupa password (terutama admin).
 * Hanya berfungsi jika pemilik project mengisi Script Properties di editor Apps Script,
 * jadi orang lain tidak bisa memakainya.
 *
 * Cara pakai:
 * 1. Project Settings > Script Properties, tambahkan dua properti:
 *      PEMULIHAN_USERNAME = username yang lupa password (contoh: admin)
 *      PEMULIHAN_PASSWORD = password baru (minimal 8 karakter)
 * 2. Jalankan fungsi pulihkanAkun() dari editor.
 * Kedua properti otomatis dihapus setelah dipakai.
 */
function pulihkanAkun() {
  const props = PropertiesService.getScriptProperties();
  const username = String(props.getProperty('PEMULIHAN_USERNAME') || '').trim().toLowerCase();
  const password = props.getProperty('PEMULIHAN_PASSWORD');
  if (!username || !password) {
    throw new Error('Isi dulu Script Property PEMULIHAN_USERNAME dan PEMULIHAN_PASSWORD.');
  }
  validasiPassword_(password);

  const idUser = denganKunci_(function () {
    const user = cariPengguna_(function (u) {
      return String(u.username).toLowerCase() === username;
    });
    if (!user) {
      throw new Error('Username tidak ditemukan: ' + username);
    }
    const sheet = ambilSheet_(SHEET_USERS);
    const baris = cariBaris_(sheet, user.id_user);
    simpanPasswordBaru_(sheet, baris, password); // sesi lama otomatis tidak berlaku
    sheet.getRange(baris, 7).setValue('Aktif');   // sekaligus mengaktifkan akun jika sempat nonaktif
    // Hapus penguncian akibat salah password berulang kali.
    CacheService.getScriptCache().remove('gagal_' + Utilities.base64EncodeWebSafe(username));
    return String(user.id_user);
  });

  catatLog_(idUser, 'PEMULIHAN_AKUN', username);
  props.deleteProperty('PEMULIHAN_USERNAME');
  props.deleteProperty('PEMULIHAN_PASSWORD');
  Logger.log('Password akun "' + username + '" sudah diganti dan akun diaktifkan. Properti pemulihan dihapus.');
}
