/**
 * Reads the pictures iPhones save (HEIC and HEIF), which only Safari opens by
 * itself. The work is done by libheif and libde265 (LGPL 3,
 * static/licenses/libheif.txt), served by this archive as ordinary files.
 */
import startLibheif from 'libheif-js/libheif-wasm/libheif.js';
import { toWebColors } from './profile.ts';
import { Smaller, type Small } from './smaller.ts';

/** The picture its maker marked as the main one, turned and cut as the file says. A depth map or a second eye is left alone. */
export function readHeic(bytes: Uint8Array, longSide: number, program: ArrayBuffer): Small {
	const heif = startLibheif({ wasmBinary: program, print() {}, printErr() {} });
	const context = heif.heif_context_alloc();
	const problem = heif.heif_context_read_from_memory(context, bytes);
	if (problem.code !== heif.heif_error_code.heif_error_Ok) throw new Error(String(problem.message));
	const picture = heif.heif_js_context_get_primary_image_handle(context);
	if (!picture || picture.code) throw new Error('This file has no main picture.');

	const clear = heif.heif_image_handle_has_alpha_channel(picture) !== 0;
	const already = heif.heif_image_handle_is_premultiplied_alpha(picture) !== 0;
	const opened = heif.heif_js_decode_image2(picture, heif.heif_colorspace.heif_colorspace_RGB, clear ? heif.heif_chroma.heif_chroma_interleaved_RGBA : heif.heif_chroma.heif_chroma_interleaved_RGB);
	if (!opened || opened.code) throw new Error('This picture did not open.');
	const { width, height, stride, data } = opened.channels[0];

	const smaller = new Smaller(width, height, longSide);
	const onWhite = new Uint8ClampedArray(width * 3);
	for (let y = 0; y < height; y++) {
		const row: Uint8Array = data.subarray(y * stride, (y + 1) * stride);
		if (clear) {
			for (let x = 0; x < width; x++) {
				const cover = row[x * 4 + 3];
				for (let i = 0; i < 3; i++) onWhite[x * 3 + i] = (already ? row[x * 4 + i] : (row[x * 4 + i] * cover) / 255) + 255 - cover;
			}
		}
		smaller.add(clear ? onWhite : row);
	}

	// The profile can only be had by its place in memory. The first 16 bytes are for how it went, and the size already says that.
	const place = picture.$$.ptr;
	const size = heif._heif_image_handle_get_raw_color_profile_size(place);
	if (size) {
		const at = heif._malloc(size);
		heif._heif_image_handle_get_raw_color_profile(heif._malloc(16), place, at);
		toWebColors(smaller.small.pixels, heif.HEAPU8.slice(at, at + size));
	}
	return smaller.small;
}
