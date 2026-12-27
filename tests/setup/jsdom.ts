import '@testing-library/jest-dom/vitest';

// jsdom has no ResizeObserver; several Radix primitives (Checkbox, Select, Slider, ...) need one.
if (typeof globalThis.ResizeObserver === 'undefined') {
  /* eslint-disable @typescript-eslint/no-empty-function */
  globalThis.ResizeObserver = class ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  /* eslint-enable @typescript-eslint/no-empty-function */
}
