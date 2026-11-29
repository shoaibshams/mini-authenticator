function normalizeSecret(value) {
  return value.replace(/\s/g, '').toUpperCase();
}

function isBase32(value) {
  if (!/^[A-Z2-7]+={0,6}$/.test(value)) return false;

  const length = value.replace(/=+$/, '').length;
  return [0, 2, 4, 5, 7].includes(length % 8)
    && (!value.endsWith('=') || value.length % 8 === 0);
}

function readSetupUri(text) {
  if (!/^otpauth:\/\//i.test(text)) return null;

  const invalid = { error: 'This setup QR code contains an invalid key.' };
  let uri;
  let label;
  try {
    uri = new URL(text);
    label = decodeURIComponent(uri.pathname.slice(1)).trim();
  } catch {
    return invalid;
  }

  const params = uri.searchParams;
  for (const field of ['secret', 'algorithm', 'digits', 'period']) {
    if (params.getAll(field).length > 1) return invalid;
  }

  if (uri.hostname.toLowerCase() !== 'totp' ||
      (params.get('algorithm') ?? 'SHA1').toUpperCase() !== 'SHA1' ||
      (params.get('digits') ?? '6') !== '6' ||
      (params.get('period') ?? '30') !== '30' || params.has('encoder')) {
    return { error: 'This authenticator supports 6-digit TOTP codes using SHA-1 and a 30-second period.' };
  }

  const secret = normalizeSecret(params.get('secret') || '');
  if (!isBase32(secret)) return invalid;
  const issuer = (params.get('issuer') || '').trim();
  const name = issuer && label && !label.includes(':') && issuer !== label
    ? `${issuer}: ${label}` : label || issuer;
  return { name: name.slice(0, 64), secret };
}

