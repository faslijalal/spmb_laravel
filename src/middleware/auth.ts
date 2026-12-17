import type { NextFunction, Request, Response } from 'express';
import { spmbConfig } from '../config.js';
import {
    DAFTAR_STATUS,
    getStatusLabel,
    PENGUMUMAN_KATEGORI,
    PENGUMUMAN_TARGET,
    STATUS,
    store,
    type UserRecord,
    type UserRole,
} from '../store.js';

export interface FlashMessages {
    sukses?: string;
    error?: string;
}

declare module 'express-session' {
    interface SessionData {
        userId?: number;
        flash?: FlashMessages;
        errors?: Record<string, string>;
        old?: Record<string, string>;
    }
}

declare global {
    namespace Express {
        interface Request {
            currentUser?: UserRecord;
        }
    }
}

const BULAN_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export function formatDateId(dateStr: string | null | undefined): string | null {
    if (!dateStr) return null;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const [year, monthStr, dayStr] = parts;
    const monthIdx = Number.parseInt(monthStr, 10) - 1;
    const day = Number.parseInt(dayStr, 10);
    if (Number.isNaN(monthIdx) || Number.isNaN(day) || !BULAN_ID[monthIdx]) {
        return dateStr;
    }
    return `${day} ${BULAN_ID[monthIdx]} ${year}`;
}

export function formatDateTimeId(date: Date | null | undefined): string {
    if (!date) return '-';
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return '-';
    const day = d.getDate();
    const month = BULAN_ID[d.getMonth()] ?? '';
    const year = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${day} ${month} ${year}, ${hh}:${mm}`;
}

export function attachLocals(req: Request, res: Response, next: NextFunction): void {
    // Ensure session cookie works both inside HTTPS iframes (SameSite=None; Secure) and HTTP localhost
    const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
    if (req.session) {
        req.session.cookie.secure = isHttps;
        req.session.cookie.sameSite = isHttps ? 'none' : 'lax';
    }

    const userId = req.session?.userId;
    const currentUser = userId ? store.findUserById(userId) : undefined;
    if (userId && !currentUser && req.session) {
        delete req.session.userId;
    }
    req.currentUser = currentUser;

    const flash = req.session?.flash ?? {};
    const errors = req.session?.errors ?? {};
    const old = req.session?.old ?? {};

    if (req.session) {
        delete req.session.flash;
        delete req.session.errors;
        delete req.session.old;
    }

    const isDashboard = Boolean(
        currentUser && (req.path.startsWith('/siswa') || req.path.startsWith('/admin'))
    );

    let sidebarPendaftaran = null;
    let sidebarFoto = null;
    let sidebarMenungguCount = 0;
    let sidebarPengumumanCount = 0;

    if (currentUser?.role === 'siswa') {
        sidebarPendaftaran = store.findPendaftaranByUserId(currentUser.id) ?? null;
        if (sidebarPendaftaran) {
            const berkasMap = store.getBerkasMapByPendaftaran(sidebarPendaftaran.id);
            sidebarFoto = berkasMap.foto ?? null;
        }
        sidebarPengumumanCount = store.getPengumumanForSiswa(sidebarPendaftaran).length;
    } else if (currentUser?.role === 'admin') {
        sidebarMenungguCount = store
            .allPendaftarans()
            .filter((p) => p.status === STATUS.MENUNGGU).length;
    }

    res.locals.user = currentUser ?? null;
    res.locals.spmb = spmbConfig;
    res.locals.currentPath = req.path;
    res.locals.queryStatus = String(req.query.status ?? '');
    res.locals.isDashboard = isDashboard;
    res.locals.sidebarPendaftaran = sidebarPendaftaran;
    res.locals.sidebarFoto = sidebarFoto;
    res.locals.sidebarMenungguCount = sidebarMenungguCount;
    res.locals.sidebarPengumumanCount = sidebarPengumumanCount;
    res.locals.currentYear = new Date().getFullYear();
    res.locals.flash = flash;
    res.locals.errors = errors;
    res.locals.old = old;
    res.locals.daftarStatus = DAFTAR_STATUS;
    res.locals.pengumumanKategori = PENGUMUMAN_KATEGORI;
    res.locals.pengumumanTarget = PENGUMUMAN_TARGET;
    res.locals.statusLabel = getStatusLabel;
    res.locals.formatDateId = formatDateId;
    res.locals.formatDateTimeId = formatDateTimeId;

    next();
}

export function requireGuest(req: Request, res: Response, next: NextFunction): void {
    if (req.currentUser) {
        res.redirect('/dashboard');
        return;
    }
    next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
    if (!req.currentUser) {
        res.redirect('/masuk');
        return;
    }
    next();
}

export function requireRole(role: UserRole) {
    return (req: Request, res: Response, next: NextFunction): void => {
        if (!req.currentUser || req.currentUser.role !== role) {
            res.status(403).render('error', {
                title: 'Akses Ditolak',
                code: 403,
                message: 'Anda tidak memiliki izin untuk mengakses halaman ini.',
            });
            return;
        }
        next();
    };
}

export function redirectWithSession(
    req: Request,
    res: Response,
    target: string,
    payload?: {
        flash?: FlashMessages;
        errors?: Record<string, string>;
        old?: Record<string, string>;
    }
): void {
    if (req.session) {
        if (payload?.flash) req.session.flash = payload.flash;
        if (payload?.errors) req.session.errors = payload.errors;
        if (payload?.old) req.session.old = payload.old;
        req.session.save(() => {
            res.redirect(target);
        });
        return;
    }
    res.redirect(target);
}
