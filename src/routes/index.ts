import path from 'node:path';
import bcrypt from 'bcryptjs';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { spmbConfig } from '../config.js';
import { redirectWithSession, requireAuth, requireGuest, requireRole } from '../middleware/auth.js';
import {
    berkasLengkap,
    bolehDiubah,
    getStatusLabel,
    getTahap,
    kirimUlangHabis,
    sisaKirimUlang,
    STATUS,
    store,
    type PengumumanKategori,
    type PengumumanTarget,
} from '../store.js';

const router = express.Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 },
});

function paginate<T>(items: T[], rawPage: unknown, perPage: number, baseUrl: string, extraQuery: Record<string, string> = {}) {
    const total = items.length;
    const lastPage = Math.max(1, Math.ceil(total / perPage));
    const parsed = Number.parseInt(String(rawPage ?? '1'), 10);
    const currentPage = Number.isNaN(parsed) ? 1 : Math.min(Math.max(1, parsed), lastPage);
    const start = (currentPage - 1) * perPage;
    const data = items.slice(start, start + perPage);

    const buildUrl = (page: number): string => {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(extraQuery)) {
            if (v !== '') params.set(k, v);
        }
        params.set('page', String(page));
        const qs = params.toString();
        return qs ? `${baseUrl}?${qs}` : baseUrl;
    };

    return {
        data,
        total,
        perPage,
        currentPage,
        lastPage,
        firstItem: total === 0 ? 0 : start + 1,
        hasPages: lastPage > 1,
        prevUrl: currentPage > 1 ? buildUrl(currentPage - 1) : null,
        nextUrl: currentPage < lastPage ? buildUrl(currentPage + 1) : null,
        pages: Array.from({ length: lastPage }, (_, i) => ({
            number: i + 1,
            url: buildUrl(i + 1),
            active: i + 1 === currentPage,
        })),
    };
}

// =======================
// Halaman Utama & Publik
// =======================
router.get('/', (_req: Request, res: Response) => {
    res.render('beranda', { title: 'Beranda' });
});

router.get('/pengumuman', (req: Request, res: Response) => {
    const dibuka = store.pengumumanDibuka();
    let diterima = null;

    if (dibuka) {
        const accepted = store
            .allPendaftarans()
            .filter((p) => p.status === STATUS.DITERIMA)
            .sort((a, b) => (a.nama_lengkap ?? '').localeCompare(b.nama_lengkap ?? '', 'id'));

        diterima = paginate(accepted, req.query.page, 20, '/pengumuman');
    }

    res.render('pengumuman', {
        title: 'Pengumuman',
        dibuka,
        diterima,
        pengumumanPublik: store.getPengumumanPublik(),
    });
});

// =======================
// Autentikasi
// =======================
router.get('/masuk', requireGuest, (_req: Request, res: Response) => {
    res.render('auth/login', { title: 'Masuk' });
});

router.post('/masuk', requireGuest, (req: Request, res: Response) => {
    const username = String(req.body.username ?? '').trim();
    const password = String(req.body.password ?? '');
    const ingat = req.body.ingat === '1' || req.body.ingat === 'on';

    const errors: Record<string, string> = {};
    if (!username) errors.username = 'NIK / Username wajib diisi.';
    if (!password) errors.password = 'Password wajib diisi.';

    if (Object.keys(errors).length > 0) {
        redirectWithSession(req, res, '/masuk', { errors, old: { username } });
        return;
    }

    const user = store.findUserByUsername(username);
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
        redirectWithSession(req, res, '/masuk', {
            errors: { username: 'NIK / Username atau password salah.' },
            old: { username },
        });
        return;
    }

    if (req.session) {
        req.session.regenerate((err) => {
            if (err) {
                res.status(500).send('Gagal membuat sesi login.');
                return;
            }
            const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
            req.session.cookie.secure = isHttps;
            req.session.cookie.sameSite = isHttps ? 'none' : 'lax';
            if (ingat) {
                req.session.cookie.maxAge = 30 * 24 * 60 * 60 * 1000;
            }
            req.session.userId = user.id;
            req.session.save(() => {
                res.redirect('/dashboard');
            });
        });
        return;
    }

    res.redirect('/dashboard');
});

router.get('/daftar', requireGuest, (_req: Request, res: Response) => {
    res.render('auth/register', { title: 'Daftar Akun' });
});

router.post('/daftar', requireGuest, (req: Request, res: Response) => {
    const name = String(req.body.name ?? '').trim();
    const username = String(req.body.username ?? '').trim();
    const no_hp = String(req.body.no_hp ?? '').trim();
    const password = String(req.body.password ?? '');
    const password_confirmation = String(req.body.password_confirmation ?? '');

    const errors: Record<string, string> = {};
    if (!name) {
        errors.name = 'Nama lengkap wajib diisi.';
    } else if (name.length > 100) {
        errors.name = 'Nama lengkap maksimal 100 karakter.';
    }

    if (!username) {
        errors.username = 'NIK wajib diisi.';
    } else if (!/^\d{16}$/.test(username)) {
        errors.username = 'NIK harus 16 digit angka.';
    } else if (store.findUserByUsername(username)) {
        errors.username = 'NIK ini sudah terdaftar. Silakan masuk.';
    }

    if (!no_hp) {
        errors.no_hp = 'Nomor HP wajib diisi.';
    } else if (!/^[0-9+]{9,15}$/.test(no_hp)) {
        errors.no_hp = 'Format nomor HP tidak valid.';
    }

    if (password.length < 6) {
        errors.password = 'Password minimal 6 karakter.';
    } else if (password !== password_confirmation) {
        errors.password = 'Konfirmasi password tidak sama.';
    }

    if (Object.keys(errors).length > 0) {
        redirectWithSession(req, res, '/daftar', {
            errors,
            old: { name, username, no_hp },
        });
        return;
    }

    const user = store.createUser({
        name,
        username,
        no_hp,
        password,
        role: 'siswa',
    });

    if (req.session) {
        req.session.regenerate((err) => {
            if (err) {
                res.status(500).send('Gagal membuat sesi.');
                return;
            }
            const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
            req.session.cookie.secure = isHttps;
            req.session.cookie.sameSite = isHttps ? 'none' : 'lax';
            req.session.userId = user.id;
            req.session.flash = { sukses: 'Akun berhasil dibuat. Silakan mulai pendaftaran.' };
            req.session.save(() => {
                res.redirect('/siswa');
            });
        });
        return;
    }

    res.redirect('/siswa');
});

router.post('/keluar', requireAuth, (req: Request, res: Response) => {
    if (req.session) {
        req.session.destroy(() => {
            res.redirect('/');
        });
        return;
    }
    res.redirect('/');
});

router.get('/dashboard', requireAuth, (req: Request, res: Response) => {
    res.redirect(req.currentUser!.role === 'admin' ? '/admin' : '/siswa');
});

// =======================
// Akses Berkas Privat
// =======================
router.get('/berkas/:id', requireAuth, (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const berkas = Number.isNaN(id) ? undefined : store.findBerkasById(id);
    if (!berkas) {
        res.status(404).render('error', {
            title: 'Berkas Tidak Ditemukan',
            code: 404,
            message: 'Berkas yang diminta tidak ditemukan.',
        });
        return;
    }

    const pendaftaran = store.findPendaftaranById(berkas.pendaftaran_id);
    const user = req.currentUser!;
    if (!pendaftaran || (user.role !== 'admin' && pendaftaran.user_id !== user.id)) {
        res.status(403).render('error', {
            title: 'Akses Ditolak',
            code: 403,
            message: 'Anda tidak berhak mengakses berkas ini.',
        });
        return;
    }

    res.setHeader('Content-Type', berkas.mime_type || 'application/octet-stream');
    res.setHeader(
        'Content-Disposition',
        `inline; filename="${berkas.nama_asli.replace(/"/g, '')}"`
    );
    res.send(berkas.buffer);
});

// =======================
// Calon Siswa / Orang Tua
// =======================
router.get('/siswa', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const pendaftaran = store.findPendaftaranByUserId(req.currentUser!.id) ?? null;
    const berkasCount = pendaftaran ? store.getBerkasByPendaftaran(pendaftaran.id).length : 0;

    res.render('siswa/dashboard', {
        title: 'Dashboard Calon Siswa',
        pendaftaran,
        tahap: getTahap(pendaftaran),
        berkasCount,
        sisaKirimUlang: pendaftaran ? sisaKirimUlang(pendaftaran) : spmbConfig.maxKirimUlang,
        pengumumanDibuka: store.pengumumanDibuka(),
        pengumumanSiswa: store.getPengumumanForSiswa(pendaftaran),
    });
});

router.get('/siswa/pengumuman', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const pendaftaran = store.findPendaftaranByUserId(req.currentUser!.id) ?? null;

    res.render('siswa/pengumuman', {
        title: 'Pengumuman',
        pendaftaran,
        pengumumanDibuka: store.pengumumanDibuka(),
        pengumumanSiswa: store.getPengumumanForSiswa(pendaftaran),
    });
});

router.post('/siswa/daftar', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const user = req.currentUser!;
    const existing = store.findPendaftaranByUserId(user.id);
    if (!existing) {
        store.createPendaftaran({
            user_id: user.id,
            nama_lengkap: user.name,
        });
    }
    res.redirect('/siswa/formulir');
});

router.get('/siswa/formulir', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const pendaftaran = store.findPendaftaranByUserId(req.currentUser!.id);
    if (!pendaftaran) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Mulai pendaftaran terlebih dahulu.' },
        });
        return;
    }

    res.render('siswa/formulir', {
        title: 'Formulir Pendaftaran',
        pendaftaran,
        tahap: getTahap(pendaftaran),
        kunci: !bolehDiubah(pendaftaran),
    });
});

router.post('/siswa/formulir', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const p = store.findPendaftaranByUserId(req.currentUser!.id);
    if (!p) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Mulai pendaftaran terlebih dahulu.' },
        });
        return;
    }
    if (!bolehDiubah(p)) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Formulir tidak dapat diubah saat berkas sedang diverifikasi.' },
        });
        return;
    }

    const body = {
        nama_lengkap: String(req.body.nama_lengkap ?? '').trim(),
        nisn: String(req.body.nisn ?? '').trim(),
        tempat_lahir: String(req.body.tempat_lahir ?? '').trim(),
        tanggal_lahir: String(req.body.tanggal_lahir ?? '').trim(),
        jenis_kelamin: String(req.body.jenis_kelamin ?? '').trim(),
        asal_sekolah: String(req.body.asal_sekolah ?? '').trim(),
        alamat: String(req.body.alamat ?? '').trim(),
        nama_wali: String(req.body.nama_wali ?? '').trim(),
        no_hp_wali: String(req.body.no_hp_wali ?? '').trim(),
    };

    const errors: Record<string, string> = {};
    if (!body.nama_lengkap) errors.nama_lengkap = 'Nama lengkap wajib diisi.';
    else if (body.nama_lengkap.length > 100) errors.nama_lengkap = 'Nama lengkap maksimal 100 karakter.';

    if (!body.nisn) errors.nisn = 'NISN wajib diisi.';
    else if (!/^\d{10}$/.test(body.nisn)) errors.nisn = 'NISN harus 10 digit angka.';

    if (!body.tempat_lahir) errors.tempat_lahir = 'Tempat lahir wajib diisi.';
    else if (body.tempat_lahir.length > 80) errors.tempat_lahir = 'Tempat lahir maksimal 80 karakter.';

    if (!body.tanggal_lahir) {
        errors.tanggal_lahir = 'Tanggal lahir wajib diisi.';
    } else {
        const parsed = new Date(`${body.tanggal_lahir}T00:00:00Z`);
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        if (Number.isNaN(parsed.getTime()) || parsed >= today) {
            errors.tanggal_lahir = 'Tanggal lahir tidak valid.';
        }
    }

    if (!body.jenis_kelamin || !['L', 'P'].includes(body.jenis_kelamin)) {
        errors.jenis_kelamin = 'Jenis kelamin wajib diisi.';
    }

    if (!body.asal_sekolah) errors.asal_sekolah = 'Asal sekolah wajib diisi.';
    else if (body.asal_sekolah.length > 120) errors.asal_sekolah = 'Asal sekolah maksimal 120 karakter.';

    if (!body.alamat) errors.alamat = 'Alamat wajib diisi.';
    else if (body.alamat.length > 500) errors.alamat = 'Alamat maksimal 500 karakter.';

    if (!body.nama_wali) errors.nama_wali = 'Nama orang tua / wali wajib diisi.';
    else if (body.nama_wali.length > 100) errors.nama_wali = 'Nama orang tua / wali maksimal 100 karakter.';

    if (!body.no_hp_wali) errors.no_hp_wali = 'No. HP orang tua / wali wajib diisi.';
    else if (!/^[0-9+]{9,15}$/.test(body.no_hp_wali)) errors.no_hp_wali = 'Format nomor HP tidak valid.';

    if (Object.keys(errors).length > 0) {
        redirectWithSession(req, res, '/siswa/formulir', { errors, old: body });
        return;
    }

    store.updatePendaftaran(p, {
        nama_lengkap: body.nama_lengkap,
        nisn: body.nisn,
        tempat_lahir: body.tempat_lahir,
        tanggal_lahir: body.tanggal_lahir,
        jenis_kelamin: body.jenis_kelamin as 'L' | 'P',
        asal_sekolah: body.asal_sekolah,
        alamat: body.alamat,
        nama_wali: body.nama_wali,
        no_hp_wali: body.no_hp_wali,
        form_lengkap: true,
    });

    redirectWithSession(req, res, '/siswa/berkas', {
        flash: { sukses: 'Formulir tersimpan. Lanjutkan dengan mengunggah berkas.' },
    });
});

router.get('/siswa/berkas', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const p = store.findPendaftaranByUserId(req.currentUser!.id);
    if (!p) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Mulai pendaftaran terlebih dahulu.' },
        });
        return;
    }
    if (!p.form_lengkap) {
        redirectWithSession(req, res, '/siswa/formulir', {
            flash: { error: 'Lengkapi formulir terlebih dahulu.' },
        });
        return;
    }

    res.render('siswa/berkas', {
        title: 'Upload Berkas',
        pendaftaran: p,
        tahap: getTahap(p),
        berkas: store.getBerkasMapByPendaftaran(p.id),
        kunci: !bolehDiubah(p),
        lengkap: berkasLengkap(p),
        sisaKirimUlang: sisaKirimUlang(p),
    });
});

const uploadBerkasMiddleware = upload.fields(
    Object.keys(spmbConfig.berkas).map((name) => ({ name, maxCount: 1 }))
);

router.post('/siswa/berkas', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const p = store.findPendaftaranByUserId(req.currentUser!.id);
    if (!p || !p.form_lengkap || !bolehDiubah(p)) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Berkas tidak dapat diubah saat ini.' },
        });
        return;
    }

    uploadBerkasMiddleware(req, res, (err: unknown) => {
        if (err) {
            const message =
                err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
                    ? 'Ukuran berkas maksimal 2 MB.'
                    : 'Berkas gagal diunggah. Coba lagi.';
            redirectWithSession(req, res, '/siswa/berkas', {
                flash: { error: message },
            });
            return;
        }

        const files = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
        const errors: Record<string, string> = {};
        const validFiles: Array<{ jenis: string; file: Express.Multer.File }> = [];

        for (const [jenis, label] of Object.entries(spmbConfig.berkas)) {
            const arr = files[jenis];
            if (!arr || arr.length === 0) continue;

            const file = arr[0];
            const ext = path.extname(file.originalname).toLowerCase();
            const allowedExts = jenis === 'foto' ? ['.jpg', '.jpeg', '.png'] : ['.jpg', '.jpeg', '.png', '.pdf'];
            const allowedMimes =
                jenis === 'foto'
                    ? ['image/jpeg', 'image/png']
                    : ['image/jpeg', 'image/png', 'application/pdf'];

            if (!allowedExts.includes(ext) && !allowedMimes.includes(file.mimetype)) {
                errors[jenis] = `${label} harus berformat JPG, PNG, atau PDF (foto: JPG/PNG).`;
            } else {
                validFiles.push({ jenis, file });
            }
        }

        if (Object.keys(errors).length > 0) {
            redirectWithSession(req, res, '/siswa/berkas', { errors });
            return;
        }

        for (const { jenis, file } of validFiles) {
            store.upsertBerkas({
                pendaftaran_id: p.id,
                jenis,
                nama_asli: file.originalname,
                mime_type: file.mimetype,
                buffer: file.buffer,
            });
        }

        const count = validFiles.length;
        redirectWithSession(req, res, '/siswa/berkas', {
            flash: {
                sukses: count > 0 ? `${count} berkas berhasil disimpan.` : 'Tidak ada berkas baru yang dipilih.',
            },
        });
    });
});

router.post('/siswa/berkas/kirim', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const p = store.findPendaftaranByUserId(req.currentUser!.id);
    if (!p || !p.form_lengkap || !bolehDiubah(p)) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Berkas tidak dapat dikirim saat ini.' },
        });
        return;
    }
    if (!berkasLengkap(p)) {
        redirectWithSession(req, res, '/siswa/berkas', {
            flash: { error: 'Lengkapi semua berkas wajib sebelum mengirim.' },
        });
        return;
    }

    const kirimUlang = p.status === STATUS.BERMASALAH;
    store.updatePendaftaran(p, {
        status: STATUS.MENUNGGU,
        jumlah_kirim_ulang: p.jumlah_kirim_ulang + (kirimUlang ? 1 : 0),
    });

    redirectWithSession(req, res, '/siswa', {
        flash: { sukses: 'Berkas terkirim. Mohon tunggu proses verifikasi dan pengumuman.' },
    });
});

router.get('/siswa/hasil', requireAuth, requireRole('siswa'), (req: Request, res: Response) => {
    const p = store.findPendaftaranByUserId(req.currentUser!.id);
    if (!p) {
        redirectWithSession(req, res, '/siswa', {
            flash: { error: 'Mulai pendaftaran terlebih dahulu.' },
        });
        return;
    }

    res.render('siswa/hasil', {
        title: 'Hasil Pendaftaran',
        pendaftaran: p,
        statusLabelText: getStatusLabel(p.status),
        pengumumanDibuka: store.pengumumanDibuka(),
    });
});

// =======================
// Admin
// =======================
router.get('/admin', requireAuth, requireRole('admin'), (_req: Request, res: Response) => {
    const all = store.allPendaftarans();
    const hitung: Record<string, number> = {};
    for (const p of all) {
        hitung[p.status] = (hitung[p.status] ?? 0) + 1;
    }

    const antrian = all
        .filter((p) => p.status === STATUS.MENUNGGU)
        .sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime())
        .slice(0, 6);

    res.render('admin/dashboard', {
        title: 'Dashboard Admin',
        hitung,
        total: all.length,
        antrian,
        pengumumanDibuka: store.pengumumanDibuka(),
    });
});

router.get('/admin/pendaftar', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    let list = store.allPendaftarans();

    if (status && Object.prototype.hasOwnProperty.call(store, 'allPendaftarans')) {
        if (['draft', 'menunggu_verifikasi', 'berkas_bermasalah', 'diterima', 'ditolak'].includes(status)) {
            list = list.filter((p) => p.status === status);
        }
    }

    if (q !== '') {
        const ql = q.toLowerCase();
        list = list.filter(
            (p) =>
                (p.nama_lengkap ?? '').toLowerCase().includes(ql) ||
                (p.nomor_pendaftaran ?? '').toLowerCase().includes(ql) ||
                (p.nisn ?? '').toLowerCase().includes(ql)
        );
    }

    list.sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime());

    const pendaftar = paginate(list, req.query.page, 10, '/admin/pendaftar', { q, status });

    res.render('admin/pendaftar/index', {
        title: 'Data Pendaftar',
        pendaftar,
        q,
        status,
    });
});

router.get('/admin/pendaftar/:id', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const p = Number.isNaN(id) ? undefined : store.findPendaftaranById(id);
    if (!p) {
        res.status(404).render('error', {
            title: 'Pendaftar Tidak Ditemukan',
            code: 404,
            message: 'Data pendaftar tidak ditemukan.',
        });
        return;
    }

    const pUser = store.findUserById(p.user_id) ?? null;
    const berkasMap = store.getBerkasMapByPendaftaran(p.id);

    res.render('admin/pendaftar/show', {
        title: 'Verifikasi Berkas',
        p,
        pUser,
        berkasMap,
        kirimUlangHabis: kirimUlangHabis(p),
        sisaKirimUlang: sisaKirimUlang(p),
        statusLabelText: getStatusLabel(p.status),
    });
});

router.post('/admin/pendaftar/:id/terima', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const p = Number.isNaN(id) ? undefined : store.findPendaftaranById(id);
    if (!p) {
        res.status(404).send('Data pendaftar tidak ditemukan.');
        return;
    }

    if (p.status !== STATUS.MENUNGGU) {
        redirectWithSession(req, res, `/admin/pendaftar/${p.id}`, {
            flash: { error: 'Hanya pendaftar berstatus "Menunggu Verifikasi" yang dapat diverifikasi.' },
        });
        return;
    }

    store.updatePendaftaran(p, {
        status: STATUS.DITERIMA,
        catatan_admin: null,
    });

    redirectWithSession(req, res, '/admin/pendaftar', {
        flash: { sukses: `${p.nama_lengkap} dinyatakan DITERIMA.` },
    });
});

router.post('/admin/pendaftar/:id/bermasalah', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const p = Number.isNaN(id) ? undefined : store.findPendaftaranById(id);
    if (!p) {
        res.status(404).send('Data pendaftar tidak ditemukan.');
        return;
    }

    if (p.status !== STATUS.MENUNGGU) {
        redirectWithSession(req, res, `/admin/pendaftar/${p.id}`, {
            flash: { error: 'Hanya pendaftar berstatus "Menunggu Verifikasi" yang dapat diverifikasi.' },
        });
        return;
    }

    const catatan_admin = String(req.body.catatan_admin ?? '').trim();
    if (!catatan_admin) {
        redirectWithSession(req, res, `/admin/pendaftar/${p.id}`, {
            errors: { catatan_admin: 'Tuliskan catatan berkas yang bermasalah agar siswa dapat memperbaikinya.' },
            old: { catatan_admin },
        });
        return;
    }
    if (catatan_admin.length > 500) {
        redirectWithSession(req, res, `/admin/pendaftar/${p.id}`, {
            errors: { catatan_admin: 'Catatan maksimal 500 karakter.' },
            old: { catatan_admin },
        });
        return;
    }

    let pesan: string;
    if (kirimUlangHabis(p)) {
        store.updatePendaftaran(p, { status: STATUS.DITOLAK, catatan_admin });
        pesan = `Batas kirim ulang tercapai. ${p.nama_lengkap} dinyatakan DITOLAK.`;
    } else {
        store.updatePendaftaran(p, { status: STATUS.BERMASALAH, catatan_admin });
        pesan = `Berkas ditandai bermasalah. ${p.nama_lengkap} diminta mengirim ulang.`;
    }

    redirectWithSession(req, res, '/admin/pendaftar', {
        flash: { sukses: pesan },
    });
});

router.post('/admin/pengumuman/toggle', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const dibuka = !store.pengumumanDibuka();
    store.setPengaturan('pengumuman_dibuka', dibuka ? '1' : '0');

    const redirectTo = req.body.redirect_to === '/admin/pengumuman' ? '/admin/pengumuman' : '/admin';
    redirectWithSession(req, res, redirectTo, {
        flash: { sukses: dibuka ? 'Pengumuman hasil seleksi dibuka untuk umum.' : 'Pengumuman hasil seleksi ditutup.' },
    });
});

// Kelola Pengumuman untuk Siswa (Admin)
router.get('/admin/pengumuman', requireAuth, requireRole('admin'), (_req: Request, res: Response) => {
    res.render('admin/pengumuman', {
        title: 'Kelola Pengumuman',
        pengumumanList: store.allPengumuman(),
        pengumumanDibuka: store.pengumumanDibuka(),
    });
});

router.post('/admin/pengumuman', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const judul = String(req.body.judul ?? '').trim();
    const isi = String(req.body.isi ?? '').trim();
    const rawKategori = String(req.body.kategori ?? 'info').trim();
    const rawTarget = String(req.body.target ?? 'semua').trim();
    const aktif = req.body.aktif === '1' || req.body.aktif === 'on';

    const errors: Record<string, string> = {};
    if (!judul) errors.judul = 'Judul pengumuman wajib diisi.';
    else if (judul.length > 120) errors.judul = 'Judul maksimal 120 karakter.';

    if (!isi) errors.isi = 'Isi pengumuman wajib diisi.';
    else if (isi.length > 2000) errors.isi = 'Isi pengumuman maksimal 2000 karakter.';

    const kategori: PengumumanKategori = ['info', 'penting', 'jadwal'].includes(rawKategori)
        ? (rawKategori as PengumumanKategori)
        : 'info';
    const target: PengumumanTarget = ['semua', 'diterima', 'menunggu', 'bermasalah'].includes(rawTarget)
        ? (rawTarget as PengumumanTarget)
        : 'semua';

    if (Object.keys(errors).length > 0) {
        redirectWithSession(req, res, '/admin/pengumuman', {
            errors,
            old: { judul, isi, kategori, target, aktif: aktif ? '1' : '0' },
        });
        return;
    }

    store.createPengumuman({
        judul,
        isi,
        kategori,
        target,
        aktif,
        dibuat_oleh: req.currentUser!.name,
    });

    redirectWithSession(req, res, '/admin/pengumuman', {
        flash: {
            sukses: aktif
                ? 'Pengumuman berhasil dibuat dan langsung ditampilkan ke siswa.'
                : 'Pengumuman disimpan sebagai draf.',
        },
    });
});

router.post('/admin/pengumuman/:id/toggle', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const item = Number.isNaN(id) ? undefined : store.findPengumumanById(id);
    if (!item) {
        redirectWithSession(req, res, '/admin/pengumuman', {
            flash: { error: 'Pengumuman tidak ditemukan.' },
        });
        return;
    }

    store.togglePengumumanItem(item);
    redirectWithSession(req, res, '/admin/pengumuman', {
        flash: {
            sukses: item.aktif
                ? `Pengumuman "${item.judul}" ditampilkan ke siswa.`
                : `Pengumuman "${item.judul}" disembunyikan.`,
        },
    });
});

router.post('/admin/pengumuman/:id/hapus', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const id = Number.parseInt(String(req.params.id), 10);
    const removed = Number.isNaN(id) ? false : store.deletePengumumanItem(id);

    redirectWithSession(req, res, '/admin/pengumuman', {
        flash: removed
            ? { sukses: 'Pengumuman berhasil dihapus.' }
            : { error: 'Pengumuman tidak ditemukan.' },
    });
});

// Laporan Pendaftaran (Admin)
function filterLaporanList(q: string, status: string) {
    let list = store.allPendaftarans();
    if (status && ['draft', 'menunggu_verifikasi', 'berkas_bermasalah', 'diterima', 'ditolak'].includes(status)) {
        list = list.filter((p) => p.status === status);
    }
    if (q !== '') {
        const ql = q.toLowerCase();
        list = list.filter(
            (p) =>
                (p.nama_lengkap ?? '').toLowerCase().includes(ql) ||
                (p.nomor_pendaftaran ?? '').toLowerCase().includes(ql) ||
                (p.nisn ?? '').toLowerCase().includes(ql) ||
                (p.asal_sekolah ?? '').toLowerCase().includes(ql)
        );
    }
    list.sort((a, b) => a.id - b.id);
    return list;
}

router.get('/admin/laporan', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    const all = store.allPendaftarans();
    const hitung: Record<string, number> = {};
    let berkasLengkapCount = 0;
    const sekolahMap = new Map<string, number>();

    for (const p of all) {
        hitung[p.status] = (hitung[p.status] ?? 0) + 1;
        if (berkasLengkap(p)) berkasLengkapCount++;
        if (p.asal_sekolah) {
            const key = p.asal_sekolah.trim();
            sekolahMap.set(key, (sekolahMap.get(key) ?? 0) + 1);
        }
    }

    const asalSekolahRekap = [...sekolahMap.entries()]
        .map(([sekolah, jumlah]) => ({ sekolah, jumlah }))
        .sort((a, b) => b.jumlah - a.jumlah)
        .slice(0, 6);

    const filtered = filterLaporanList(q, status);
    const rows = filtered.map((p) => ({
        p,
        user: store.findUserById(p.user_id) ?? null,
        berkasCount: store.getBerkasByPendaftaran(p.id).length,
        lengkap: berkasLengkap(p),
    }));

    res.render('admin/laporan', {
        title: 'Laporan Pendaftaran',
        q,
        status,
        total: all.length,
        hitung,
        berkasLengkapCount,
        asalSekolahRekap,
        rows,
    });
});

function csvCell(value: unknown): string {
    let str = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
}

router.get('/admin/laporan/export', requireAuth, requireRole('admin'), (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const list = filterLaporanList(q, status);

    const header = [
        'No',
        'No. Pendaftaran',
        'Nama Lengkap',
        'NIK',
        'NISN',
        'Jenis Kelamin',
        'Tempat Lahir',
        'Tanggal Lahir',
        'Asal Sekolah',
        'Alamat',
        'Nama Wali',
        'No. HP Wali',
        'Jumlah Berkas',
        'Kirim Ulang',
        'Status',
    ];

    const lines = [header.map(csvCell).join(',')];
    list.forEach((p, idx) => {
        const u = store.findUserById(p.user_id);
        const berkasCount = store.getBerkasByPendaftaran(p.id).length;
        lines.push(
            [
                idx + 1,
                p.nomor_pendaftaran ?? '',
                p.nama_lengkap ?? '',
                u?.username ?? '',
                p.nisn ?? '',
                p.jenis_kelamin === 'L' ? 'Laki-laki' : p.jenis_kelamin === 'P' ? 'Perempuan' : '',
                p.tempat_lahir ?? '',
                p.tanggal_lahir ?? '',
                p.asal_sekolah ?? '',
                p.alamat ?? '',
                p.nama_wali ?? '',
                p.no_hp_wali ?? '',
                `${berkasCount}/${Object.keys(spmbConfig.berkas).length}`,
                p.jumlah_kirim_ulang,
                getStatusLabel(p.status),
            ]
                .map(csvCell)
                .join(',')
        );
    });

    const csvContent = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="laporan-spmb.csv"');
    res.send(csvContent);
});

export default router;
