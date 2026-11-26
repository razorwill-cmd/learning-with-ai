// unpdf publishes its types only through package "exports", which this CommonJS build's module
// resolution does not read. These are the two functions materials.ts uses (unpdf 2.1).
declare module 'unpdf' {
  export function getDocumentProxy(data: Uint8Array): Promise<unknown>;
  export function extractText(pdf: unknown, options: { mergePages: false }): Promise<{ totalPages: number; text: string[] }>;
}
