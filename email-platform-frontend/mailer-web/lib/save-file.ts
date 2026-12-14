/**
 * Saves a generated file for the user. In the app this is an ordinary browser
 * download; embedding hosts (e.g. the single-file preview) can supply their own.
 */
export type SaveFileHandler = (filename: string, data: Blob | string) => Promise<void>;

let handler: SaveFileHandler | null = null;

export function setSaveFileHandler(fn: SaveFileHandler | null) {
  handler = fn;
}

/** Thrown when the user cancels the save; callers ignore it. */
export class SaveCancelled extends Error {}

export async function saveFile(filename: string, data: Blob | string) {
  if (handler) return handler(filename, data);
  const blob = typeof data === "string" ? new Blob([data], { type: "text/csv;charset=utf-8" }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
