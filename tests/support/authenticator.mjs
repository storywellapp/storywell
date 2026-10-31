// A software passkey for tests. It speaks real WebAuthn to the real server, so
// the sign-in code runs unchanged with no browser or device.

import { createHash, createSign, generateKeyPairSync, randomBytes } from 'node:crypto';

const b64u = (data) => Buffer.from(data).toString('base64url');
const sha256 = (data) => createHash('sha256').update(data).digest();

// Just enough CBOR for an attestation object and a COSE key.
function cborBytes(buffer) {
	const length = buffer.length;
	const head = length < 24 ? Buffer.from([0x40 | length]) : length < 256 ? Buffer.from([0x58, length]) : Buffer.from([0x59, length >> 8, length & 255]);
	return Buffer.concat([head, buffer]);
}
const cborText = (text) => {
	const bytes = Buffer.from(text);
	return Buffer.concat([Buffer.from([0x60 | bytes.length]), bytes]);
};

function coseKey(jwk) {
	const x = Buffer.from(jwk.x, 'base64url');
	const y = Buffer.from(jwk.y, 'base64url');
	return Buffer.concat([
		Buffer.from([0xa5]),
		Buffer.from([0x01, 0x02]), // kty: EC2
		Buffer.from([0x03, 0x26]), // alg: ES256
		Buffer.from([0x20, 0x01]), // crv: P-256
		Buffer.from([0x21]),
		cborBytes(x),
		Buffer.from([0x22]),
		cborBytes(y)
	]);
}

export class Passkey {
	constructor(origin) {
		this.origin = origin;
		this.rpId = new URL(origin).hostname;
		const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
		this.privateKey = privateKey;
		this.jwk = publicKey.export({ format: 'jwk' });
		this.credentialId = randomBytes(16);
		this.counter = 0;
	}

	clientData(type, challenge) {
		return Buffer.from(JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false }));
	}

	register(options) {
		const clientDataJSON = this.clientData('webauthn.create', options.challenge);
		const flags = Buffer.from([0x45]); // user present, user verified, credential data
		const counter = Buffer.alloc(4);
		const idLength = Buffer.alloc(2);
		idLength.writeUInt16BE(this.credentialId.length);
		const authData = Buffer.concat([
			sha256(this.rpId),
			flags,
			counter,
			Buffer.alloc(16),
			idLength,
			this.credentialId,
			coseKey(this.jwk)
		]);
		const attestationObject = Buffer.concat([
			Buffer.from([0xa3]),
			cborText('fmt'),
			cborText('none'),
			cborText('attStmt'),
			Buffer.from([0xa0]),
			cborText('authData'),
			cborBytes(authData)
		]);
		return {
			id: b64u(this.credentialId),
			rawId: b64u(this.credentialId),
			type: 'public-key',
			clientExtensionResults: {},
			response: {
				clientDataJSON: b64u(clientDataJSON),
				attestationObject: b64u(attestationObject),
				transports: ['internal']
			}
		};
	}

	authenticate(options) {
		const clientDataJSON = this.clientData('webauthn.get', options.challenge);
		const counter = Buffer.alloc(4);
		counter.writeUInt32BE(++this.counter);
		const authData = Buffer.concat([sha256(this.rpId), Buffer.from([0x05]), counter]);
		const signature = createSign('sha256')
			.update(Buffer.concat([authData, sha256(clientDataJSON)]))
			.sign(this.privateKey);
		return {
			id: b64u(this.credentialId),
			rawId: b64u(this.credentialId),
			type: 'public-key',
			clientExtensionResults: {},
			response: {
				clientDataJSON: b64u(clientDataJSON),
				authenticatorData: b64u(authData),
				signature: b64u(signature)
			}
		};
	}
}
