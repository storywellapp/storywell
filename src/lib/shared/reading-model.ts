/**
 * The files a browser needs to read handwriting by itself, each with its size
 * and SHA-256 fingerprint. They are too large to ship with Storywell, so the
 * archive's own server fetches them from these addresses and no others, and the
 * browser refuses a file whose fingerprint is different.
 *
 * The model is LightOnOCR-3-1B, Apache 2.0, in the form tpendragon/LightOnOCR-3-1B-ONNX.
 */
export const READING_MODEL = 'LightOnOCR-3-1B';
const MODEL = 'https://huggingface.co/tpendragon/LightOnOCR-3-1B-ONNX/resolve/04312e4143550a31f7cc920e37facb94ea3eba9d/';
const RUNTIME = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/';

export interface ModelFile {
	from: string;
	size: number;
	sha256: string;
}

const file = (from: string, size: number, sha256: string): ModelFile => ({ from, size, sha256 });

export const RUNTIME_FILE = 'runtime/ort-wasm-simd-threaded.asyncify.wasm';

export const MODEL_FILES: Record<string, ModelFile> = {
	[RUNTIME_FILE]: file(`${RUNTIME}ort-wasm-simd-threaded.asyncify.wasm`, 26861777, '49871f5a4409519797e127440868a6d1923339d9185907f301a5b2a1d90af082'),
	'model/config.json': file(`${MODEL}config.json`, 3130, 'f38fb6f90cbc809049e9d1ad59373f00dc64c36c20bd3d860d23dbd43c2e4741'),
	'model/generation_config.json': file(`${MODEL}generation_config.json`, 246, 'ffbc4687e0fcedfa25317d90cc80f17a1f799db34f4da5e62c742d94eec35fe3'),
	'model/preprocessor_config.json': file(`${MODEL}preprocessor_config.json`, 675, 'd15ddb45afe77407d87d9062ea135bc7a4027766e496f8bbf6d8a0db4a79a2da'),
	'model/processor_config.json': file(`${MODEL}processor_config.json`, 748, '181ad4baf491d35c78f9a6e91ebb9c5800a3999994557da310550f2fbd473bcf'),
	'model/tokenizer.json': file(`${MODEL}tokenizer.json`, 9117180, 'e77c3c8550ffd5acb4a2cd682d0f8e6075727565607c7999212f1c20acf8c611'),
	'model/tokenizer_config.json': file(`${MODEL}tokenizer_config.json`, 1540, 'ce1a7985304d09409cbc2c198f6757e08671518c518877986cc76f701f85fcfc'),
	'model/chat_template.jinja': file(`${MODEL}chat_template.jinja`, 720, '0942a43ee0ba48a608814e0b40ac9cb70bcc29ea72f19c84b1bf2597f05aa2bd'),
	'model/onnx/embed_tokens_q4.onnx': file(`${MODEL}onnx/embed_tokens_q4.onnx`, 850, '3575ae6c42adcb980d56365ccba158098c42f6884d24617f50b4901fd5648f08'),
	'model/onnx/embed_tokens_q4.onnx_data': file(`${MODEL}onnx/embed_tokens_q4.onnx_data`, 99670016, '52dafeedeffcc69d6cc8e77ec8eda2d732ce95e77ec2c263827f04ed4eb9722f'),
	'model/onnx/vision_encoder_q4.onnx': file(`${MODEL}onnx/vision_encoder_q4.onnx`, 333215, 'f4fb6c03536234593ae8e306a75a16a081b4317b0a055db06cb010e01f0406ce'),
	'model/onnx/vision_encoder_q4.onnx_data': file(`${MODEL}onnx/vision_encoder_q4.onnx_data`, 264593408, '714f161ff862a1271049a951dab98bfb52133c9e822f916a73934c80dec8ed79'),
	'model/onnx/decoder_model_merged_q4.onnx': file(`${MODEL}onnx/decoder_model_merged_q4.onnx`, 381524, '82e5a4e99fe6c87cf20b46e3ca6551c7ecd28b77df06fbebc7661c77386e54d3'),
	'model/onnx/decoder_model_merged_q4.onnx_data': file(`${MODEL}onnx/decoder_model_merged_q4.onnx_data`, 390424576, '5d1a83a3e430047303d47bf96175693ed27846e3caa3fae6c70019a47420bdaa')
};

/**
 * The programs that run the model: transformers.js 4.3.2 by Hugging Face
 * (Apache 2.0) and a part of ONNX Runtime by Microsoft (MIT), as published. The
 * browser runs them, so the server checks their fingerprints before it hands
 * them on.
 */
export const LIBRARY_FILES: Record<string, ModelFile> = {
	'library/transformers.min.js': file('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js', 587917, '8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb'),
	'library/ort-wasm-simd-threaded.asyncify.mjs': file(`${RUNTIME}ort-wasm-simd-threaded.asyncify.mjs`, 53057, '0966b6105cd936744498aa60df7a22cbd47af3374dbc64a9ab561c08a71e3611')
};

export const MODEL_BYTES = Object.values(MODEL_FILES).reduce((sum, one) => sum + one.size, 0);
