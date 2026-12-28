// Only this adapter knows the internals of the pinned Mozilla generic viewer.
type PdfDocument = {
  annotationStorage: { serializable: { hash: string } };
  saveDocument(): Promise<Uint8Array<ArrayBuffer>>;
  getData(): Promise<Uint8Array<ArrayBuffer>>;
};

type PageLocation = { pageNumber: number; left: number; top: number; rotation: number };
type LinkHistory = {
  pushCurrentPosition(): void;
  push(): void;
  pushPage(): void;
  back(): void;
  forward(): void;
};

type ViewerWindow = Window & {
  PDFViewerApplicationOptions: {
    setAll(options: Record<string, boolean | string | number>): void;
  };
  PDFViewerApplication: {
    initializedPromise: Promise<void>;
    open(options: { data: Uint8Array; filename: string }): Promise<void>;
    pdfLinkService: { setHistory(history: LinkHistory | null): void };
    pdfViewer: {
      _layerProperties: { annotationEditorUIManager?: { endCurrentEditing(): void } };
      _location: PageLocation | null;
      hasEqualPageSizes: boolean;
      currentScale: number;
      currentScaleValue: string;
      pagesRotation: number;
      update(): void;
      focus(): void;
      scrollPageIntoView(options: {
        pageNumber: number;
        destArray: [null, { name: "XYZ" }, number, number, string | number];
        allowNegativeOffset: boolean;
      }): void;
    };
    pdfDocument: PdfDocument;
    eventBus: { on(event: string, handler: () => void): void };
  };
};

export type Viewer = {
  goBack: () => void;
  commit: () => void;
  hash: () => string;
  export: () => Promise<Uint8Array<ArrayBuffer>>;
};

function trackLinks(
  { pdfLinkService, pdfViewer }: ViewerWindow["PDFViewerApplication"],
  signal: AbortSignal,
  onCanGoBack: (available: boolean) => void,
) {
  const positions: (PageLocation & { zoom: string | number })[] = [];
  function goBack() {
    const position = positions.pop();
    if (!position) return;
    const { pageNumber, left, top, rotation, zoom } = position;
    pdfViewer.pagesRotation = rotation;
    pdfViewer.scrollPageIntoView({
      pageNumber,
      destArray: [null, { name: "XYZ" }, left, top, zoom],
      allowNegativeOffset: true,
    });
    pdfViewer.focus();
    onCanGoBack(positions.length > 0);
  }

  // Embedded PDF.js has no browser history. Only push() precedes a resolved
  // link destination. Page controls also call pushCurrentPosition() and pushPage().
  pdfLinkService.setHistory({
    push() {
      pdfViewer.update();
      const location = pdfViewer._location;
      if (!location) return;
      // PDF.js evaluates "auto" against the page we're leaving on return.
      // Preserve the actual scale when a figure has different page dimensions.
      const zoom = pdfViewer.hasEqualPageSizes ? pdfViewer.currentScaleValue : pdfViewer.currentScale;
      positions.push({ ...location, zoom });
      onCanGoBack(true);
    },
    back: goBack,
    pushCurrentPosition() {},
    pushPage() {},
    forward() {},
  });
  signal.addEventListener("abort", () => pdfLinkService.setHistory(null), { once: true });
  return goBack;
}

export function loadViewer(
  frame: HTMLIFrameElement,
  file: Blob,
  filename: string,
  signal: AbortSignal,
  onCanGoBack: (available: boolean) => void,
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
      const goBack = trackLinks(app, signal, onCanGoBack);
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
      resolve({ goBack, commit, hash, export: () => hash() ? pdf.saveDocument() : pdf.getData() });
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
