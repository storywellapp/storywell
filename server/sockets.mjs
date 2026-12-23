// The part of `cloudflare:sockets` that Storywell uses, made from Node's own.
import net from 'node:net';
import { Duplex } from 'node:stream';
import tls from 'node:tls';

const wait = (socket, event) =>
	new Promise((done, failed) => {
		socket.once(event, done);
		socket.once('error', failed);
	});

function wrap(socket, ready, hostname) {
	const { readable, writable } = Duplex.toWeb(socket);
	const opened = ready.then(() => ({}));
	opened.catch(() => {});
	return {
		readable,
		writable,
		opened,
		startTls() {
			// The plain streams let go of the connection first, and leave it open.
			socket.removeAllListeners('data');
			const safe = tls.connect({ socket, servername: net.isIP(hostname) ? undefined : hostname });
			return wrap(safe, wait(safe, 'secureConnect'), hostname);
		},
		async close() {
			socket.destroy();
		}
	};
}

export function connect({ hostname, port }, { secureTransport = 'off' } = {}) {
	const socket = secureTransport === 'on' ? tls.connect({ host: hostname, port, servername: net.isIP(hostname) ? undefined : hostname }) : net.connect({ host: hostname, port });
	return wrap(socket, wait(socket, secureTransport === 'on' ? 'secureConnect' : 'connect'), hostname);
}
