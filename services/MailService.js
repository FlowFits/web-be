require('dotenv').config();

const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_SECURE =
  process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : SMTP_PORT === 465;

const FROM_NAME = process.env.OTP_FROM_NAME || 'FlowFits';
const LOGO_PATH = path.resolve(__dirname, '../assets/flowfits-logo.png');
const LOGO_CID = 'flowfits-logo@flowfits.app';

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

async function sendMail({ to, subject, text, html, attachments = [] }) {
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
    attachments,
  });
}

function buildOtpTemplate({ code, expiresInMinutes, type = 'register', hasLogo = false }) {
  const isRegister = type === 'register';
  const badgeText = isRegister ? 'VERIFIKASI AKUN' : 'RESET KATA SANDI';
  const titleText = isRegister ? 'Verifikasi Email Anda' : 'Reset Kata Sandi Anda';
  const subtitleText = isRegister
    ? 'Terima kasih telah bergabung dengan FlowFits. Gunakan kode verifikasi 6 digit di bawah ini untuk menyelesaikan pendaftaran akun Anda.'
    : 'Kami menerima permintaan untuk mengatur ulang kata sandi akun FlowFits Anda. Masukkan kode verifikasi 6 digit di bawah ini untuk melanjutkan.';
  const preheaderText = `Kode verifikasi FlowFits Anda: ${code} — berlaku selama ${expiresInMinutes} menit.`;
  const digits = String(code).split('');

  const digitCells = digits
    .map(
      (d) => `
        <td align="center" valign="middle" style="padding: 0 4px;">
          <div style="width: 44px; height: 54px; line-height: 54px; background-color: #17191A; border: 1.5px solid #12E6DF; border-radius: 12px; font-family: 'JetBrains Mono', 'SFMono-Regular', Consolas, 'Courier New', monospace; font-size: 28px; font-weight: 700; color: #12E6DF; text-align: center;">
            ${d}
          </div>
        </td>`
    )
    .join('');

  const logoBlock = hasLogo
    ? `<img src="cid:${LOGO_CID}" alt="FlowFits" width="38" height="38" style="display: block; width: 38px; height: 38px; border-radius: 10px; border: 0;" />`
    : `<div style="width: 38px; height: 38px; line-height: 38px; border-radius: 10px; background-color: #12E6DF; color: #17191A; font-weight: 800; font-size: 18px; text-align: center;">F</div>`;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${titleText} — FlowFits</title>
</head>
<body style="margin: 0; padding: 0; background-color: #111314; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #FFFFFF; -webkit-font-smoothing: antialiased;">
  <!-- Preheader -->
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">
    ${preheaderText}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #111314; padding: 32px 16px;">
    <tr>
      <td align="center">
        <!-- Main Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 520px; background-color: #1D2021; border: 1px solid #303334; border-radius: 16px; overflow: hidden;">
          <!-- Top Accent Bar -->
          <tr>
            <td style="height: 4px; background: linear-gradient(90deg, #12E6DF 0%, #0F7C80 100%); background-color: #12E6DF; font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <!-- Header with Logo & Brand -->
          <tr>
            <td style="padding: 28px 32px 20px 32px; border-bottom: 1px solid #303334;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" style="padding-right: 12px;">
                          ${logoBlock}
                        </td>
                        <td valign="middle">
                          <span style="font-size: 20px; font-weight: 800; letter-spacing: -0.3px; color: #FFFFFF;">Flow<span style="color: #12E6DF;">Fits</span></span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display: inline-block; padding: 5px 10px; border-radius: 999px; background-color: rgba(18, 230, 223, 0.14); border: 1px solid rgba(18, 230, 223, 0.35); color: #12E6DF; font-size: 10px; font-weight: 700; letter-spacing: 0.8px;">
                      ${badgeText}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 32px 32px 24px 32px;">
              <h1 style="margin: 0 0 12px 0; font-size: 22px; font-weight: 700; line-height: 1.3; color: #FFFFFF;">
                ${titleText}
              </h1>
              <p style="margin: 0 0 28px 0; font-size: 14px; line-height: 1.65; color: #9CA3AF;">
                ${subtitleText}
              </p>

              <!-- OTP Container (surface-3) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #202324; border: 1px solid #303334; border-radius: 14px;">
                <tr>
                  <td align="center" style="padding: 24px 16px 20px 16px;">
                    <div style="margin: 0 0 14px 0; font-size: 11px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; color: #9CA3AF;">
                      Kode Verifikasi 6 Digit
                    </div>

                    <!-- 6 Digit Boxes -->
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                      <tr>
                        ${digitCells}
                      </tr>
                    </table>

                    <!-- Expiry Pill -->
                    <div style="margin-top: 16px;">
                      <span style="display: inline-block; padding: 4px 12px; border-radius: 999px; background-color: #17191A; border: 1px solid #303334; font-size: 12px; color: #9CA3AF;">
                        Berlaku selama <strong style="color: #FFFFFF;">${expiresInMinutes} menit</strong>
                      </span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top: 24px; background-color: #17191A; border: 1px solid #303334; border-left: 3px solid #FBBF24; border-radius: 10px;">
                <tr>
                  <td style="padding: 14px 16px;">
                    <div style="font-size: 12px; font-weight: 700; color: #FBBF24; margin-bottom: 4px;">
                      Demi Keamanan Akun Anda
                    </div>
                    <div style="font-size: 12px; line-height: 1.55; color: #9CA3AF;">
                      Jangan pernah membagikan kode ini kepada siapa pun, termasuk pihak yang mengaku dari FlowFits. Jika Anda tidak meminta kode ini, abaikan email ini dengan aman.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 32px 26px 32px; background-color: #17191A; border-top: 1px solid #303334; text-align: center;">
              <div style="font-size: 12px; font-weight: 600; color: #9CA3AF; margin-bottom: 4px;">
                FlowFits &bull; Personal Fitness &amp; AI Coaching
              </div>
              <div style="font-size: 11px; color: #6B7280; line-height: 1.5;">
                Email ini dikirim secara otomatis. Mohon tidak membalas email ini.<br />
                &copy; ${new Date().getFullYear()} FlowFits. Seluruh hak cipta dilindungi.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendOtpEmail(to, code, { expiresInMinutes = 10, type = 'register' } = {}) {
  const hasLogo = fs.existsSync(LOGO_PATH);
  const isRegister = type === 'register';
  const subject = isRegister
    ? `[FlowFits] ${code} adalah kode verifikasi akun Anda`
    : `[FlowFits] ${code} adalah kode reset kata sandi Anda`;

  const attachments = hasLogo
    ? [
        {
          filename: 'flowfits-logo.png',
          path: LOGO_PATH,
          cid: LOGO_CID,
          contentDisposition: 'inline',
        },
      ]
    : [];

  return sendMail({
    to,
    subject,
    text: [
      `FlowFits — ${isRegister ? 'Verifikasi Email' : 'Reset Kata Sandi'}`,
      '',
      `Kode verifikasi Anda: ${code}`,
      `Kode berlaku selama ${expiresInMinutes} menit.`,
      '',
      'Jangan pernah membagikan kode ini kepada siapa pun.',
      'Jika Anda tidak meminta kode ini, abaikan email ini.',
    ].join('\n'),
    html: buildOtpTemplate({ code, expiresInMinutes, type, hasLogo }),
    attachments,
  });
}

async function sendTrainerInviteEmail(to, { trainerName = 'Trainer FlowFits', inviteCode, expiresAt }) {
  const expiryText = expiresAt
    ? new Date(expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    : '7 hari';
  const subject = `[FlowFits] ${trainerName} mengundang Anda bergabung`;
  return sendMail({
    to,
    subject,
    text: [
      `Halo,`,
      '',
      `${trainerName} mengundang Anda untuk terhubung sebagai klien di FlowFits.`,
      `Kode Undangan Anda: ${inviteCode}`,
      `Berlaku sampai: ${expiryText}`,
      '',
      'Buka aplikasi mobile FlowFits -> Profil -> Hubungkan Trainer, lalu masukkan kode undangan di atas.',
    ].join('\n'),
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#111314; color:#ffffff; padding:24px;">
      <div style="max-width:520px; margin:0 auto; background:#1D2021; border:1px solid #303334; border-radius:16px; padding:28px;">
        <h2 style="margin:0 0 12px 0; color:#ffffff;">Undangan Trainer FlowFits</h2>
        <p style="color:#9CA3AF; font-size:14px; line-height:1.6;">
          <strong style="color:#ffffff;">${trainerName}</strong> mengundang Anda untuk terhubung sebagai klien di aplikasi FlowFits.
        </p>
        <div style="margin:20px 0; padding:16px; background:#17191A; border:1px solid #12E6DF; border-radius:12px; text-align:center;">
          <div style="font-size:11px; letter-spacing:1px; color:#9CA3AF; text-transform:uppercase; margin-bottom:6px;">Kode Undangan</div>
          <div style="font-family:monospace; font-size:24px; font-weight:700; color:#12E6DF;">${inviteCode}</div>
          <div style="font-size:12px; color:#9CA3AF; margin-top:8px;">Berlaku sampai ${expiryText}</div>
        </div>
        <p style="color:#9CA3AF; font-size:13px;">Buka aplikasi FlowFits &rarr; Profil &rarr; Hubungkan Trainer, lalu masukkan kode di atas.</p>
      </div>
    </div>`,
  });
}

module.exports = {
  transporter,
  verifyMailer,
  sendMail,
  sendOtpEmail,
  sendTrainerInviteEmail,
  buildOtpTemplate,
};
