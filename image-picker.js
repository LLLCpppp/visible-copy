export function createImagePicker(container, showStatus) {
  container.innerHTML = `
    <div class="image-picker-header">
      <p class="image-picker-instructions" id="image-picker-instructions">拖动框选要复制的区域。</p>
      <button type="button" class="image-picker-close" aria-label="关闭预览" title="关闭预览">×</button>
    </div>
    <div class="image-picker-preview" aria-describedby="image-picker-instructions">
      <div class="image-picker-stage">
        <img alt="当前网页的可见区域" draggable="false">
        <div class="image-picker-selection" hidden aria-hidden="true"></div>
      </div>
    </div>
    <div class="image-picker-actions">
      <button type="button" class="image-picker-select-all">全选可见区域</button>
      <p class="image-picker-dimensions" role="status" hidden></p>
      <button type="button" class="image-picker-copy" disabled>复制图片</button>
    </div>
  `;

  const stage = container.querySelector('.image-picker-stage');
  const outline = container.querySelector('.image-picker-selection');
  const selectAllButton = container.querySelector('.image-picker-select-all');
  const copyButton = container.querySelector('.image-picker-copy');
  const closeButton = container.querySelector('.image-picker-close');
  const dimensions = container.querySelector('.image-picker-dimensions');

  let image = stage.querySelector('img');
  let selection = null;
  let drag = null;
  let copying = false;
  let previewVersion = 0;
  let focusTarget = null;

  function pointOnImage(event) {
    // Store fractional coordinates so the selection follows the scaled preview.
    const rect = image.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  }

  function currentCrop() {
    if (!selection || selection.left === selection.right || selection.top === selection.bottom) {
      return null;
    }

    // Round outward in the screenshot's native pixels to include each touched pixel.
    const { naturalWidth, naturalHeight } = image;
    const x = Math.floor(selection.left * naturalWidth);
    const y = Math.floor(selection.top * naturalHeight);
    const right = Math.ceil(selection.right * naturalWidth);
    const bottom = Math.ceil(selection.bottom * naturalHeight);
    return { x, y, width: right - x, height: bottom - y };
  }

  function refreshSelection() {
    const crop = currentCrop();
    copyButton.disabled = !crop || copying || Boolean(drag);
    outline.hidden = !crop;

    if (crop) {
      outline.style.left = `${selection.left * 100}%`;
      outline.style.top = `${selection.top * 100}%`;
      outline.style.width = `${(selection.right - selection.left) * 100}%`;
      outline.style.height = `${(selection.bottom - selection.top) * 100}%`;
    }

    if (!drag) {
      dimensions.hidden = !crop;
      dimensions.textContent = crop ? `${crop.width} × ${crop.height} 像素` : '';
    }
  }

  function updateDrag(event) {
    const point = pointOnImage(event);
    selection = {
      left: Math.min(drag.start.x, point.x),
      top: Math.min(drag.start.y, point.y),
      right: Math.max(drag.start.x, point.x),
      bottom: Math.max(drag.start.y, point.y),
    };
  }

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag || !image.naturalWidth) return;

    event.preventDefault();
    // Keep tracking the same pointer if it moves or releases outside the preview.
    stage.setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, start: pointOnImage(event), previousSelection: selection };
    updateDrag(event);
    refreshSelection();
  });

  stage.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointerId) return;

    updateDrag(event);
    refreshSelection();
  });

  stage.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.pointerId) return;

    updateDrag(event);
    if (!currentCrop()) selection = drag.previousSelection;
    drag = null;
    refreshSelection();
  });

  function cancelDrag(event) {
    if (event.pointerId !== drag?.pointerId) return;

    selection = drag.previousSelection;
    drag = null;
    refreshSelection();
  }

  stage.addEventListener('pointercancel', cancelDrag);
  stage.addEventListener('lostpointercapture', cancelDrag);

  selectAllButton.addEventListener('click', () => {
    selection = { left: 0, top: 0, right: 1, bottom: 1 };
    refreshSelection();
  });

  copyButton.addEventListener('click', async () => {
    const crop = currentCrop();
    if (!crop || copying) return;

    const version = previewVersion;
    copying = true;
    refreshSelection();

    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem !== 'function') {
        throw new Error('Clipboard image writing is unavailable');
      }

      const canvas = document.createElement('canvas');
      canvas.width = crop.width;
      canvas.height = crop.height;
      canvas.getContext('2d').drawImage(
        image, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height,
      );

      // Start the clipboard write during the click's activation while PNG encoding finishes.
      const png = new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('PNG encoding failed'));
        }, 'image/png');
      });

      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      if (version === previewVersion) showStatus('图片已复制到剪贴板。', 'success');
    } catch {
      if (version === previewVersion) showStatus('复制图片失败，请保持弹窗打开后重试。', 'error');
    } finally {
      if (version === previewVersion) {
        copying = false;
        refreshSelection();
      }
    }
  });

  function close() {
    // Ignore the UI results of decodes or clipboard writes started by an older preview.
    previewVersion += 1;
    const wasFocusedInside = container.contains(document.activeElement);
    container.hidden = true;
    if (drag && stage.hasPointerCapture(drag.pointerId)) {
      stage.releasePointerCapture(drag.pointerId);
    }
    image.removeAttribute('src');
    selection = null;
    drag = null;
    copying = false;
    refreshSelection();
    if (wasFocusedInside) focusTarget?.focus({ preventScroll: true });
    focusTarget = null;
  }

  closeButton.addEventListener('click', close);
  container.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;

    event.preventDefault();
    close();
  });

  return {
    async open(dataUrl, opener = document.activeElement) {
      close();
      const version = previewVersion;
      if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpeg);base64,/i.test(dataUrl)) {
        throw new Error('The captured tab did not return an image');
      }

      const nextImage = new Image();
      nextImage.alt = image.alt;
      nextImage.draggable = false;
      nextImage.src = dataUrl;
      await nextImage.decode();
      if (version !== previewVersion) return;

      image.replaceWith(nextImage);
      image = nextImage;
      focusTarget = opener;
      container.hidden = false;
      selectAllButton.focus({ preventScroll: true });
    },
    close,
  };
}
