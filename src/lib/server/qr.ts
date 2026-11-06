import qrcode from 'qrcode-generator';

/** A QR code as one SVG path, drawn from its modules, with no markup to trust. */
export function qrPath(text: string): { size: number; d: string } {
	const code = qrcode(0, 'M');
	code.addData(text);
	code.make();
	const size = code.getModuleCount();
	let d = '';
	for (let row = 0; row < size; row++) {
		for (let col = 0; col < size; col++) {
			if (code.isDark(row, col)) d += `M${col},${row}h1v1h-1z`;
		}
	}
	return { size, d };
}
