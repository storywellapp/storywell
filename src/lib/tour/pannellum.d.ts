/** Running this file puts `pannellum` on the window. Only what Storywell uses is described. */
export {};

declare global {
	interface PannellumViewer {
		getYaw(): number;
		setYaw(yaw: number, animated?: boolean | number): void;
		getHfov(): number;
		setHfov(degrees: number, animated?: boolean | number): void;
		resize(): void;
		/** Whether the picture is read again on every frame, as a video would need. */
		setUpdate(on: boolean): void;
		destroy(): void;
		on(event: 'load' | 'error' | 'animatefinished', run: (detail?: unknown) => void): void;
	}
	interface Window {
		pannellum?: { viewer(element: HTMLElement, config: Record<string, unknown>): PannellumViewer };
	}
}
