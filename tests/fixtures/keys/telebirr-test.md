# Telebirr test key pair

Tests generate an ephemeral 2048-bit RSA key pair with `crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })`
and sign the fixture bodies at run time, replacing the `__SIGN__` / `__SIGN_OF_ORIGINAL__` placeholders.
No private key is ever committed (11 §6, CI secret grep for `-----BEGIN`).
