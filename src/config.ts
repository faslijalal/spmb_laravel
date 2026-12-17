export const spmbConfig = {
    nama: 'SPMB Online',
    sekolah: process.env.SPMB_SEKOLAH || 'Nama Sekolah',
    tahunAjaran: process.env.SPMB_TAHUN_AJARAN || '2026/2027',
    maxKirimUlang: Number.parseInt(process.env.SPMB_MAX_KIRIM_ULANG || '3', 10) || 3,
    berkas: {
        kk: 'Kartu Keluarga',
        akta: 'Akta Kelahiran',
        ijazah: 'Ijazah / SKL',
        foto: 'Pas Foto 3x4',
    } as Record<string, string>,
};
