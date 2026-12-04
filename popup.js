import { createImagePicker } from './image-picker.js';

const selectionToggle = document.querySelector('#toggle-selection');
const copyTextButton = document.querySelector('#copy-selection');
const openImage = document.querySelector('#open-image-picker');
const status = document.querySelector('#status');
const picker = createImagePicker(document.querySelector('#image-picker'), showStatus);

let activeTab;
let pageTarget;
let selecting = false;
let busy = true;

function showStatus(message, tone = '') {
  status.textContent = message;
  status.dataset.tone = tone;
}

function updateControls() {
  selectionToggle.setAttribute('aria-checked', String(selecting));
  selectionToggle.disabled = busy || !pageTarget;
  copyTextButton.disabled = busy || !pageTarget;
  openImage.disabled = busy || !activeTab;
}

async function runOnPage(func) {
  const [injection] = await chrome.scripting.executeScript({ target: pageTarget, func });
  if (!injection || !Object.hasOwn(injection, 'result')) {
    throw new Error('Page script returned no result');
  }
  return injection.result;
}

async function isSameActiveTab() {
  const [current] = await chrome.tabs.query({ active: true, windowId: activeTab.windowId });
  return current?.id === activeTab.id && current.url === activeTab.url;
}

async function runAction(action, failureMessage) {
  if (busy) return;

  busy = true;
  showStatus('');
  updateControls();
  try {
    if (!(await isSameActiveTab())) {
      showStatus('网页已切换，请重新打开扩展。', 'error');
      return;
    }
    await action();
  } catch {
    showStatus(failureMessage, 'error');
  } finally {
    busy = false;
    updateControls();
  }
}

async function toggleSelectionMode() {
  // User-origin CSS can override the page's selection rules, even with inline !important.
  const style = { target: pageTarget, files: ['selection.css'], origin: 'USER' };

  if (!selecting) await chrome.scripting.insertCSS(style);
  try {
    ({ enabled: selecting } = await runOnPage(() => globalThis.visibleCopyPage.toggleSelection()));
  } catch (error) {
    // Roll back a new stylesheet when the page mode could not be enabled.
    if (!selecting) await chrome.scripting.removeCSS(style).catch(() => {});
    throw error;
  }
  if (!selecting) await chrome.scripting.removeCSS(style);

  showStatus(selecting ? '已开启。返回网页选中文字，再打开扩展。' : '已恢复网页原有的选中设置。');
}

async function copySelection() {
  const selection = await runOnPage(() => globalThis.visibleCopyPage.getSelectedText());
  if (selection.status !== 'ok') {
    const unavailable = selection.status === 'unavailable';
    showStatus(
      unavailable
        ? '选区未通过可见性检查。请先选中屏幕内无遮挡的一小段正文。'
        : '没有读取到选区。请先在网页上拖出高亮，再打开扩展复制。',
      unavailable ? 'error' : '',
    );
    return;
  }
  // Writing from the popup avoids dispatching the webpage's copy event.
  await navigator.clipboard.writeText(selection.text);
  showStatus('文字已复制。', 'success');
}

async function openImagePreview() {
  picker.close();
  const dataUrl = await chrome.tabs.captureVisibleTab(activeTab.windowId, { format: 'png' });
  // The capture API targets a window's active tab, which may have changed during capture.
  if (!(await isSameActiveTab())) {
    showStatus('网页已切换，请重新打开扩展。', 'error');
    return;
  }
  await picker.open(dataUrl, openImage);
}

async function initialize() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!Number.isInteger(tab?.id) || !/^https?:\/\//i.test(tab.url ?? '')) {
      showStatus('请打开一个普通网页，再点击扩展。');
      return;
    }
    activeTab = tab;

    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['page.js'],
    });
    if (!injection?.documentId) throw new Error('Could not find page document');

    // A navigation can keep the tab ID but replace the document the popup initialized.
    pageTarget = { tabId: tab.id, documentIds: [injection.documentId] };
    ({ enabled: selecting } = await runOnPage(() => globalThis.visibleCopyPage.getState()));
  } catch {
    pageTarget = undefined;
    showStatus(activeTab ? '这个网页无法读取文字，可以试试框选图片。' : '无法识别当前网页。', 'error');
  } finally {
    busy = false;
    updateControls();
  }
}

selectionToggle.addEventListener('click', () => {
  void runAction(toggleSelectionMode, '无法切换选中设置，请刷新网页后重试。');
});
copyTextButton.addEventListener('click', () => {
  void runAction(copySelection, '无法复制文字，请重新选中后重试。');
});
openImage.addEventListener('click', () => {
  void runAction(openImagePreview, '无法获取网页预览，请稍后重试。');
});

void initialize();
