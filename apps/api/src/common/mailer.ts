import sgMail from '@sendgrid/mail';

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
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
  const apiKey = process.env.SENDGRID_API_KEY;
  const from = process.env.SENDGRID_FROM_EMAIL || 'no-reply@restroos.com';
  if (!apiKey) {
    console.log(`[SendGrid MOCK] To: ${to} | Subject: ${subject} | Body: ${text || html}`);
    return true;
  }
  try {
    await sgMail.send({
      to,
      from,
      subject,
      text: text || html.replace(/<[^>]*>?/gm, ''),
      html,
    });
    return true;
  } catch (err) {
    console.error('SendGrid email delivery error:', err);
    return false;
  }
}
