import { Platform } from "react-native";
import { paintArtworkToSvg } from "../../features/creativeIsland/paint";
import { creationFilename, creationPrintDocument, storyPlainText, type Creation, type ExportAction } from "../../features/creativeIsland/creationExport";

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url; link.download = file.name; link.style.display = "none";
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function browserCreationFile(creation: Creation): Promise<File> {
  const filename = creationFilename(creation.value.title);
  if (creation.kind === "writing") return new File([creationPrintDocument(creation)], filename + ".html", { type: "text/html" });
  const svg = paintArtworkToSvg(creation.value);
  const source = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const picture = new Image();
    await new Promise<void>((resolve, reject) => { picture.onload = () => resolve(); picture.onerror = () => reject(Error("The painting could not be prepared for export.")); picture.src = source; });
    const canvas = document.createElement("canvas"); canvas.width = 2080; canvas.height = 1800;
    const context = canvas.getContext("2d");
    if (!context) throw Error("This browser could not prepare an image. Use Print to save a PDF instead.");
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(Error("The painting could not be prepared for export.")), "image/png"));
    return new File([blob], filename + ".png", { type: "image/png" });
  } finally { URL.revokeObjectURL(source); }
}

function printBrowser(creation: Creation): string {
  const popup = window.open("", "_blank");
  if (!popup) throw Error("Allow the print window for this preview, or save a copy and print that file.");
  popup.opener = null;
  popup.document.open(); popup.document.write(creationPrintDocument(creation)); popup.document.close();
  popup.focus();
  setTimeout(() => { if (!popup.closed) popup.print(); }, 250);
  return "Print preview opened. Choose a printer or Save as PDF there.";
}

/** Called only by an explicit Save copy / Print / Share action. Never sends to a recipient automatically. */
export async function exportCreation(creation: Creation, action: ExportAction): Promise<string> {
  if (Platform.OS === "web") {
    if (action === "print") return printBrowser(creation);
    const file = await browserCreationFile(creation);
    if (action === "save") { download(file); return "A copy is ready in your downloads."; }
    try {
      if (typeof navigator.share === "function") {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: creation.value.title, files: [file] });
        else if (creation.kind === "writing") await navigator.share({ title: creation.value.title, text: storyPlainText(creation.value) });
        else { download(file); return "This browser cannot share the image directly. A copy was downloaded so you can attach it."; }
        return "Share sheet closed. Your creation is unchanged.";
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return "Sharing canceled. Your creation is unchanged.";
      throw Error("Sharing could not open here. Use Save copy, then share that file from your device.");
    }
    download(file);
    return "This browser has no share sheet. A copy was downloaded so you can attach it.";
  }
  const Print = await import("expo-print");
  const html = creationPrintDocument(creation);
  if (action === "print") {
    try { await Print.printAsync({ html }); return "Print options opened. Your original is unchanged."; }
    catch (error) { if (/cancel|closed/i.test(String(error))) return "Printing canceled. Your creation is unchanged."; throw Error("Printing could not open. Try Save copy to make a PDF."); }
  }
  const Sharing = await import("expo-sharing");
  if (!await Sharing.isAvailableAsync()) throw Error("This device cannot open file sharing. Your creation is unchanged.");
  const file = await Print.printToFileAsync({ html, width: 612, height: 792 });
  await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: action === "save" ? "Save a copy of " + creation.value.title : "Share " + creation.value.title });
  return action === "save" ? "PDF options opened. Save to Files keeps a separate copy." : "Share sheet closed. Your creation is unchanged.";
}
