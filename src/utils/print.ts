import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

export type PrintFormat = 'thermal-58mm' | 'thermal-80mm' | 'a4-invoice' | 'kot-ticket';

function getPrintStyles(format: PrintFormat): string {
  if (format === 'thermal-58mm') {
    return `
      @page { size: 58mm auto; margin: 2mm; }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        width: 52mm;
        background: #ffffff;
        color: #0f172a;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 9.5px;
        line-height: 1.32;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .doc { width: 100%; padding: 1mm 0.5mm; }
      .center { text-align: center; }
      .right { text-align: right; }
      .left { text-align: left; }
      .bold { font-weight: 700; }
      .semi { font-weight: 600; }
      .upper { text-transform: uppercase; }
      .muted { color: #475569; }
      .title { font-size: 11px; font-weight: 700; letter-spacing: 0.01em; }
      .subtitle { font-size: 8.5px; color: #334155; word-break: break-word; }
      .inv-badge { font-size: 10px; font-weight: 700; text-decoration: underline; margin-top: 3px; }
      .est-banner { font-size: 8.5px; font-weight: 700; border: 1px dashed #0f172a; padding: 2px 3px; margin-top: 3px; display: inline-block; text-transform: uppercase; }
      .divider { border-top: 1px dashed #64748b; margin: 4px 0; }
      .divider-solid { border-top: 1px solid #0f172a; margin: 4px 0; }
      .meta-grid { display: grid; grid-template-columns: 1fr; gap: 1px; font-size: 8.5px; }
      .meta-grid .right { text-align: left; }
      .span-2 { grid-column: span 1; }
      .company-box { border: 1px dashed #64748b; padding: 3px 4px; margin: 4px 0; font-size: 8.5px; line-height: 1.3; word-break: break-word; }
      table { width: 100%; border-collapse: collapse; font-size: 8.5px; }
      th { border-bottom: 1px solid #334155; padding: 2px 1px; font-weight: 700; }
      td { padding: 2px 1px; vertical-align: top; border-bottom: 1px dotted #cbd5e1; }
      tr:last-child td { border-bottom: none; }
      .row { display: flex; justify-content: space-between; gap: 4px; padding: 1px 0; font-size: 9px; }
      .grand { font-size: 10.5px; font-weight: 700; padding-top: 3px; border-top: 1px solid #0f172a; margin-top: 2px; }
      .qr-box { text-align: center; margin-top: 4px; padding: 4px; border: 1px dashed #94a3b8; }
      .qr-box img { width: 84px; height: 84px; display: block; margin: 3px auto; }
      .tabnum { font-variant-numeric: tabular-nums; }
      .split-table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 8px; }
      .split-table th { border-bottom: 1px solid #64748b; padding: 1.5px 0; text-align: left; }
      .split-table td { border-bottom: 1px dotted #cbd5e1; padding: 1.5px 0; }
      .footer { text-align: center; font-size: 8px; color: #475569; margin-top: 6px; }
      .reprint { font-size: 8.5px; font-weight: 700; border: 1px solid #0f172a; padding: 1px 3px; display: inline-block; margin-top: 3px; }
    `;
  }

  if (format === 'thermal-80mm') {
    return `
      @page { size: 80mm auto; margin: 3mm; }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        width: 74mm;
        background: #ffffff;
        color: #0f172a;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
        line-height: 1.38;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .doc { width: 100%; padding: 2mm 1mm; }
      .center { text-align: center; }
      .right { text-align: right; }
      .left { text-align: left; }
      .bold { font-weight: 700; }
      .semi { font-weight: 600; }
      .upper { text-transform: uppercase; }
      .muted { color: #475569; }
      .title { font-size: 14px; font-weight: 700; letter-spacing: 0.02em; }
      .subtitle { font-size: 10px; color: #334155; }
      .inv-badge { font-size: 12px; font-weight: 700; text-decoration: underline; margin-top: 4px; }
      .est-banner { font-size: 10px; font-weight: 700; border: 1px dashed #0f172a; padding: 2px 5px; margin-top: 4px; display: inline-block; text-transform: uppercase; }
      .divider { border-top: 1px dashed #64748b; margin: 6px 0; }
      .divider-solid { border-top: 1px solid #0f172a; margin: 6px 0; }
      .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 6px; font-size: 10px; }
      .span-2 { grid-column: span 2; }
      .company-box { border: 1px dashed #64748b; padding: 4px 6px; margin: 5px 0; font-size: 9.5px; line-height: 1.35; }
      table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
      th { border-bottom: 1px solid #334155; padding: 3px 0; font-weight: 700; }
      td { padding: 3px 0; vertical-align: top; border-bottom: 1px dotted #cbd5e1; }
      tr:last-child td { border-bottom: none; }
      .row { display: flex; justify-content: space-between; gap: 8px; padding: 1.5px 0; font-size: 10.5px; }
      .grand { font-size: 13px; font-weight: 700; padding-top: 4px; border-top: 1px solid #0f172a; margin-top: 3px; }
      .qr-box { text-align: center; margin-top: 6px; padding: 6px; border: 1px dashed #94a3b8; }
      .qr-box img { width: 112px; height: 112px; display: block; margin: 4px auto; }
      .tabnum { font-variant-numeric: tabular-nums; }
      .split-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 9.5px; }
      .split-table th { border-bottom: 1px solid #64748b; padding: 2px 0; text-align: left; }
      .split-table td { border-bottom: 1px dotted #cbd5e1; padding: 2px 0; }
      .footer { text-align: center; font-size: 9.5px; color: #475569; margin-top: 8px; }
      .reprint { font-size: 10px; font-weight: 700; border: 1px solid #0f172a; padding: 2px 4px; display: inline-block; margin-top: 4px; }
    `;
  }

  if (format === 'kot-ticket') {
    return `
      @page { size: 80mm auto; margin: 3mm; }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        width: 74mm;
        background: #ffffff;
        color: #000000;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12px;
        line-height: 1.35;
      }
      .doc { width: 100%; padding: 2mm 1mm; }
      .center { text-align: center; }
      .bold { font-weight: 700; }
      .upper { text-transform: uppercase; }
      .divider { border-top: 1.5px dashed #000000; margin: 6px 0; }
      .rush { border: 2px solid #000000; padding: 2px 6px; font-weight: 700; display: inline-block; margin-top: 3px; }
      .item { padding: 4px 0; border-bottom: 1px dotted #94a3b8; }
      .item:last-child { border-bottom: none; }
      .qty { font-size: 14px; font-weight: 700; margin-right: 6px; }
      .note { font-size: 10.5px; margin-left: 18px; color: #1e293b; }
    `;
  }

  // a4-invoice
  return `
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Inter', 'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 12px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc { width: 100%; max-width: 186mm; margin: 0 auto; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .tabnum { font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    .right { text-align: right; }
    .left { text-align: left; }
    .bold { font-weight: 700; }
    .semi { font-weight: 600; }
    .upper { text-transform: uppercase; }
    .muted { color: #475569; }
    .a4-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 12px; }
    .title { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
    .subtitle { font-size: 11px; color: #475569; margin-top: 2px; }
    .inv-badge { font-size: 15px; font-weight: 700; letter-spacing: 0.04em; text-align: right; }
    .est-banner { font-size: 10.5px; font-weight: 700; border: 1px dashed #0f172a; padding: 2px 6px; display: inline-block; margin-top: 4px; text-transform: uppercase; }
    .reprint { font-size: 10px; font-weight: 700; border: 1px solid #0f172a; padding: 2px 6px; display: inline-block; margin-top: 4px; }
    .meta-box { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 14px; font-size: 11.5px; }
    .company-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px; }
    .company-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 14px; margin-top: 4px; }
    .meta-row { display: flex; justify-content: space-between; gap: 8px; padding: 1.5px 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11.5px; }
    th { background: #f1f5f9; border-top: 1px solid #0f172a; border-bottom: 1px solid #0f172a; padding: 7px 8px; font-weight: 600; text-transform: uppercase; font-size: 10.5px; letter-spacing: 0.03em; }
    td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .summary-wrap { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; margin-top: 8px; }
    .notes-col { flex: 1; font-size: 11px; color: #334155; }
    .totals-col { width: 260px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
    .row { display: flex; justify-content: space-between; gap: 10px; padding: 2.5px 0; font-size: 11.5px; }
    .grand { font-size: 14px; font-weight: 700; border-top: 1.5px solid #0f172a; padding-top: 6px; margin-top: 4px; }
    .divider { border-top: 1px dashed #cbd5e1; margin: 8px 0; }
    .qr-box { margin-top: 10px; padding: 8px; border: 1px dashed #94a3b8; border-radius: 6px; display: inline-flex; align-items: center; gap: 10px; }
    .qr-box img { width: 84px; height: 84px; }
    .split-table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 11px; }
    .split-table th { background: #f8fafc; border-top: 1px solid #94a3b8; border-bottom: 1px solid #94a3b8; padding: 5px 6px; }
    .split-table td { padding: 5px 6px; border-bottom: 1px solid #e2e8f0; }
    .footer { margin-top: 22px; padding-top: 10px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 10.5px; color: #475569; }
  `;
}

async function waitForPrintAssets(doc: Document): Promise<void> {
  const fontPromise = (doc.fonts?.ready ?? Promise.resolve()).catch(() => undefined);
  const images = Array.from(doc.images);
  const imagePromises = images.map((img) => {
    if (img.complete) {
      return typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const done = () => resolve();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  });

  await Promise.race([
    Promise.all([fontPromise, ...imagePromises]),
    new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
  ]);
}

export function printReactDocument({
  title,
  format,
  element,
}: {
  title: string;
  format: PrintFormat;
  element: ReactElement;
}): void {
  const styles = getPrintStyles(format);
  const fullHtml = renderToStaticMarkup(
    createElement(
      'html',
      { lang: 'en' },
      createElement(
        'head',
        null,
        createElement('meta', { charSet: 'utf-8' }),
        createElement('title', null, title),
        createElement('style', null, styles),
      ),
      createElement('body', null, element),
    ),
  );

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 300);
  };

  iframe.onload = async () => {
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win) {
      cleanup();
      return;
    }
    const handleAfterPrint = () => {
      win.removeEventListener('afterprint', handleAfterPrint);
      cleanup();
    };
    win.addEventListener('afterprint', handleAfterPrint);

    if (doc) {
      await waitForPrintAssets(doc);
    }
    window.setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      }
      window.setTimeout(cleanup, 60000);
    }, 40);
  };

  iframe.srcdoc = fullHtml;
  document.body.appendChild(iframe);
}
