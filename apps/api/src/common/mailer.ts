import nodemailer, { type Transporter } from 'nodemailer';

let cachedTransporter: Transporter | null = null;
let cachedKey = '';

function getGmailCredentials(): { user: string; pass: string } {
  const user = (process.env.GMAIL_USER || process.env.GOOGLE_EMAIL || '').trim();
  const pass = (
    process.env.GMAIL_APP_PASSWORD ||
    process.env.GOOGLE_APP_PASSWORD ||
    process.env.GOOGLE_PASSWORD ||
    ''
  ).trim();
  return { user, pass };
}

export function isGmailMailerConfigured(): boolean {
  const { user, pass } = getGmailCredentials();
  return Boolean(user && pass);
}

function getTransporter(): { transporter: Transporter; fromAddress: string } | null {
  const { user, pass } = getGmailCredentials();
  if (!user || !pass) {
    return null;
  }

  const key = `${user}:${pass.length}`;
  if (!cachedTransporter || cachedKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user,
        pass,
      },
    });
    cachedKey = key;
  }

  return {
    transporter: cachedTransporter,
    fromAddress: `"RestroOS" <${user}>`,
  };
}

export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<boolean> {
  const config = getTransporter();
  if (!config) {
    console.warn(
      `[Nodemailer] GMAIL_USER / GMAIL_APP_PASSWORD not configured — skipped email "${subject}" to ${to}`
    );
    return false;
  }

  try {
    await config.transporter.sendMail({
      from: config.fromAddress,
      to,
      subject,
      text: text || html.replace(/<[^>]*>?/gm, ''),
      html,
    });
    return true;
  } catch (err) {
    console.error('Nodemailer email delivery error:', err);
    return false;
  }
}
