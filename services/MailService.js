require('dotenv').config();

const nodemailer = require('nodemailer');

const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_SECURE =
  process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : SMTP_PORT === 465;

const FROM_NAME = process.env.OTP_FROM_NAME || 'FlowFits';

const transporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_SECURE,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_APP_PASSWORD,
  },
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
});

function assertConfigured() {
  if (!process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD) {
    throw new Error(
      'SMTP_USER dan SMTP_APP_PASSWORD wajib diisi di web-be/.env'
    );
  }
}

async function verifyMailer() {
  assertConfigured();
  return transporter.verify();
}

async function sendMail({ to, subject, text, html }) {
  assertConfigured();

  if (!to) {
    throw new Error('Alamat email penerima wajib diisi');
  }

  return transporter.sendMail({
    from: `"${FROM_NAME}" <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html,
  });
}

async function sendOtpEmail(to, code, { expiresInMinutes = 10 } = {}) {
  return sendMail({
    to,
    subject: 'Kode Verifikasi FlowFits',
    text: [
      `Kode verifikasi Anda: ${code}`,
      '',
      `Kode berlaku ${expiresInMinutes} menit.`,
      'Jangan bagikan kode ini kepada siapa pun.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h2 style="margin: 0 0 16px;">FlowFits</h2>
        <p style="margin: 0 0 12px;">Kode verifikasi Anda:</p>
        <p style="font-size: 32px; font-weight: 800; letter-spacing: 8px; margin: 0 0 16px;">
          ${code}
        </p>
        <p style="margin: 0 0 8px;">Kode berlaku ${expiresInMinutes} menit.</p>
        <p style="color: #666; font-size: 13px; margin: 0;">
          Jangan bagikan kode ini kepada siapa pun.
        </p>
      </div>
    `,
  });
}

module.exports = {
  transporter,
  verifyMailer,
  sendMail,
  sendOtpEmail,
};
