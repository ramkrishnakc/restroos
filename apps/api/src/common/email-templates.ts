export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeActionUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '#';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '#';
  }
  return '#';
}

function wrapEmailLayout({
  preheader,
  heading,
  bodyHtml,
  footerNote,
}: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  const safePreheader = escapeHtml(preheader);
  const safeHeading = escapeHtml(heading);
  const safeFooter = escapeHtml(
    footerNote || 'Sent by RestroOS Hospitality Operations Platform. Please do not share security links or codes.'
  );

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeHeading}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safePreheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px;background-color:#0f172a;">
                <div style="font-size:20px;font-weight:700;letter-spacing:-0.02em;color:#fbbf24;">RestroOS</div>
                <div style="margin-top:4px;font-size:12px;color:#cbd5e1;">Hospitality &amp; Multi-Venue Operations</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;">${safeHeading}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
                <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">${safeFooter}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function verifyEmailTemplate({
  recipientName,
  verifyLink,
  workspaceName,
  expiresInHours = 24,
}: {
  recipientName: string;
  verifyLink: string;
  workspaceName?: string;
  expiresInHours?: number;
}): RenderedEmailTemplate {
  const safeName = escapeHtml(recipientName || 'Team Member');
  const safeWorkspace = escapeHtml(workspaceName || 'RestroOS');
  const safeLink = sanitizeActionUrl(verifyLink);
  const safeLinkAttr = escapeHtml(safeLink);

  const html = wrapEmailLayout({
    preheader: `Verify your email address for ${workspaceName || 'RestroOS'}.`,
    heading: 'Verify your email address',
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
        Please confirm your email address to activate verified security notifications for <strong>${safeWorkspace}</strong>.
      </p>
      <div style="margin:24px 0;">
        <a href="${safeLinkAttr}" style="display:inline-block;background-color:#059669;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px;">
          Verify Email Address
        </a>
      </div>
      <p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#64748b;">
        This verification link expires in ${expiresInHours} hours. If the button does not work, copy and paste this link into your browser:
      </p>
      <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;color:#059669;">${safeLinkAttr}</p>
    `,
  });

  const text = [
    `Hi ${recipientName || 'Team Member'},`,
    '',
    `Please verify your email address for ${workspaceName || 'RestroOS'}:`,
    safeLink,
    '',
    `This link expires in ${expiresInHours} hours.`,
  ].join('\n');

  return {
    subject: 'Verify Your RestroOS Email Address',
    html,
    text,
  };
}

export function resetPasswordTemplate({
  recipientName,
  resetLink,
  expiresInMinutes = 60,
}: {
  recipientName: string;
  resetLink: string;
  expiresInMinutes?: number;
}): RenderedEmailTemplate {
  const safeName = escapeHtml(recipientName || 'Team Member');
  const safeLink = sanitizeActionUrl(resetLink);
  const safeLinkAttr = escapeHtml(safeLink);

  const html = wrapEmailLayout({
    preheader: 'Reset your RestroOS account password.',
    heading: 'Reset your password',
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
        We received a request to reset the password for your RestroOS account. Click the button below to choose a new password.
      </p>
      <div style="margin:24px 0;">
        <a href="${safeLinkAttr}" style="display:inline-block;background-color:#059669;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px;">
          Reset Password
        </a>
      </div>
      <p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#64748b;">
        This link expires in ${expiresInMinutes} minutes. If you did not request a password reset, you can safely ignore this email.
      </p>
      <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;color:#059669;">${safeLinkAttr}</p>
    `,
  });

  const text = [
    `Hi ${recipientName || 'Team Member'},`,
    '',
    'We received a request to reset your RestroOS password. Use the link below:',
    safeLink,
    '',
    `This link expires in ${expiresInMinutes} minutes. If you did not request this, ignore this message.`,
  ].join('\n');

  return {
    subject: 'Reset Your RestroOS Password',
    html,
    text,
  };
}

export function passwordResetSuccessTemplate({
  recipientName,
  loginLink,
}: {
  recipientName: string;
  loginLink?: string;
}): RenderedEmailTemplate {
  const safeName = escapeHtml(recipientName || 'Team Member');
  const safeLink = loginLink ? sanitizeActionUrl(loginLink) : '';
  const safeLinkAttr = safeLink ? escapeHtml(safeLink) : '';

  const html = wrapEmailLayout({
    preheader: 'Your RestroOS password has been updated.',
    heading: 'Password updated successfully',
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Your RestroOS account password was recently changed. If you made this change, no further action is needed.
      </p>
      ${
        safeLink
          ? `<div style="margin:22px 0;">
               <a href="${safeLinkAttr}" style="display:inline-block;background-color:#0f172a;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:11px 20px;border-radius:8px;">
                 Sign In to RestroOS
               </a>
             </div>`
          : ''
      }
      <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
        If you did not authorize this update, contact your workspace administrator immediately.
      </p>
    `,
  });

  const text = [
    `Hi ${recipientName || 'Team Member'},`,
    '',
    'Your RestroOS account password has been updated.',
    safeLink ? `Sign in: ${safeLink}` : '',
    'If you did not authorize this change, contact your workspace administrator immediately.',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject: 'Your RestroOS Password Was Updated',
    html,
    text,
  };
}

export function twoFactorCodeTemplate({
  recipientName,
  code,
  expiresInMinutes = 10,
}: {
  recipientName: string;
  code: string;
  expiresInMinutes?: number;
}): RenderedEmailTemplate {
  const safeName = escapeHtml(recipientName || 'Team Member');
  const safeCode = escapeHtml(code);

  const html = wrapEmailLayout({
    preheader: `Your RestroOS verification code is ${code}.`,
    heading: 'Two-factor verification code',
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Use the 6-digit verification code below to finish signing in to your RestroOS workspace:
      </p>
      <div style="margin:20px 0;padding:18px;text-align:center;background-color:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;">
        <span style="font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#059669;">
          ${safeCode}
        </span>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
        This code expires in ${expiresInMinutes} minutes. Never share this code with anyone.
      </p>
    `,
  });

  const text = [
    `Hi ${recipientName || 'Team Member'},`,
    '',
    `Your RestroOS two-factor verification code is: ${code}`,
    `This code expires in ${expiresInMinutes} minutes.`,
  ].join('\n');

  return {
    subject: 'RestroOS Two-Factor Verification Code',
    html,
    text,
  };
}

export function welcomeAccountTemplate({
  recipientName,
  workspaceName,
  roleName,
  email,
  loginLink,
  verifyLink,
}: {
  recipientName: string;
  workspaceName: string;
  roleName?: string;
  email: string;
  loginLink: string;
  verifyLink?: string;
}): RenderedEmailTemplate {
  const safeName = escapeHtml(recipientName || 'Team Member');
  const safeWorkspace = escapeHtml(workspaceName || 'RestroOS');
  const safeRole = escapeHtml(roleName || 'Staff Member');
  const safeEmail = escapeHtml(email);
  const safeLogin = sanitizeActionUrl(loginLink);
  const safeVerify = verifyLink ? sanitizeActionUrl(verifyLink) : '';

  const html = wrapEmailLayout({
    preheader: `Welcome to ${workspaceName || 'RestroOS'}.`,
    heading: `Welcome to ${workspaceName || 'RestroOS'}`,
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
        Your RestroOS account for <strong>${safeWorkspace}</strong> is ready.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <tr>
          <td style="padding:14px 16px;font-size:13px;line-height:1.7;color:#334155;">
            <div><strong>Email:</strong> ${safeEmail}</div>
            <div><strong>Role:</strong> ${safeRole}</div>
          </td>
        </tr>
      </table>
      <div style="margin:22px 0;">
        ${
          safeVerify
            ? `<a href="${escapeHtml(safeVerify)}" style="display:inline-block;background-color:#059669;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:8px;margin-right:10px;">
                 Verify Email
               </a>`
            : ''
        }
        <a href="${escapeHtml(safeLogin)}" style="display:inline-block;background-color:#0f172a;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:8px;">
          Open RestroOS
        </a>
      </div>
    `,
  });

  const text = [
    `Hi ${recipientName || 'Team Member'},`,
    '',
    `Your RestroOS account for ${workspaceName || 'RestroOS'} is ready.`,
    `Email: ${email}`,
    `Role: ${roleName || 'Staff Member'}`,
    safeVerify ? `Verify your email: ${safeVerify}` : '',
    `Sign in: ${safeLogin}`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject: `Welcome to ${workspaceName || 'RestroOS'}`,
    html,
    text,
  };
}

export function accountNotificationTemplate({
  recipientName,
  title,
  message,
  ctaLabel,
  ctaLink,
}: {
  recipientName: string;
  title: string;
  message: string;
  ctaLabel?: string;
  ctaLink?: string;
}): RenderedEmailTemplate {
  const safeName = escapeHtml(recipientName || 'Team Member');
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeCtaLabel = escapeHtml(ctaLabel || 'Open RestroOS');
  const safeLink = ctaLink ? sanitizeActionUrl(ctaLink) : '';

  const html = wrapEmailLayout({
    preheader: title,
    heading: title,
    bodyHtml: `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi ${safeName},</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">${safeMessage}</p>
      ${
        safeLink
          ? `<div style="margin:22px 0;">
               <a href="${escapeHtml(safeLink)}" style="display:inline-block;background-color:#059669;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:8px;">
                 ${safeCtaLabel}
               </a>
             </div>`
          : ''
      }
    `,
  });

  const text = [
    `Hi ${recipientName || 'Team Member'},`,
    '',
    message,
    safeLink ? `${ctaLabel || 'Open RestroOS'}: ${safeLink}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject: `RestroOS — ${safeTitle}`,
    html,
    text,
  };
}
