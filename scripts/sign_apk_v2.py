#!/usr/bin/env python3
"""Sign an (already zip-aligned) unsigned APK with APK Signature Scheme v2.

Used when the Android SDK's apksigner is not available. Usage:
    python3 sign_apk_v2.py unsigned.apk signed.apk keystore.p12 <password>
Normally prefer:  apksigner sign --ks release.jks --out signed.apk unsigned.apk
"""
import hashlib, struct, sys
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.serialization import pkcs12

SIG_RSA_PKCS1_SHA256 = 0x0103
V2_BLOCK_ID = 0x7109871A
CHUNK = 1024 * 1024

def lp(b: bytes) -> bytes:  # uint32 length-prefixed
    return struct.pack('<I', len(b)) + b

def find_eocd(data: bytes) -> int:
    for i in range(len(data) - 22, max(-1, len(data) - 22 - 65536), -1):
        if data[i:i + 4] == b'PK\x05\x06':
            return i
    raise ValueError('EOCD not found')

def chunked_digest(sections):
    chunk_digests = []
    for sec in sections:
        for i in range(0, len(sec), CHUNK):
            c = sec[i:i + CHUNK]
            chunk_digests.append(hashlib.sha256(b'\xa5' + struct.pack('<I', len(c)) + c).digest())
    return hashlib.sha256(b'\x5a' + struct.pack('<I', len(chunk_digests)) + b''.join(chunk_digests)).digest()

def main(src, dst, p12, password):
    data = open(src, 'rb').read()
    eocd = find_eocd(data)
    cd_size, cd_off = struct.unpack('<II', data[eocd + 12:eocd + 20])
    if data[cd_off - 16:cd_off] == b'APK Sig Block 42':
        raise SystemExit('APK is already signed (v2+); use an unsigned APK')
    entries, cd, eocd_bytes = data[:cd_off], data[cd_off:cd_off + cd_size], data[eocd:]
    digest = chunked_digest([entries, cd, eocd_bytes])

    key, cert, _ = pkcs12.load_key_and_certificates(open(p12, 'rb').read(), password.encode())
    cert_der = cert.public_bytes(serialization.Encoding.DER)
    pub_der = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)

    digests = lp(lp(struct.pack('<I', SIG_RSA_PKCS1_SHA256) + lp(digest)))
    certificates = lp(lp(cert_der))
    signed_data = digests + certificates + lp(b'')
    signature = key.sign(signed_data, padding.PKCS1v15(), hashes.SHA256())
    signer = lp(signed_data) + lp(lp(struct.pack('<I', SIG_RSA_PKCS1_SHA256) + lp(signature))) + lp(pub_der)
    v2_value = lp(lp(signer))

    pair = struct.pack('<Q', 4 + len(v2_value)) + struct.pack('<I', V2_BLOCK_ID) + v2_value
    block_size = len(pair) + 8 + 16          # pairs + trailing size + magic
    block = struct.pack('<Q', block_size) + pair + struct.pack('<Q', block_size) + b'APK Sig Block 42'

    new_cd_off = cd_off + len(block)
    new_eocd = eocd_bytes[:16] + struct.pack('<I', new_cd_off) + eocd_bytes[20:]
    open(dst, 'wb').write(entries + block + cd + new_eocd)
    print(f'signed {dst} ({len(entries + block + cd + new_eocd)} bytes)')

if __name__ == '__main__':
    main(*sys.argv[1:5])
