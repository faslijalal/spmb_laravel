import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import { attachLocals } from './src/middleware/auth.js';
import router from './src/routes/index.js';

const app = express();
const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(process.cwd(), 'resources/views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(process.cwd(), 'public')));

app.use(
    session({
        secret: process.env.SESSION_SECRET || 'spmb-online-dev-session-secret',
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
        },
    })
);

app.use(attachLocals);
app.use('/', router);

app.use((_req, res) => {
    res.status(404).render('error', {
        title: 'Halaman Tidak Ditemukan',
        code: 404,
        message: 'Halaman yang Anda cari tidak tersedia.',
    });
});

app.listen(port, '0.0.0.0', () => {
    console.log(`SPMB Online server listening on http://0.0.0.0:${port}`);
});
