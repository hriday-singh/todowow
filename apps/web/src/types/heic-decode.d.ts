declare module "heic-decode" {
  export interface HeicDecodeInput {
    buffer: Buffer | Uint8Array;
  }

  export interface HeicDecodedImage {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  }

  export interface HeicDecodedEntry {
    width: number;
    height: number;
    decode: () => Promise<HeicDecodedImage>;
  }

  export type HeicDecodedList = HeicDecodedEntry[] & {
    dispose: () => void;
  };

  interface HeicDecodeFn {
    (input: HeicDecodeInput): Promise<HeicDecodedImage>;
    all: (input: HeicDecodeInput) => Promise<HeicDecodedList>;
  }

  const decode: HeicDecodeFn;
  export default decode;
}
