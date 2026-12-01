const barangModel = require('../models/barangModel');
const stokModel = require('../models/stokModel');
const AppError = require('../utils/AppError');

// Satu-satunya tempat untuk mengatur jumlah baris barang per halaman pada tabel inventaris
const ITEMS_PER_PAGE = 10;
const POSITIVE_INT_REGEX = /^[0-9]+$/;

const VALID_KATEGORI = ['Sport', 'Non-Sport'];
const VALID_KONDISI = ['Baik', 'Cukup', 'Rusak'];
const VALID_URUT_KUNCI = ['kode', 'nama', 'kategori', 'status', 'kondisi', 'ditambahkan', 'diubah'];
const VALID_URUT_ARAH = ['asc', 'desc'];
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function ensureNotArray(value, label) {
  if (Array.isArray(value)) {
    throw new AppError(`Parameter ${label} tidak boleh diulang.`, 400);
  }
}

function parseHalamanParam(halaman) {
  if (halaman === undefined) {
    return null;
  }
  ensureNotArray(halaman, 'halaman');
  const str = String(halaman).trim();
  if (!POSITIVE_INT_REGEX.test(str)) {
    throw new AppError('Parameter halaman harus berupa bilangan bulat minimal 1.', 400);
  }
  const parsed = Number(str);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new AppError('Parameter halaman harus berupa bilangan bulat minimal 1.', 400);
  }
  return parsed;
}

function parseWibDateBound(value, label, { isEndExclusive = false } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  ensureNotArray(value, label);
  const str = String(value).trim();
  const match = DATE_ONLY_REGEX.exec(str);
  if (!match) {
    throw new AppError(`Parameter ${label} harus berformat YYYY-MM-DD yang valid.`, 400);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    throw new AppError(`Tanggal pada parameter ${label} ("${str}") tidak valid secara kalender.`, 400);
  }

  const targetDate = isEndExclusive
    ? new Date(Date.UTC(year, month - 1, day + 1))
    : new Date(Date.UTC(year, month - 1, day));

  const y = String(targetDate.getUTCFullYear()).padStart(4, '0');
  const m = String(targetDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(targetDate.getUTCDate()).padStart(2, '0');

  return {
    raw: str,
    epochMs: Date.parse(`${y}-${m}-${d}T00:00:00+07:00`),
    isoWib: `${y}-${m}-${d}T00:00:00+07:00`
  };
}

function parseSortParams(urutKunci, urutArah) {
  ensureNotArray(urutKunci, 'urutKunci');
  ensureNotArray(urutArah, 'urutArah');

  const rawKey = urutKunci !== undefined && urutKunci !== null ? String(urutKunci).trim() : '';
  const rawDir = urutArah !== undefined && urutArah !== null ? String(urutArah).trim() : '';

  if (rawDir !== '' && !VALID_URUT_ARAH.includes(rawDir)) {
    throw new AppError('Parameter urutArah harus bernilai asc atau desc.', 400);
  }

  if (rawKey === '') {
    return { urutKunci: '', urutArah: '' };
  }

  if (!VALID_URUT_KUNCI.includes(rawKey)) {
    throw new AppError(
      `Parameter urutKunci tidak valid. Nilai yang diizinkan: ${VALID_URUT_KUNCI.join(', ')}.`,
      400
    );
  }

  return {
    urutKunci: rawKey,
    urutArah: rawDir === '' ? 'asc' : rawDir
  };
}

function parseKondisiList(kondisi) {
  if (!kondisi) return [];
  const rawItems = Array.isArray(kondisi) ? kondisi : String(kondisi).split(',');
  return rawItems.map((k) => String(k).trim()).filter((k) => VALID_KONDISI.includes(k));
}

function compareKodeAsc(a, b) {
  return String(a.kode_barang || '').localeCompare(String(b.kode_barang || ''), undefined, {
    numeric: true,
    sensitivity: 'base'
  });
}

function sortItemsInMemory(items, urutKunci, urutArah, { statusStok = '', kondisi = '' } = {}) {
  if (!urutKunci) return items;

  const dirFactor = urutArah === 'desc' ? -1 : 1;
  const selectedKondisi = parseKondisiList(kondisi);
  const statusMode = String(statusStok || '').trim().toUpperCase() === 'DIPINJAM' ? 'DIPINJAM' : 'TERSEDIA';

  return [...items].sort((a, b) => {
    let primaryCmp = 0;

    switch (urutKunci) {
      case 'kode':
        primaryCmp = compareKodeAsc(a, b);
        break;
      case 'nama':
        primaryCmp = String(a.nama_barang || '').localeCompare(String(b.nama_barang || ''), undefined, {
          sensitivity: 'base'
        });
        break;
      case 'kategori': {
        const rankA = a.kategori === 'Non-Sport' ? 0 : a.kategori === 'Sport' ? 1 : 2;
        const rankB = b.kategori === 'Non-Sport' ? 0 : b.kategori === 'Sport' ? 1 : 2;
        primaryCmp = rankA - rankB;
        break;
      }
      case 'status': {
        const valA = statusMode === 'DIPINJAM' ? Number(a.stok_dipinjam) || 0 : Number(a.stok_tersedia) || 0;
        const valB = statusMode === 'DIPINJAM' ? Number(b.stok_dipinjam) || 0 : Number(b.stok_tersedia) || 0;
        primaryCmp = valA - valB;
        break;
      }
      case 'kondisi': {
        if (selectedKondisi.length > 0) {
          const sumKondisi = (item) =>
            selectedKondisi.reduce((acc, k) => acc + (Number(item[KONDISI_FIELD_MAP[k]]) || 0), 0);
          primaryCmp = sumKondisi(a) - sumKondisi(b);
        }
        break;
      }
      case 'ditambahkan': {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
        primaryCmp = timeA - timeB;
        break;
      }
      case 'diubah': {
        const timeA = a.updated_at ? new Date(a.updated_at).getTime() : 0;
        const timeB = b.updated_at ? new Date(b.updated_at).getTime() : 0;
        primaryCmp = timeA - timeB;
        break;
      }
      default:
        primaryCmp = 0;
    }

    const directedPrimary = primaryCmp * dirFactor;
    if (directedPrimary !== 0) return directedPrimary;
    return compareKodeAsc(a, b);
  });
}

const KONDISI_FIELD_MAP = {
  Baik: 'stok_baik',
  Cukup: 'stok_cukup',
  Rusak: 'stok_rusak'
};

function parseNonNegativeInt(value, label) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    throw new AppError(`${label} harus berupa bilangan bulat minimal 0.`, 400);
  }
  return num;
}

function validateBaseFields({ kode_barang, nama_barang, kategori, satuan, deskripsi }) {
  const cleanKode = kode_barang ? String(kode_barang).trim().toUpperCase() : '';
  const cleanNama = nama_barang ? String(nama_barang).trim() : '';
  const cleanKategori = kategori ? String(kategori).trim() : '';
  const cleanSatuan = satuan ? String(satuan).trim() : '';
  const cleanDeskripsi = deskripsi ? String(deskripsi).trim() : '';

  if (!cleanKode || !cleanNama || !cleanSatuan) {
    throw new AppError('Kode barang, nama barang, dan satuan wajib diisi.', 400);
  }

  if (!VALID_KATEGORI.includes(cleanKategori)) {
    throw new AppError('Kategori harus bernilai Sport atau Non-Sport.', 400);
  }

  return {
    kode_barang: cleanKode,
    nama_barang: cleanNama,
    kategori: cleanKategori,
    satuan: cleanSatuan,
    deskripsi: cleanDeskripsi
  };
}

async function listBarang(filters = {}) {
  const tglDitambahDariBound = parseWibDateBound(filters.tglDitambahDari, 'tglDitambahDari', { isEndExclusive: false });
  const tglDitambahSampaiBound = parseWibDateBound(filters.tglDitambahSampai, 'tglDitambahSampai', { isEndExclusive: true });
  const tglDiubahDariBound = parseWibDateBound(filters.tglDiubahDari, 'tglDiubahDari', { isEndExclusive: false });
  const tglDiubahSampaiBound = parseWibDateBound(filters.tglDiubahSampai, 'tglDiubahSampai', { isEndExclusive: true });

  if (
    tglDitambahDariBound &&
    tglDitambahSampaiBound &&
    tglDitambahDariBound.epochMs >= tglDitambahSampaiBound.epochMs
  ) {
    throw new AppError('Tanggal mulai (tglDitambahDari) tidak boleh lebih besar dari tanggal akhir (tglDitambahSampai).', 400);
  }

  if (
    tglDiubahDariBound &&
    tglDiubahSampaiBound &&
    tglDiubahDariBound.epochMs >= tglDiubahSampaiBound.epochMs
  ) {
    throw new AppError('Tanggal mulai (tglDiubahDari) tidak boleh lebih besar dari tanggal akhir (tglDiubahSampai).', 400);
  }

  const sortConfig = parseSortParams(filters.urutKunci, filters.urutArah);
  const requestedPage = parseHalamanParam(filters.halaman);

  const rawItems = await barangModel.findAll({
    ...filters,
    tglDitambahDariIso: tglDitambahDariBound ? tglDitambahDariBound.isoWib : '',
    tglDitambahSampaiIso: tglDitambahSampaiBound ? tglDitambahSampaiBound.isoWib : '',
    tglDiubahDariIso: tglDiubahDariBound ? tglDiubahDariBound.isoWib : '',
    tglDiubahSampaiIso: tglDiubahSampaiBound ? tglDiubahSampaiBound.isoWib : ''
  });

  const allItems = sortItemsInMemory(rawItems, sortConfig.urutKunci, sortConfig.urutArah, filters);

  const summary = allItems.reduce(
    (acc, item) => {
      acc.total_jenis += 1;
      acc.total_unit_aset += item.stok_sistem;
      acc.total_unit_tersedia += item.stok_tersedia;
      acc.total_unit_dipinjam += item.stok_dipinjam;
      acc.total_unit_baik += item.stok_baik;
      acc.total_unit_cukup += item.stok_cukup;
      acc.total_unit_rusak += item.stok_rusak;
      return acc;
    },
    {
      total_jenis: 0,
      total_unit_aset: 0,
      total_unit_tersedia: 0,
      total_unit_dipinjam: 0,
      total_unit_baik: 0,
      total_unit_cukup: 0,
      total_unit_rusak: 0
    }
  );

  if (requestedPage === null) {
    return { items: allItems, summary, pagination: null };
  }

  const totalItem = allItems.length;
  const totalHalaman = Math.max(1, Math.ceil(totalItem / ITEMS_PER_PAGE));
  const halaman = Math.min(requestedPage, totalHalaman);
  const startIndex = (halaman - 1) * ITEMS_PER_PAGE;
  const items = allItems.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  return {
    items,
    summary,
    pagination: {
      halaman,
      perHalaman: ITEMS_PER_PAGE,
      totalItem,
      totalHalaman
    }
  };
}

async function getBarangById(id) {
  const item = await barangModel.findById(id);
  if (!item) {
    throw new AppError('Data barang inventaris tidak ditemukan.', 404);
  }
  return item;
}

async function createBarang(payload, userId) {
  const base = validateBaseFields(payload);
  const stokAwal = parseNonNegativeInt(payload.stok_sistem, 'Stok awal');

  const existingKode = await barangModel.findByKode(base.kode_barang);
  if (existingKode) {
    throw new AppError(`Kode barang "${base.kode_barang}" sudah digunakan oleh "${existingKode.nama_barang}".`, 409);
  }

  const created = await barangModel.create({
    ...base,
    stok_sistem: stokAwal
  });

  await stokModel.createMovement({
    barang_id: created.id,
    user_id: userId,
    tipe: 'CREATE',
    jumlah: created.stok_sistem,
    stok_sebelum: 0,
    stok_sesudah: created.stok_sistem,
    keterangan: `Pendaftaran item baru (${created.kategori}, stok awal ${created.stok_sistem} ${created.satuan} kondisi Baik)`
  });

  return created;
}

async function updateBarang(id, payload, userId) {
  const existing = await getBarangById(id);
  const base = validateBaseFields(payload);

  const stokBaik = parseNonNegativeInt(payload.stok_baik, 'Jumlah unit Baik');
  const stokCukup = parseNonNegativeInt(payload.stok_cukup, 'Jumlah unit Cukup');
  const stokRusak = parseNonNegativeInt(payload.stok_rusak, 'Jumlah unit Rusak');
  const totalBaru = stokBaik + stokCukup + stokRusak;

  if (totalBaru < existing.stok_dipinjam) {
    throw new AppError(
      `Total stok aset (${totalBaru}) tidak boleh lebih kecil dari jumlah unit yang sedang dipinjam (${existing.stok_dipinjam} ${existing.satuan}).`,
      400
    );
  }

  if (base.kode_barang !== existing.kode_barang) {
    const duplicateKode = await barangModel.findByKode(base.kode_barang);
    if (duplicateKode && duplicateKode.id !== id) {
      throw new AppError(`Kode barang "${base.kode_barang}" sudah dipakai barang lain.`, 409);
    }
  }

  const updated = await barangModel.update(id, {
    ...base,
    stok_baik: stokBaik,
    stok_cukup: stokCukup,
    stok_rusak: stokRusak
  });

  const perubahan = [];
  if (existing.kode_barang !== updated.kode_barang) {
    perubahan.push(`Kode: ${existing.kode_barang} → ${updated.kode_barang}`);
  }
  if (existing.nama_barang !== updated.nama_barang) {
    perubahan.push(`Nama: "${existing.nama_barang}" → "${updated.nama_barang}"`);
  }
  if (existing.kategori !== updated.kategori) {
    perubahan.push(`Kategori: ${existing.kategori} → ${updated.kategori}`);
  }
  if (
    existing.stok_baik !== updated.stok_baik ||
    existing.stok_cukup !== updated.stok_cukup ||
    existing.stok_rusak !== updated.stok_rusak
  ) {
    perubahan.push(
      `Komposisi Kondisi: Baik ${existing.stok_baik}→${updated.stok_baik}, Cukup ${existing.stok_cukup}→${updated.stok_cukup}, Rusak ${existing.stok_rusak}→${updated.stok_rusak}`
    );
  }
  if ((existing.deskripsi || '') !== (updated.deskripsi || '')) {
    perubahan.push('Deskripsi diperbarui');
  }

  const selisihStok = Math.abs(updated.stok_sistem - existing.stok_sistem);
  const catatanAudit =
    perubahan.length > 0
      ? `Edit data barang (${perubahan.join('; ')})`
      : 'Pembaruan data barang tanpa perubahan nilai utama';

  await stokModel.createMovement({
    barang_id: updated.id,
    user_id: userId,
    tipe: 'UPDATE',
    jumlah: selisihStok,
    stok_sebelum: existing.stok_sistem,
    stok_sesudah: updated.stok_sistem,
    keterangan: catatanAudit
  });

  return updated;
}

async function ubahKondisiBatch(id, { dari_kondisi, ke_kondisi, jumlah, keterangan }, userId) {
  const existing = await getBarangById(id);

  const dari = dari_kondisi ? String(dari_kondisi).trim() : '';
  const ke = ke_kondisi ? String(ke_kondisi).trim() : '';

  if (!VALID_KONDISI.includes(dari) || !VALID_KONDISI.includes(ke)) {
    throw new AppError('Pilihan kondisi asal atau tujuan tidak valid (Baik, Cukup, Rusak).', 400);
  }

  if (dari === ke) {
    throw new AppError('Kondisi tujuan harus berbeda dari kondisi asal.', 400);
  }

  const qty = Number(jumlah);
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new AppError('Jumlah unit yang diubah kondisinya harus bilangan bulat minimal 1.', 400);
  }

  const fieldDari = KONDISI_FIELD_MAP[dari];
  const fieldKe = KONDISI_FIELD_MAP[ke];
  const stokAsalTersedia = existing[fieldDari] || 0;

  if (qty > stokAsalTersedia) {
    throw new AppError(
      `Jumlah unit kondisi "${dari}" hanya tersedia ${stokAsalTersedia} ${existing.satuan}.`,
      400
    );
  }

  const cleanKet = keterangan ? String(keterangan).trim() : '';
  if ((ke === 'Cukup' || ke === 'Rusak') && !cleanKet) {
    throw new AppError(
      `Keterangan alasan/kerusakan wajib diisi saat mengubah kondisi unit menjadi "${ke}".`,
      400
    );
  }

  const nextCounts = {
    stok_baik: existing.stok_baik,
    stok_cukup: existing.stok_cukup,
    stok_rusak: existing.stok_rusak
  };
  nextCounts[fieldDari] -= qty;
  nextCounts[fieldKe] += qty;

  const updated = await barangModel.updateKondisiCounts(id, nextCounts);

  const catatanAudit =
    ke === 'Baik'
      ? `Pemulihan kondisi ${qty} ${existing.satuan} (${dari} → Baik)`
      : `Perubahan kondisi ${qty} ${existing.satuan} (${dari} → ${ke}): ${cleanKet}`;

  await stokModel.createMovement({
    barang_id: updated.id,
    user_id: userId,
    tipe: 'STATUS',
    jumlah: qty,
    stok_sebelum: existing.stok_sistem,
    stok_sesudah: updated.stok_sistem,
    keterangan: catatanAudit
  });

  return updated;
}

module.exports = {
  listBarang,
  getBarangById,
  createBarang,
  updateBarang,
  ubahKondisiBatch
};
