// Apply narrow changes to the verified, pinned distribution. A version upgrade
// must not silently skip a change or apply it to a second annotation type.
function patch(entries, path, changes) {
  let source = Buffer.from(entries[path]).toString("utf8");
  for (const [before, after] of changes) {
    const index = source.indexOf(before);
    if (index < 0 || index !== source.lastIndexOf(before)) {
      throw new Error(`PDF.js 수정 위치를 확인하세요. ${path} (${before.slice(0, 55)})`);
    }
    source = source.replace(before, () => after);
  }
  entries[path] = Buffer.from("/* Modified by hnuu for Paper Read. */\n" + source);
}

export function patchViewer(entries) {
  // A late text-layer focus must not scroll away from the restored reading position.
  patch(entries, "web/viewer.mjs", [[
    "evt.source.textLayer.div.focus();",
    "if (this.page === pageNumber) evt.source.textLayer.div.focus({ preventScroll: true });",
  ]]);

  // Keep the selection coordinates and popup of previously saved comments,
  // but skip both embedded and generated highlight appearances in the viewer.
  patch(entries, "build/pdf.worker.mjs", [[
    `this.data.opacity = dict.get("CA") || 1;
    const quadPoints = this.data.quadPoints = getQuadPoints(dict, null);`,
    `this.data.opacity = dict.get("CA") ?? 1;
    const quadPoints = this.data.quadPoints = getQuadPoints(dict, null);
    if (quadPoints && this.data.popupRef && (this.data.contentsObj?.str || this.data.richText?.str)) {
      this.data.opacity = 0;
      this.data.hasAppearance = false;
      this.appearance = null;
      return;
    }`,
  ]]);

  patch(entries, "build/pdf.mjs", [
    // A comment uses PDF.js's native text anchor. Only its own fill is transparent.
    [
      "methodOfCreation,\n        boxes,",
      `methodOfCreation,
        drawingOptions: comment ? HighlightEditor.getDefaultDrawingOptions({ "fill-opacity": 0 }) : undefined,
        boxes,`,
    ],
    [
      "if (comment) {\n        editor?.editComment();",
      `if (comment && editor) {
        this.getCommentDialogElement().addEventListener("close", () => {
          if (!editor.hasComment) editor.remove();
          if (isNoneMode) this.updateToolbar({ mode: AnnotationEditorType.NONE });
        }, { once: true, signal: this._signal });
        editor.editComment();`,
    ],
    // Autosave can run while the comment dialog is still open.
    [
      "if (this.isEmpty() || isForCopying) {",
      "if (this.isEmpty() || isForCopying || (!this.annotationElementId && this.opacity === 0 && !this.hasComment)) {",
    ],
    ['"fill-opacity": opacity || _DEFAULT_OPACITY', '"fill-opacity": opacity ?? _DEFAULT_OPACITY'],
    // Also remove the fill immediately when commenting on an existing text highlight.
    [
      "if (this.hasComment) {\n      this.removeCommentButtonFromToolbar();",
      `if (this.hasComment) {
      if (this instanceof HighlightEditor && !this._drawOutlines.isFree && this.opacity !== 0) {
        this._drawingOptions.updateProperty("fill-opacity", 0);
        this.parent?.drawLayer.updateProperties(this._drawId, this._drawingOptions.toSVGProperties());
      }
      this.removeCommentButtonFromToolbar();`,
    ],
    [
      "this._updateColorAndOpacity(value, HighlightEditor._DEFAULT_OPACITY, type);",
      `const note = this.hasComment && !this._drawOutlines.isFree;
        this._updateColorAndOpacity(value, note ? 0 : HighlightEditor._DEFAULT_OPACITY, type);`,
    ],
    // Let readers drag through the text. Only the bubble opens the popup.
    // The public viewer needs its own button because it has no editor.
    [
      "if (!commentManager) {\n      this.#addEventListeners();",
      `const anchor = this.#firstElement;
    const textNote = anchor instanceof HighlightAnnotationElement && anchor.data.opacity === 0 && anchor.data.popupRef;
    if (textNote) anchor.container.style.pointerEvents = "none";
    if (!commentManager) {
      if (textNote) {
        const button = this.#commentButton = document.createElement("button");
        button.className = "annotationCommentButton";
        button.setAttribute("data-l10n-id", "pdfjs-show-comment-button");
        button.style.zIndex = parseInt(anchor.container.style.zIndex, 10) + 1;
        this.#commentButtonPosition = anchor._normalizePoint(anchor.commentButtonPosition);
        this.#updateCommentButtonPosition();
        anchor.container.after(button);
        this.trigger = [button];
      }
      this.#addEventListeners();`,
    ],
  ]);
}
