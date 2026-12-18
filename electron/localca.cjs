// Autorité de certification locale du compagnon mobile.
// - L'autorité (« CLARA — réseau local ») est créée une fois sur ce PC. Elle est LIMITÉE (contrainte de noms,
//   extension critique) aux adresses privées 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12 et aux noms *.local :
//   même volée, elle ne pourrait signer aucun site Internet.
// - Le certificat du compagnon est signé par cette autorité et contient les adresses actuelles du PC.
//   Il est refait automatiquement si l'adresse change ou s'il expire bientôt (validité 397 jours, compatible iOS).
// Sans dépendance à Electron (testable).
const { webcrypto } = require('crypto');
const x509 = require('@peculiar/x509');
const { AsnConvert } = require('@peculiar/asn1-schema');
const asn = require('@peculiar/asn1-x509');

x509.cryptoProvider.set(webcrypto);
const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
const DAY = 86400000;
const PRIVATE_NETS = [['192.168.0.0', '255.255.0.0'], ['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0']];

const ipBytes = (ip) => ip.split('.').map(Number);
const isPrivate = (ip) => PRIVATE_NETS.some(([net, mask]) => ipBytes(ip).every((b, i) => (b & ipBytes(mask)[i]) === ipBytes(net)[i]));
const serial = () => Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('hex').replace(/^[89a-f]/, '1');
const toPem = (label, der) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

async function exportKeys(keys) {
  return {
    priv: toPem('PRIVATE KEY', await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)),
    pub: Buffer.from(await webcrypto.subtle.exportKey('spki', keys.publicKey)).toString('base64'),
  };
}
async function importPriv(pem) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
  return webcrypto.subtle.importKey('pkcs8', der, ALG, true, ['sign']);
}

/** Extension « contrainte de noms » : seulement les réseaux privés et *.local. */
function nameConstraints() {
  const subtrees = [
    ...PRIVATE_NETS.map(([net, mask]) => {
      const prefix = ipBytes(mask).reduce((n, b) => n + b.toString(2).split('1').length - 1, 0);
      return new asn.GeneralSubtree({ base: new asn.GeneralName({ iPAddress: `${net}/${prefix}` }) });
    }),
    new asn.GeneralSubtree({ base: new asn.GeneralName({ dNSName: 'local' }) }),
  ];
  const nc = new asn.NameConstraints({ permittedSubtrees: new asn.GeneralSubtrees(subtrees) });
  return new x509.Extension(asn.id_ce_nameConstraints, true, AsnConvert.serialize(nc));
}

/** Crée l'autorité locale (10 ans). Renvoie { cert, key, fingerprint }. */
async function createCA() {
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const now = Date.now();
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(), name: 'CN=CLARA Genesis - réseau local, O=CLARA Genesis',
    notBefore: new Date(now - DAY), notAfter: new Date(now + 3650 * DAY), keys, signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      nameConstraints(),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
    ],
  });
  const k = await exportKeys(keys);
  return { cert: cert.toString('pem'), key: k.priv, fingerprint: await fingerprint(cert) };
}

/** Certificat du compagnon pour les adresses données (seules les adresses privées sont gardées). */
async function issueServer(ca, ips, hostname) {
  const caCert = new x509.X509Certificate(ca.cert);
  const caKey = await importPriv(ca.key);
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const priv = ips.filter(isPrivate);
  const names = [...priv.map((ip) => ({ type: 'ip', value: ip })), ...(hostname ? [{ type: 'dns', value: `${hostname.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.local` }] : [])];
  const now = Date.now();
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(), subject: `CN=${priv[0] || 'CLARA'}`, issuer: caCert.subject,
    notBefore: new Date(now - DAY), notAfter: new Date(now + 397 * DAY),
    signingKey: caKey, publicKey: keys.publicKey, signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature | x509.KeyUsageFlags.keyEncipherment, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth]),
      new x509.SubjectAlternativeNameExtension(names),
      await x509.AuthorityKeyIdentifierExtension.create(caCert),
    ],
  });
  const k = await exportKeys(keys);
  return { cert: cert.toString('pem'), key: k.priv, ips: priv, notAfter: now + 397 * DAY };
}

/** Faut-il refaire le certificat du compagnon ? (adresse changée, ou expiration dans moins de 30 jours) */
const needsReissue = (server, ips) => !server?.cert || Date.now() > (server.notAfter || 0) - 30 * DAY || ips.filter(isPrivate).some((ip) => !server.ips?.includes(ip));

/** Empreinte SHA-256 lisible (« AB:CD:… ») pour comparer à l'écran. */
async function fingerprint(cert) {
  const c = typeof cert === 'string' ? new x509.X509Certificate(cert) : cert;
  const h = Buffer.from(await webcrypto.subtle.digest('SHA-256', c.rawData));
  return [...h].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

/** Certificat de l'autorité au format DER (pour l'installer sur le téléphone). */
const caDer = (ca) => Buffer.from(new x509.X509Certificate(ca.cert).rawData);

module.exports = { createCA, issueServer, needsReissue, fingerprint, caDer, isPrivate };
