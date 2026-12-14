const nodemailer = require('nodemailer');
const { db } = require('./db');

function getSmtpConfig() {
  const rows = db
    .prepare("SELECT key, value FROM settings WHERE key IN ('brand_name', 'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'smtp_from_name')")
    .all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;

  const host = process.env.SMTP_HOST || map.smtp_host || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || map.smtp_port || 587);
  const user = process.env.SMTP_USER || map.smtp_user || '';
  const pass = process.env.SMTP_PASS || map.smtp_pass || '';
  const fromName = map.smtp_from_name || map.brand_name || 'CityFiber Support';

  return { host, port, user, pass, fromName };
}

async function sendOtpEmail({ to, otp, purpose, brandName = 'CityFiber' }) {
  const smtp = getSmtpConfig();
  const subject =
    purpose === 'reset'
      ? `${brandName} Password Reset OTP: ${otp}`
      : `${brandName} Email Verification OTP: ${otp}`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; color: #141413;">${brandName}</h2>
      <p style="color: #4b5563; font-size: 14px; line-height: 1.5;">
        ${
          purpose === 'reset'
            ? 'Use the verification code below to reset your customer portal password:'
            : 'Use the verification code below to complete your customer account registration:'
        }
      </p>
      <div style="margin: 20px 0; padding: 14px; background: #faf9f6; border: 1px solid #e5e7eb; border-radius: 8px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #D95306;">
        ${otp}
      </div>
      <p style="color: #6b7280; font-size: 12px;">This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>
    </div>
  `;

  if (!smtp.user || !smtp.pass) {
    console.log(`[OTP DEV FALLBACK] To: ${to} | Purpose: ${purpose} | OTP: ${otp}`);
    return { sentViaSmtp: false, devOtp: otp };
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  await transporter.sendMail({
    from: `"${smtp.fromName}" <${smtp.user}>`,
    to,
    subject,
    html,
  });

  return { sentViaSmtp: true };
}

module.exports = { sendOtpEmail, getSmtpConfig };
