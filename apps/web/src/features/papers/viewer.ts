// Only this adapter knows the internals of the pinned Mozilla generic viewer.
type PdfDocument = {
  annotationStorage: { serializable: { hash: string } };
  saveDocument(): Promise<Uint8Array<ArrayBuffer>>;
  getData(): Promise<Uint8Array<ArrayBuffer>>;
};

type ViewerWindow = Window & {
  PDFViewerApplicationOptions: {
    setAll(options: Record<string, boolean | string | number>): void;
  };
  PDFViewerApplication: {
    initializedPromise: Promise<void>;
    open(options: { data: Uint8Array; filename: string }): Promise<void>;
    pdfViewer: { _layerProperties: { annotationEditorUIManager?: { endCurrentEditing(): void } } };
    pdfDocument: PdfDocument;
    eventBus: { on(event: string, handler: () => void): void };
  };
};

export type Viewer = {
  commit: () => void;
  hash: () => string;
  export: () => Promise<Uint8Array<ArrayBuffer>>;
};

export function loadViewer(
  frame: HTMLIFrameElement,
  file: Blob,
  filename: string,
  signal: AbortSignal,
  changed?: () => void,
): Promise<Viewer> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("Viewer unavailable")), 25_000);
    signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });

    async function launch(win: ViewerWindow) {
      const app = win.PDFViewerApplication;
      const editable = !!changed;
      win.PDFViewerApplicationOptions.setAll({
        defaultUrl: "",
        disablePreferences: true,
        disableHistory: true,
        enableComment: editable,
        enableHighlightFloatingButton: editable,
        // AnnotationEditorType.DISABLE (-1) skips editor initialization entirely.
        // AnnotationMode.ENABLE (1) displays markup without interactive forms.
        annotationEditorMode: editable ? 0 : -1,
        annotationMode: editable ? 2 : 1,
        supportsDownloading: editable,
        ...(!editable && { enableXfa: false }),
        enableScripting: false,
        enableNova: false,
        externalLinkTarget: 2,
        textLayerMode: 1,
      });
      const doc = win.document;
      const css = doc.createElement("link");
      css.rel = "stylesheet";
      css.href = "/reader.css";
      doc.head.append(css);
      if (!editable) {
        // Keep single-click popups for existing comments. A double click otherwise
        // tries to switch to an editor that is unavailable in read-only mode.
        doc.addEventListener("dblclick", (event) => {
          if ((event.target as Element).closest?.(".annotationLayer")) event.stopPropagation();
        }, { capture: true, signal });
      }
      // Prevent opening another document under the active paper's storage key.
      doc.addEventListener("drop", (event) => {
        if (event.dataTransfer?.files[0]?.type === "application/pdf") {
          event.stopImmediatePropagation();
          event.preventDefault();
        }
      }, { capture: true, signal });
      doc.addEventListener("change", (event) => {
        if ((event.target as HTMLElement)?.id === "fileInput") event.stopImmediatePropagation();
      }, { capture: true, signal });
      doc.addEventListener("keydown", (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, { capture: true, signal });

      await app.initializedPromise;
      if (signal.aborted) return;
      clearTimeout(timeout);
      await app.open({ data: new Uint8Array(await file.arrayBuffer()), filename });
      if (signal.aborted) return;
      const pdf = app.pdfDocument;
      const hash = () => pdf.annotationStorage.serializable.hash;
      const commit = () => app.pdfViewer._layerProperties.annotationEditorUIManager?.endCurrentEditing();
      // Editing an existing comment or undoing the last mark can bypass onSetModified.
      if (changed) {
        for (const event of ["editingstateschanged", "annotationeditorparamschanged", "reporttelemetry"]) {
          app.eventBus.on(event, changed);
        }
        for (const event of ["pointerup", "keyup", "focusout", "input"]) {
          doc.addEventListener(event, changed, { signal });
        }
      }
      resolve({ commit, hash, export: () => hash() ? pdf.saveDocument() : pdf.getData() });
    }

    function onLoad(event: Event) {
      const win = (event as CustomEvent<{ source: ViewerWindow }>).detail.source;
      if (win !== frame.contentWindow) return;
      document.removeEventListener("webviewerloaded", onLoad);
      launch(win).catch(reject);
    }
    document.addEventListener("webviewerloaded", onLoad, { signal });
    frame.src = "/pdfjs/web/viewer.html?file=";
  });
}
