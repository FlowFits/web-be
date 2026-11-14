require('dotenv').config();

const { verifyMailer, sendOtpEmail } = require('../services/MailService');

async function main() {
  const to = process.env.TEST_EMAIL || process.env.SMTP_USER;

  if (!process.env.SMTP_USER) {
    console.error('SMTP_USER belum diisi di web-be/.env');
    process.exit(1);
  }

  if (!process.env.SMTP_APP_PASSWORD) {
    console.error(
      'SMTP_APP_PASSWORD belum diisi di web-be/.env.\n' +
        'Buat App Password di https://myaccount.google.com/apppasswords ' +
        'lalu tempel 16 karakter tanpa spasi.'
    );
    process.exit(1);
  }

  console.log(`Menguji SMTP Gmail sebagai ${process.env.SMTP_USER} ...`);

  await verifyMailer();
  console.log('SMTP OK');

  const info = await sendOtpEmail(to, '123456');
  console.log(`Terkirim ke ${to}`);
  console.log(`Message ID: ${info.messageId}`);

  if (info.accepted?.length) {
    console.log(`Accepted: ${info.accepted.join(', ')}`);
  }

  if (info.rejected?.length) {
    console.error(`Rejected: ${info.rejected.join(', ')}`);
  }
}

main().catch((error) => {
  console.error('Gagal mengirim email:', error.message);

  if (error.code) console.error('Kode error:', error.code);
  if (error.responseCode) console.error('Response code:', error.responseCode);
  if (error.response) console.error('Response:', error.response);

  console.error(
    '\nTips: gunakan App Password 16 karakter (bukan password Gmail), ' +
      'pastikan 2-Step Verification aktif, dan coba port 587 dengan SMTP_SECURE=false ' +
      'jika port 465 diblokir.'
  );

  process.exit(1);
});
