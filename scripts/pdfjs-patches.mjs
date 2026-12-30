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

  // The previous reader wrote transparent comments with both /CA 0 and a
  // transparent appearance stream. Rebuild just those fills in memory from /C.
  patch(entries, "build/pdf.worker.mjs", [[
    `this.data.opacity = dict.get("CA") || 1;
    const quadPoints = this.data.quadPoints = getQuadPoints(dict, null);
    if (quadPoints) {
      if (!this.appearance) {
        const fillColor = getPdfColorArray(this.color, [1, 1, 0]);
        const fillAlpha = dict.get("CA");`,
    `const opacity = dict.get("CA") ?? 1;
    const restore = opacity === 0 && this.data.popupRef && (this.data.contentsObj?.str || this.data.richText?.str);
    this.data.opacity = restore ? 1 : opacity;
    const quadPoints = this.data.quadPoints = getQuadPoints(dict, null);
    if (quadPoints) {
      if (!this.appearance || restore) {
        const fillColor = getPdfColorArray(this.data.color, [1, 1, 0]);
        const fillAlpha = this.data.opacity;`,
  ]]);

  patch(entries, "build/pdf.mjs", [
    [
      "if (comment) {\n        editor?.editComment();",
      `if (comment && editor) {
        editor.pendingComment = true;
        this.getCommentDialogElement().addEventListener("close", () => {
          editor.pendingComment = false;
          if (!editor.hasComment) editor.remove();
          if (isNoneMode) this.updateToolbar({ mode: AnnotationEditorType.NONE });
        }, { once: true, signal: this._signal });
        editor.editComment();`,
    ],
    // Autosave can run while the comment dialog is still open.
    [
      "if (this.isEmpty() || isForCopying) {",
      "if (this.isEmpty() || isForCopying || (this.pendingComment && !this.hasComment)) {",
    ],
    ['"fill-opacity": opacity || _DEFAULT_OPACITY', '"fill-opacity": opacity ?? _DEFAULT_OPACITY'],
    // Let readers drag through the text. Only the bubble opens the popup.
    // The public viewer needs its own button because it has no editor.
    [
      "if (!commentManager) {\n      this.#addEventListeners();",
      `const anchor = this.#firstElement;
    const textNote = anchor instanceof HighlightAnnotationElement && anchor.data.popupRef && anchor.commentText;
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
