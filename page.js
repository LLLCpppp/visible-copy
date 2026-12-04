(() => {
  // Reopening the popup reinjects this script into the same isolated world.
  if (globalThis.visibleCopyPage) return;

  const selectionAttribute = 'data-visible-copy-selection';
  const formFields = 'input, textarea, select, [role="textbox"]';
  const zeroAlpha = /(?:^rgba\(.*?,|\/)\s*0(?:\.0+)?\s*\)$/;
  let enabled = false;

  function protectTextSelection(event) {
    const element = event.target instanceof Element
      ? event.target
      : event.target?.parentElement;

    if (!event.isTrusted || !element || element.isContentEditable ||
        element.closest(`${formFields}, button`)) return;

    // Stop page listeners from canceling selection while keeping its default action.
    event.stopImmediatePropagation();
  }

  function toggleSelection() {
    enabled = !enabled;
    document.documentElement.toggleAttribute(selectionAttribute, enabled);

    if (enabled) {
      window.addEventListener('selectstart', protectTextSelection, true);
    } else {
      window.removeEventListener('selectstart', protectTextSelection, true);
    }

    return { enabled };
  }

  function rectIsExposed(rect, element) {
    const { clientWidth, clientHeight } = document.documentElement;
    if (rect.left < 0 || rect.top < 0 || rect.right > clientWidth || rect.bottom > clientHeight) {
      return false;
    }

    // Inset the samples slightly because adjacent inline text may touch the rectangle.
    const y = rect.top + rect.height / 2;
    const inset = Math.min(rect.width / 2, 2);
    if (document.elementFromPoint(rect.left + inset, y) !== element ||
        document.elementFromPoint(rect.right - inset, y) !== element) {
      return false;
    }

    const sampleSpacing = 16;
    for (let x = rect.left + sampleSpacing; x < rect.right - inset; x += sampleSpacing) {
      if (document.elementFromPoint(x, y) !== element) return false;
    }

    return true;
  }

  function textIsExposed(textRange, element) {
    const style = getComputedStyle(element);
    const rects = textRange.getClientRects();

    // Chromium already omits text without layout or with hidden visibility.
    if (rects.length === 0 || style.visibility !== 'visible') return true;
    if (element.isContentEditable || element.closest(formFields)) return false;

    const fillColor = style.getPropertyValue('-webkit-text-fill-color');
    const textSecurity = style.getPropertyValue('-webkit-text-security');
    if (fillColor === 'transparent' || zeroAlpha.test(fillColor) ||
        (textSecurity && textSecurity !== 'none')) {
      return false;
    }

    // An ancestor can hide text while leaving its layout and hit target intact.
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const ancestorStyle = ancestor === element ? style : getComputedStyle(ancestor);
      const maskImage = ancestorStyle.maskImage || ancestorStyle.webkitMaskImage;
      if (ancestorStyle.opacity === '0' || ancestorStyle.contentVisibility === 'hidden' ||
          ancestorStyle.filter !== 'none' || (maskImage && maskImage !== 'none')) {
        return false;
      }
    }

    // Line breaks produce zero-area rectangles. A text node scaled to zero has no drawable area.
    const drawnRects = Array.from(rects).filter(({ width, height }) => width > 0 && height > 0);
    return drawnRects.length > 0 && drawnRects.every((rect) => rectIsExposed(rect, element));
  }

  function rangeIsExposed(range) {
    const root = range.commonAncestorContainer;
    if (root.getRootNode() !== document) return false;

    // Skip branches outside the selection and measure only the selected part of each text node.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!range.intersectsNode(node)) return NodeFilter.FILTER_REJECT;
        return node.nodeType === Node.TEXT_NODE ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const textRange = document.createRange();
    let node = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode();

    while (node) {
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.length;

      if (start < end && node.data.slice(start, end).trim()) {
        textRange.setStart(node, start);
        textRange.setEnd(node, end);
        if (!node.parentElement || !textIsExposed(textRange, node.parentElement)) return false;
      }

      node = walker.nextNode();
    }

    return true;
  }

  function getSelectedText() {
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed) return { status: 'empty' };

    for (let index = 0; index < selection.rangeCount; index += 1) {
      if (!rangeIsExposed(selection.getRangeAt(index))) return { status: 'unavailable' };
    }

    // Preserve Chromium's rendered whitespace without dispatching the page's copy event.
    const text = selection.toString();
    return text.trim() ? { status: 'ok', text } : { status: 'empty' };
  }

  globalThis.visibleCopyPage = Object.freeze({
    getState: () => ({ enabled }),
    toggleSelection,
    getSelectedText,
  });
})();
