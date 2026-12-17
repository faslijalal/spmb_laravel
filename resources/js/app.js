// Tampilkan nama file yang dipilih pada input upload berkas.
document.querySelectorAll('[data-file-input]').forEach((input) => {
    input.addEventListener('change', () => {
        const target = document.querySelector(input.dataset.fileInput);
        if (target) {
            target.textContent = input.files.length ? input.files[0].name : 'Belum ada file dipilih';
        }
    });
});

// Kontrol sidebar (mobile drawer + desktop pin toggle)
const sidebar = document.querySelector('[data-sidebar]');
const backdrop = document.querySelector('[data-sidebar-backdrop]');
const shell = document.querySelector('[data-dashboard-shell]');
const toggleBtn = document.querySelector('[data-sidebar-toggle]');
const closeBtn = document.querySelector('[data-sidebar-close]');
const pinBtn = document.querySelector('[data-sidebar-pin]');

if (sidebar) {
    const PIN_KEY = 'spmb_sidebar_pinned';

    const applyPinned = (pinned) => {
        sidebar.dataset.pinned = pinned ? 'true' : 'false';
        if (shell) {
            shell.classList.toggle('md:pl-64', pinned);
            shell.classList.toggle('md:pl-[76px]', !pinned);
        }
    };

    try {
        if (window.localStorage.getItem(PIN_KEY) === 'true') {
            applyPinned(true);
        }
    } catch {
        // ignore storage errors
    }

    const setMobileOpen = (open) => {
        sidebar.dataset.mobileOpen = open ? 'true' : 'false';
        if (backdrop) {
            backdrop.classList.toggle('hidden', !open);
        }
    };

    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => setMobileOpen(true));
    }
    if (closeBtn) {
        closeBtn.addEventListener('click', () => setMobileOpen(false));
    }
    if (backdrop) {
        backdrop.addEventListener('click', () => setMobileOpen(false));
    }
    if (pinBtn) {
        pinBtn.addEventListener('click', () => {
            const nextPinned = sidebar.dataset.pinned !== 'true';
            applyPinned(nextPinned);
            try {
                window.localStorage.setItem(PIN_KEY, String(nextPinned));
            } catch {
                // ignore storage errors
            }
        });
    }
}

document.querySelectorAll('[data-print-report]').forEach((btn) => {
    btn.addEventListener('click', () => {
        window.print();
    });
});
