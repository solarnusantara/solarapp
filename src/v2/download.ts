export function download(name: string, text: string | Blob, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
