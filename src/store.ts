import bcrypt from 'bcryptjs';
import { spmbConfig } from './config.js';

export type UserRole = 'admin' | 'siswa';

export const STATUS = {
    DRAFT: 'draft',
    MENUNGGU: 'menunggu_verifikasi',
    BERMASALAH: 'berkas_bermasalah',
    DITERIMA: 'diterima',
    DITOLAK: 'ditolak',
} as const;

export type PendaftaranStatus = (typeof STATUS)[keyof typeof STATUS];

export const DAFTAR_STATUS: Record<string, string> = {
    [STATUS.DRAFT]: 'Belum Lengkap',
    [STATUS.MENUNGGU]: 'Menunggu Verifikasi',
    [STATUS.BERMASALAH]: 'Berkas Bermasalah',
    [STATUS.DITERIMA]: 'Diterima',
    [STATUS.DITOLAK]: 'Ditolak',
};

export interface UserRecord {
    id: number;
    name: string;
    username: string;
    no_hp: string | null;
    passwordHash: string;
    role: UserRole;
    created_at: Date;
}

export interface PendaftaranRecord {
    id: number;
    user_id: number;
    nomor_pendaftaran: string | null;
    nama_lengkap: string | null;
    nisn: string | null;
    tempat_lahir: string | null;
    tanggal_lahir: string | null;
    jenis_kelamin: 'L' | 'P' | null;
    asal_sekolah: string | null;
    alamat: string | null;
    nama_wali: string | null;
    no_hp_wali: string | null;
    form_lengkap: boolean;
    status: PendaftaranStatus;
    jumlah_kirim_ulang: number;
    catatan_admin: string | null;
    created_at: Date;
    updated_at: Date;
}

export interface BerkasRecord {
    id: number;
    pendaftaran_id: number;
    jenis: string;
    nama_asli: string;
    mime_type: string;
    buffer: Buffer;
    created_at: Date;
    updated_at: Date;
}

export type PengumumanKategori = 'info' | 'penting' | 'jadwal';
export type PengumumanTarget = 'semua' | 'diterima' | 'menunggu' | 'bermasalah';

export const PENGUMUMAN_KATEGORI: Record<PengumumanKategori, string> = {
    info: 'Info Umum',
    penting: 'Penting',
    jadwal: 'Jadwal',
};

export const PENGUMUMAN_TARGET: Record<PengumumanTarget, string> = {
    semua: 'Semua Calon Siswa',
    diterima: 'Siswa Diterima',
    menunggu: 'Menunggu Verifikasi',
    bermasalah: 'Berkas Bermasalah',
};

export interface PengumumanRecord {
    id: number;
    judul: string;
    isi: string;
    kategori: PengumumanKategori;
    target: PengumumanTarget;
    aktif: boolean;
    dibuat_oleh: string;
    created_at: Date;
    updated_at: Date;
}

const users: UserRecord[] = [];
const pendaftarans: PendaftaranRecord[] = [];
const berkasList: BerkasRecord[] = [];
const pengumumanList: PengumumanRecord[] = [];
const pengaturans = new Map<string, string>();

let nextUserId = 1;
let nextPendaftaranId = 1;
let nextBerkasId = 1;
let nextPengumumanId = 1;

function makeSampleSvg(title: string, subtitle: string, bg: string, fg: string): Buffer {
    const safeTitle = title.replace(/[<>&"]/g, '');
    const safeSub = subtitle.replace(/[<>&"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220">
  <rect width="320" height="220" rx="16" fill="${bg}"/>
  <rect x="16" y="16" width="288" height="188" rx="12" fill="#ffffff" stroke="${fg}" stroke-width="2" stroke-opacity="0.25"/>
  <circle cx="160" cy="82" r="28" fill="${fg}" fill-opacity="0.14"/>
  <circle cx="160" cy="76" r="11" fill="${fg}"/>
  <path d="M138 104c4-10 40-10 44 0" fill="${fg}"/>
  <text x="160" y="142" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0f172a">${safeTitle}</text>
  <text x="160" y="166" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="600" fill="${fg}">${safeSub}</text>
</svg>`;
    return Buffer.from(svg, 'utf8');
}

// Seed initial admin account, default settings, and 10 sample calon siswa
function seedInitialData(): void {
    if (users.length === 0) {
        users.push({
            id: nextUserId++,
            name: 'Administrator',
            username: 'admin',
            no_hp: null,
            passwordHash: bcrypt.hashSync('admin123', 10),
            role: 'admin',
            created_at: new Date(),
        });

        const studentHash = bcrypt.hashSync('siswa123', 10);
        const year = new Date().getFullYear();

        const sampleStudents: Array<{
            name: string;
            nik: string;
            no_hp: string;
            nisn: string;
            tempat_lahir: string;
            tanggal_lahir: string;
            jenis_kelamin: 'L' | 'P';
            asal_sekolah: string;
            alamat: string;
            nama_wali: string;
            no_hp_wali: string;
            status: PendaftaranStatus;
            jumlah_kirim_ulang: number;
            catatan_admin: string | null;
            partialBerkas?: boolean;
        }> = [
            {
                name: 'Ahmad Fauzan Pratama',
                nik: '3201010101010001',
                no_hp: '081234560001',
                nisn: '0091234501',
                tempat_lahir: 'Bandung',
                tanggal_lahir: '2010-03-14',
                jenis_kelamin: 'L',
                asal_sekolah: 'SMPN 1 Bandung',
                alamat: 'Jl. Merdeka No. 12, Bandung',
                nama_wali: 'Budi Pratama',
                no_hp_wali: '081234561001',
                status: STATUS.DITERIMA,
                jumlah_kirim_ulang: 0,
                catatan_admin: null,
            },
            {
                name: 'Siti Nurhaliza Putri',
                nik: '3201010101010002',
                no_hp: '081234560002',
                nisn: '0091234502',
                tempat_lahir: 'Surabaya',
                tanggal_lahir: '2010-07-22',
                jenis_kelamin: 'P',
                asal_sekolah: 'SMPN 5 Surabaya',
                alamat: 'Jl. Pemuda No. 45, Surabaya',
                nama_wali: 'Hendra Wijaya',
                no_hp_wali: '081234561002',
                status: STATUS.DITERIMA,
                jumlah_kirim_ulang: 0,
                catatan_admin: null,
            },
            {
                name: 'Muhammad Rizky Ramadhan',
                nik: '3201010101010003',
                no_hp: '081234560003',
                nisn: '0091234503',
                tempat_lahir: 'Jakarta',
                tanggal_lahir: '2010-09-05',
                jenis_kelamin: 'L',
                asal_sekolah: 'SMPN 1 Bandung',
                alamat: 'Jl. Asia Afrika No. 88, Bandung',
                nama_wali: 'Dedi Setiawan',
                no_hp_wali: '081234561003',
                status: STATUS.DITERIMA,
                jumlah_kirim_ulang: 1,
                catatan_admin: null,
            },
            {
                name: 'Nadia Kusuma Wardani',
                nik: '3201010101010004',
                no_hp: '081234560004',
                nisn: '0091234504',
                tempat_lahir: 'Yogyakarta',
                tanggal_lahir: '2010-01-19',
                jenis_kelamin: 'P',
                asal_sekolah: 'SMPN 2 Yogyakarta',
                alamat: 'Jl. Malioboro No. 21, Yogyakarta',
                nama_wali: 'Slamet Wardani',
                no_hp_wali: '081234561004',
                status: STATUS.MENUNGGU,
                jumlah_kirim_ulang: 0,
                catatan_admin: null,
            },
            {
                name: 'Bagus Saputra Hidayat',
                nik: '3201010101010005',
                no_hp: '081234560005',
                nisn: '0091234505',
                tempat_lahir: 'Semarang',
                tanggal_lahir: '2010-11-08',
                jenis_kelamin: 'L',
                asal_sekolah: 'SMPN 3 Semarang',
                alamat: 'Jl. Pandanaran No. 34, Semarang',
                nama_wali: 'Taufik Hidayat',
                no_hp_wali: '081234561005',
                status: STATUS.MENUNGGU,
                jumlah_kirim_ulang: 0,
                catatan_admin: null,
            },
            {
                name: 'Aulia Rahmawati',
                nik: '3201010101010006',
                no_hp: '081234560006',
                nisn: '0091234506',
                tempat_lahir: 'Malang',
                tanggal_lahir: '2010-04-30',
                jenis_kelamin: 'P',
                asal_sekolah: 'SMPN 5 Surabaya',
                alamat: 'Jl. Ijen No. 17, Malang',
                nama_wali: 'Rahmat Santoso',
                no_hp_wali: '081234561006',
                status: STATUS.MENUNGGU,
                jumlah_kirim_ulang: 1,
                catatan_admin: null,
            },
            {
                name: 'Dimas Aditya Nugroho',
                nik: '3201010101010007',
                no_hp: '081234560007',
                nisn: '0091234507',
                tempat_lahir: 'Solo',
                tanggal_lahir: '2010-06-11',
                jenis_kelamin: 'L',
                asal_sekolah: 'SMPN 2 Yogyakarta',
                alamat: 'Jl. Slamet Riyadi No. 70, Surakarta',
                nama_wali: 'Eko Nugroho',
                no_hp_wali: '081234561007',
                status: STATUS.BERMASALAH,
                jumlah_kirim_ulang: 1,
                catatan_admin: 'Scan Kartu Keluarga terlihat buram pada bagian NIK. Mohon unggah ulang dengan resolusi yang lebih jelas.',
            },
            {
                name: 'Citra Dewi Lestari',
                nik: '3201010101010008',
                no_hp: '081234560008',
                nisn: '0091234508',
                tempat_lahir: 'Bogor',
                tanggal_lahir: '2010-08-27',
                jenis_kelamin: 'P',
                asal_sekolah: 'SMPN 1 Bandung',
                alamat: 'Jl. Pajajaran No. 52, Bogor',
                nama_wali: 'Agus Lestari',
                no_hp_wali: '081234561008',
                status: STATUS.BERMASALAH,
                jumlah_kirim_ulang: 1,
                catatan_admin: 'Pas foto tidak sesuai ketentuan latar belakang. Harap unggah pas foto 3x4 terbaru.',
            },
            {
                name: 'Fajar Maulana Akbar',
                nik: '3201010101010009',
                no_hp: '081234560009',
                nisn: '0091234509',
                tempat_lahir: 'Bekasi',
                tanggal_lahir: '2010-02-15',
                jenis_kelamin: 'L',
                asal_sekolah: 'MTsN 1 Bekasi',
                alamat: 'Jl. Ahmad Yani No. 9, Bekasi',
                nama_wali: 'Hasan Akbar',
                no_hp_wali: '081234561009',
                status: STATUS.DITOLAK,
                jumlah_kirim_ulang: 3,
                catatan_admin: 'Ijazah / SKL tidak valid hingga batas akhir pengiriman ulang.',
            },
            {
                name: 'Zahra Khairunnisa',
                nik: '3201010101010010',
                no_hp: '081234560010',
                nisn: '0091234510',
                tempat_lahir: 'Depok',
                tanggal_lahir: '2010-12-03',
                jenis_kelamin: 'P',
                asal_sekolah: 'SMPN 3 Semarang',
                alamat: 'Jl. Margonda Raya No. 101, Depok',
                nama_wali: 'Irfan Hakim',
                no_hp_wali: '081234561010',
                status: STATUS.DRAFT,
                jumlah_kirim_ulang: 0,
                catatan_admin: null,
                partialBerkas: true,
            },
        ];

        sampleStudents.forEach((s, idx) => {
            const createdAt = new Date(Date.now() - (10 - idx) * 3600 * 1000);
            const userId = nextUserId++;
            users.push({
                id: userId,
                name: s.name,
                username: s.nik,
                no_hp: s.no_hp,
                passwordHash: studentHash,
                role: 'siswa',
                created_at: createdAt,
            });

            const pendaftaranId = nextPendaftaranId++;
            const nomor = `SPMB-${year}-${String(pendaftaranId).padStart(4, '0')}`;
            pendaftarans.push({
                id: pendaftaranId,
                user_id: userId,
                nomor_pendaftaran: nomor,
                nama_lengkap: s.name,
                nisn: s.nisn,
                tempat_lahir: s.tempat_lahir,
                tanggal_lahir: s.tanggal_lahir,
                jenis_kelamin: s.jenis_kelamin,
                asal_sekolah: s.asal_sekolah,
                alamat: s.alamat,
                nama_wali: s.nama_wali,
                no_hp_wali: s.no_hp_wali,
                form_lengkap: true,
                status: s.status,
                jumlah_kirim_ulang: s.jumlah_kirim_ulang,
                catatan_admin: s.catatan_admin,
                created_at: createdAt,
                updated_at: createdAt,
            });

            const jenisKeys = s.partialBerkas
                ? ['kk', 'foto']
                : Object.keys(spmbConfig.berkas);

            for (const jenis of jenisKeys) {
                const label = spmbConfig.berkas[jenis] ?? jenis;
                const isFoto = jenis === 'foto';
                berkasList.push({
                    id: nextBerkasId++,
                    pendaftaran_id: pendaftaranId,
                    jenis,
                    nama_asli: `${jenis}-${nomor}.svg`,
                    mime_type: 'image/svg+xml',
                    buffer: makeSampleSvg(
                        isFoto ? s.name : label,
                        isFoto ? nomor : `${s.name} (${nomor})`,
                        isFoto ? '#def3fa' : '#eef6fc',
                        isFoto ? '#1e9ccf' : '#0b5a9c'
                    ),
                    created_at: createdAt,
                    updated_at: createdAt,
                });
            }
        });
    }
    if (!pengaturans.has('pengumuman_dibuka')) {
        pengaturans.set('pengumuman_dibuka', '0');
    }
}

seedInitialData();

export const store = {
    // Users
    findUserById(id: number): UserRecord | undefined {
        return users.find((u) => u.id === id);
    },
    findUserByUsername(username: string): UserRecord | undefined {
        return users.find((u) => u.username === username);
    },
    createUser(data: { name: string; username: string; no_hp: string; password: string; role?: UserRole }): UserRecord {
        const user: UserRecord = {
            id: nextUserId++,
            name: data.name,
            username: data.username,
            no_hp: data.no_hp,
            passwordHash: bcrypt.hashSync(data.password, 10),
            role: data.role ?? 'siswa',
            created_at: new Date(),
        };
        users.push(user);
        return user;
    },

    // Pendaftaran
    findPendaftaranById(id: number): PendaftaranRecord | undefined {
        return pendaftarans.find((p) => p.id === id);
    },
    findPendaftaranByUserId(userId: number): PendaftaranRecord | undefined {
        return pendaftarans.find((p) => p.user_id === userId);
    },
    allPendaftarans(): PendaftaranRecord[] {
        return [...pendaftarans];
    },
    createPendaftaran(data: { user_id: number; nama_lengkap: string }): PendaftaranRecord {
        const now = new Date();
        const id = nextPendaftaranId++;
        const year = now.getFullYear();
        const nomor = `SPMB-${year}-${String(id).padStart(4, '0')}`;
        const record: PendaftaranRecord = {
            id,
            user_id: data.user_id,
            nomor_pendaftaran: nomor,
            nama_lengkap: data.nama_lengkap,
            nisn: null,
            tempat_lahir: null,
            tanggal_lahir: null,
            jenis_kelamin: null,
            asal_sekolah: null,
            alamat: null,
            nama_wali: null,
            no_hp_wali: null,
            form_lengkap: false,
            status: STATUS.DRAFT,
            jumlah_kirim_ulang: 0,
            catatan_admin: null,
            created_at: now,
            updated_at: now,
        };
        pendaftarans.push(record);
        return record;
    },
    updatePendaftaran(p: PendaftaranRecord, patch: Partial<PendaftaranRecord>): PendaftaranRecord {
        Object.assign(p, patch, { updated_at: new Date() });
        return p;
    },

    // Berkas
    findBerkasById(id: number): BerkasRecord | undefined {
        return berkasList.find((b) => b.id === id);
    },
    getBerkasByPendaftaran(pendaftaranId: number): BerkasRecord[] {
        return berkasList.filter((b) => b.pendaftaran_id === pendaftaranId);
    },
    getBerkasMapByPendaftaran(pendaftaranId: number): Record<string, BerkasRecord> {
        const map: Record<string, BerkasRecord> = {};
        for (const b of berkasList) {
            if (b.pendaftaran_id === pendaftaranId) {
                map[b.jenis] = b;
            }
        }
        return map;
    },
    upsertBerkas(data: {
        pendaftaran_id: number;
        jenis: string;
        nama_asli: string;
        mime_type: string;
        buffer: Buffer;
    }): BerkasRecord {
        const now = new Date();
        const existing = berkasList.find(
            (b) => b.pendaftaran_id === data.pendaftaran_id && b.jenis === data.jenis
        );
        if (existing) {
            existing.nama_asli = data.nama_asli;
            existing.mime_type = data.mime_type;
            existing.buffer = data.buffer;
            existing.updated_at = now;
            return existing;
        }
        const record: BerkasRecord = {
            id: nextBerkasId++,
            pendaftaran_id: data.pendaftaran_id,
            jenis: data.jenis,
            nama_asli: data.nama_asli,
            mime_type: data.mime_type,
            buffer: data.buffer,
            created_at: now,
            updated_at: now,
        };
        berkasList.push(record);
        return record;
    },

    // Pengaturan
    getPengaturan(kunci: string, defaultValue: string | null = null): string | null {
        return pengaturans.get(kunci) ?? defaultValue;
    },
    setPengaturan(kunci: string, nilai: string): void {
        pengaturans.set(kunci, nilai);
    },
    pengumumanDibuka(): boolean {
        return (pengaturans.get('pengumuman_dibuka') ?? '0') === '1';
    },

    // Pengumuman Admin -> Siswa
    allPengumuman(): PengumumanRecord[] {
        return [...pengumumanList].sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
    },
    findPengumumanById(id: number): PengumumanRecord | undefined {
        return pengumumanList.find((item) => item.id === id);
    },
    createPengumuman(data: {
        judul: string;
        isi: string;
        kategori: PengumumanKategori;
        target: PengumumanTarget;
        aktif: boolean;
        dibuat_oleh: string;
    }): PengumumanRecord {
        const now = new Date();
        const record: PengumumanRecord = {
            id: nextPengumumanId++,
            judul: data.judul,
            isi: data.isi,
            kategori: data.kategori,
            target: data.target,
            aktif: data.aktif,
            dibuat_oleh: data.dibuat_oleh,
            created_at: now,
            updated_at: now,
        };
        pengumumanList.push(record);
        return record;
    },
    togglePengumumanItem(item: PengumumanRecord): PengumumanRecord {
        item.aktif = !item.aktif;
        item.updated_at = new Date();
        return item;
    },
    deletePengumumanItem(id: number): boolean {
        const idx = pengumumanList.findIndex((item) => item.id === id);
        if (idx === -1) return false;
        pengumumanList.splice(idx, 1);
        return true;
    },
    getPengumumanForSiswa(pendaftaran: PendaftaranRecord | null | undefined): PengumumanRecord[] {
        return pengumumanList
            .filter((item) => {
                if (!item.aktif) return false;
                if (item.target === 'semua') return true;
                if (!pendaftaran) return false;
                if (item.target === 'diterima') return pendaftaran.status === STATUS.DITERIMA;
                if (item.target === 'menunggu') return pendaftaran.status === STATUS.MENUNGGU;
                if (item.target === 'bermasalah') return pendaftaran.status === STATUS.BERMASALAH;
                return false;
            })
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
    },
    getPengumumanPublik(): PengumumanRecord[] {
        return pengumumanList
            .filter((item) => item.aktif && item.target === 'semua')
            .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
    },
};

// Domain helper methods mirroring Pendaftaran.php
export function bolehDiubah(p: PendaftaranRecord): boolean {
    return p.status === STATUS.DRAFT || p.status === STATUS.BERMASALAH;
}

export function berkasLengkap(p: PendaftaranRecord): boolean {
    const uploaded = new Set(store.getBerkasByPendaftaran(p.id).map((b) => b.jenis));
    return Object.keys(spmbConfig.berkas).every((jenis) => uploaded.has(jenis));
}

export function sisaKirimUlang(p: PendaftaranRecord): number {
    return Math.max(0, spmbConfig.maxKirimUlang - p.jumlah_kirim_ulang);
}

export function kirimUlangHabis(p: PendaftaranRecord): boolean {
    return p.jumlah_kirim_ulang >= spmbConfig.maxKirimUlang;
}

export function getTahap(p: PendaftaranRecord | null | undefined): number {
    if (!p) return 1;
    if (!p.form_lengkap) return 2;
    if (p.status === STATUS.DRAFT) return 3;
    if (p.status === STATUS.MENUNGGU || p.status === STATUS.BERMASALAH) return 4;
    return 5;
}

export function getStatusLabel(status: string): string {
    return DAFTAR_STATUS[status] ?? status;
}
